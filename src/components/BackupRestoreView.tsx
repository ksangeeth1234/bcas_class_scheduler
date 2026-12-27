import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileJson,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  BACKUP_COLLECTIONS,
  BackupCollectionKey,
  BackupDataBundle,
  ParsedBackupResult,
  RestoreMode,
  RestoreProgress,
  RestoreSummary,
  computeRestoreDiff,
  createBackupPayload,
  downloadBackupJson,
  executeRestoreFromBackup,
  fetchFullLiveSnapshot,
  formatBytes,
  parseAndValidateBackupFile,
} from '../lib/backupEngine';
import {
  ClassroomSettingDoc,
  CustomClassroomDoc,
  CustomLecturerDoc,
  ScheduleDoc,
  ScheduleHistoryDoc,
  SubjectDoc,
} from '../types';
import { InlineSmartSpinner } from './SmartLoader';

const LAST_BACKUP_STORAGE_KEY = 'bcas_last_backup_meta';

interface LastBackupMeta {
  exportedAt: string;
  fileName: string;
  total: number;
}

function readLastBackupMeta(): LastBackupMeta | null {
  try {
    const raw = window.localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastBackupMeta>;
    if (typeof parsed.exportedAt === 'string' && typeof parsed.fileName === 'string') {
      return {
        exportedAt: parsed.exportedAt,
        fileName: parsed.fileName,
        total: typeof parsed.total === 'number' ? parsed.total : 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastBackupMeta(meta: LastBackupMeta): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

interface BackupRestoreViewProps {
  adminUid: string;
  adminLabel: string;
  schedules: ScheduleDoc[];
  history: ScheduleHistoryDoc[];
  subjects: SubjectDoc[];
  customLecturers: CustomLecturerDoc[];
  customClassrooms: CustomClassroomDoc[];
  roomSettings: ClassroomSettingDoc[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function BackupRestoreView({
  adminUid,
  adminLabel,
  schedules,
  history,
  subjects,
  customLecturers,
  customClassrooms,
  roomSettings,
  onRefresh,
  onToast,
}: BackupRestoreViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [lastBackup, setLastBackup] = useState<LastBackupMeta | null>(() =>
    readLastBackupMeta()
  );

  // Backup state
  const [backupCols, setBackupCols] = useState<BackupCollectionKey[]>(() =>
    BACKUP_COLLECTIONS.map((c) => c.key)
  );
  const [creatingBackup, setCreatingBackup] = useState(false);

  // Restore state
  const [parsedBackup, setParsedBackup] = useState<ParsedBackupResult | null>(null);
  const [liveSnapshotForDiff, setLiveSnapshotForDiff] = useState<BackupDataBundle | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [parseError, setParseError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [restoreCols, setRestoreCols] = useState<BackupCollectionKey[]>(() =>
    BACKUP_COLLECTIONS.map((c) => c.key)
  );
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [autoSafetyBackup, setAutoSafetyBackup] = useState(true);
  const [confirmPhrase, setConfirmPhrase] = useState('');

  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<RestoreProgress | null>(null);
  const [restoreSummary, setRestoreSummary] = useState<RestoreSummary | null>(null);

  const liveCounts: Record<BackupCollectionKey, number> = useMemo(
    () => ({
      schedules: schedules.length,
      scheduleHistory: history.length,
      subjects: subjects.length,
      customLecturers: customLecturers.length,
      customClassrooms: customClassrooms.length,
      classroomSettings: roomSettings.length,
    }),
    [schedules, history, subjects, customLecturers, customClassrooms, roomSettings]
  );

  const totalLiveRecords = useMemo(
    () => Object.values(liveCounts).reduce((a, b) => a + b, 0),
    [liveCounts]
  );

  const selectedBackupTotal = useMemo(
    () => backupCols.reduce((sum, key) => sum + liveCounts[key], 0),
    [backupCols, liveCounts]
  );

  const diffItems = useMemo(() => {
    if (!parsedBackup || !liveSnapshotForDiff) return [];
    return computeRestoreDiff(
      liveSnapshotForDiff,
      parsedBackup.payload.data,
      restoreMode,
      restoreCols
    );
  }, [parsedBackup, liveSnapshotForDiff, restoreMode, restoreCols]);

  const diffTotals = useMemo(() => {
    return diffItems.reduce(
      (acc, d) => ({
        toCreate: acc.toCreate + d.toCreate,
        toUpdate: acc.toUpdate + d.toUpdate,
        toSkip: acc.toSkip + d.toSkip,
        toDelete: acc.toDelete + d.toDelete,
      }),
      { toCreate: 0, toUpdate: 0, toSkip: 0, toDelete: 0 }
    );
  }, [diffItems]);

  const toggleCollection = (
    list: BackupCollectionKey[],
    setter: (next: BackupCollectionKey[]) => void,
    key: BackupCollectionKey
  ) => {
    if (list.includes(key)) {
      setter(list.filter((k) => k !== key));
    } else {
      setter([...list, key]);
    }
  };

  const handleDownloadBackup = async () => {
    if (backupCols.length === 0) {
      onToast('Select at least one data section to back up.', 'error');
      return;
    }
    setCreatingBackup(true);
    try {
      const payload = await createBackupPayload({
        exportedBy: adminLabel,
        selectedCollections: backupCols,
      });
      const fileName = downloadBackupJson(payload);
      const meta: LastBackupMeta = {
        exportedAt: payload.exportedAt,
        fileName,
        total: payload.counts.total,
      };
      writeLastBackupMeta(meta);
      setLastBackup(meta);
      onToast(
        `Backup downloaded (${payload.counts.total.toLocaleString()} records → ${fileName}).`,
        'success'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Unable to generate database backup.',
        'error'
      );
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setParseError('');
    setRestoreSummary(null);
    setConfirmPhrase('');
    setParsingFile(true);
    try {
      const [parsed, live] = await Promise.all([
        parseAndValidateBackupFile(file),
        fetchFullLiveSnapshot(),
      ]);
      setParsedBackup(parsed);
      setLiveSnapshotForDiff(live);
      const nonEmpty = BACKUP_COLLECTIONS.map((c) => c.key).filter(
        (key) => parsed.payload.data[key].length > 0
      );
      setRestoreCols(nonEmpty.length > 0 ? nonEmpty : BACKUP_COLLECTIONS.map((c) => c.key));
      setRestoreMode('merge');
    } catch (err) {
      setParsedBackup(null);
      setLiveSnapshotForDiff(null);
      setParseError(err instanceof Error ? err.message : 'Could not read backup file.');
    } finally {
      setParsingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearBackupSelection = () => {
    setParsedBackup(null);
    setLiveSnapshotForDiff(null);
    setParseError('');
    setConfirmPhrase('');
    setRestoreSummary(null);
  };

  const canRunRestore =
    Boolean(parsedBackup) &&
    restoreCols.length > 0 &&
    !restoring &&
    (restoreMode === 'merge' || confirmPhrase.trim().toUpperCase() === 'RESTORE');

  const handleRunRestore = async () => {
    if (!parsedBackup || !canRunRestore) return;
    setRestoring(true);
    setRestoreSummary(null);
    setRestoreProgress({
      phase: autoSafetyBackup && restoreMode === 'replace'
        ? 'Saving automatic safety backup first...'
        : 'Preparing restore...',
      completedOps: 0,
      totalOps: 1,
      percent: 2,
    });

    try {
      if (autoSafetyBackup && restoreMode === 'replace') {
        const safetyPayload = await createBackupPayload({
          exportedBy: `${adminLabel} (Pre-Restore Safety)`,
        });
        const safetyName = `bcas-safety-pre-restore-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
        downloadBackupJson(safetyPayload, safetyName);
        const meta: LastBackupMeta = {
          exportedAt: safetyPayload.exportedAt,
          fileName: safetyName,
          total: safetyPayload.counts.total,
        };
        writeLastBackupMeta(meta);
        setLastBackup(meta);
      }

      const summary = await executeRestoreFromBackup({
        adminUid,
        backup: parsedBackup.payload.data,
        mode: restoreMode,
        selectedCollections: restoreCols,
        onProgress: setRestoreProgress,
      });

      setRestoreSummary(summary);
      setConfirmPhrase('');
      const refreshedLive = await fetchFullLiveSnapshot();
      setLiveSnapshotForDiff(refreshedLive);
      await onRefresh();

      onToast(
        `Restore complete: ${summary.created} added, ${summary.updated} updated${
          summary.deleted > 0 ? `, ${summary.deleted} removed` : ''
        }.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed.';
      onToast(
        msg.startsWith('{')
          ? 'Permission or validation error while restoring backup. Check that you are signed in as Admin.'
          : msg,
        'error'
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Backup &amp; Restore
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Download a verified JSON snapshot of all campus scheduling data, or safely restore from a previous backup. Admin access only.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={restoring || creatingBackup}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 self-start md:self-auto disabled:opacity-50"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Sync Live Counts</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Live Database Records</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {totalLiveRecords.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Across 6 campus collections</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Class Schedules</div>
          <div className="text-2xl font-bold text-[#1e3a5f] mt-1 tabular-nums">
            {liveCounts.schedules.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {liveCounts.scheduleHistory.toLocaleString()} history entries
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Custom Resources</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {(
              liveCounts.customLecturers +
              liveCounts.customClassrooms +
              liveCounts.subjects +
              liveCounts.classroomSettings
            ).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Staff, halls, modules &amp; settings
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Last Backup</div>
          <div className="text-sm font-bold text-slate-900 mt-2 truncate">
            {lastBackup
              ? new Date(lastBackup.exportedAt).toLocaleString()
              : 'Not taken yet'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
            {lastBackup
              ? `${lastBackup.total.toLocaleString()} records`
              : 'Recommended before major changes'}
          </div>
        </div>
      </div>

      {/* Main Split: Export Backup / Restore From File */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: CREATE & DOWNLOAD BACKUP */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 bg-[#112238] text-white flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
              <DatabaseBackup className="w-4.5 h-4.5 text-sky-300" />
            </div>
            <div>
              <h2 className="text-sm font-bold">Export Full Backup</h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Reads fresh data from Firestore with SHA-256 integrity seal
              </p>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Include data sections</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setBackupCols(BACKUP_COLLECTIONS.map((c) => c.key))}
                  className="text-[11px] font-semibold text-[#1e3a5f] hover:underline"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => setBackupCols([])}
                  className="text-[11px] font-semibold text-slate-500 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {BACKUP_COLLECTIONS.map((col) => {
                const checked = backupCols.includes(col.key);
                return (
                  <label
                    key={col.key}
                    className={`flex items-start gap-3 p-3 cursor-pointer transition-colors ${
                      checked ? 'bg-sky-50/50' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCollection(backupCols, setBackupCols, col.key)}
                      className="mt-0.5 accent-[#1e3a5f] w-4 h-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {col.label}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-slate-600 tabular-nums">
                          {liveCounts[col.key].toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {col.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                User login accounts and passwords are never included in backups for security. Keep exported <code className="font-mono text-slate-800">.json</code> files in a safe drive.
              </span>
            </div>

            <button
              type="button"
              disabled={creatingBackup || backupCols.length === 0 || restoring}
              onClick={() => void handleDownloadBackup()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] transition-colors disabled:opacity-50"
            >
              {creatingBackup ? (
                <InlineSmartSpinner size="sm" label="Exporting encrypted-hash snapshot..." />
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>
                    Download Backup (.json · {selectedBackupTotal.toLocaleString()} records)
                  </span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* RIGHT: RESTORE FROM BACKUP */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <RotateCcw className="w-4.5 h-4.5 text-amber-800" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Restore from Backup</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Upload a BCAS backup file to preview changes before writing to Firestore
                </p>
              </div>
            </div>
            {parsedBackup && !restoring && (
              <button
                type="button"
                onClick={handleClearBackupSelection}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear File</span>
              </button>
            )}
          </div>

          <div className="p-5 space-y-5">
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />

            {/* Upload dropzone */}
            {!parsedBackup && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                onClick={() => !parsingFile && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-sky-600 bg-sky-50'
                    : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-[#1e3a5f]'
                }`}
              >
                {parsingFile ? (
                  <div className="flex flex-col items-center gap-3 py-4">
                    <InlineSmartSpinner size="md" />
                    <div className="text-xs font-semibold text-slate-700">
                      Validating backup structure &amp; checksum...
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-3">
                      <Upload className="w-5 h-5 text-[#1e3a5f]" />
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      Drop your backup <code className="font-mono">.json</code> file here, or click to browse
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Only backup files exported from BCAS Campus Scheduler (v1) are accepted · max 25 MB
                    </p>
                  </>
                )}
              </div>
            )}

            {parseError && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                <span>{parseError}</span>
              </div>
            )}

            {/* Loaded Backup Preview */}
            {parsedBackup && (
              <>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      <FileJson className="w-4.5 h-4.5 text-[#1e3a5f]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {parsedBackup.fileName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Exported {new Date(parsedBackup.payload.exportedAt).toLocaleString()} ·{' '}
                        {formatBytes(parsedBackup.fileSizeBytes)} ·{' '}
                        {parsedBackup.payload.counts.total.toLocaleString()} records
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        By: <span className="font-medium text-slate-700">{parsedBackup.payload.exportedBy}</span>
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {parsedBackup.checksumStatus === 'verified' ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Integrity Verified
                      </span>
                    ) : parsedBackup.checksumStatus === 'mismatch' ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Checksum Mismatch
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-md">
                        No Checksum
                      </span>
                    )}
                  </div>
                </div>

                {parsedBackup.warnings.length > 0 && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-1 text-[11px] text-amber-900">
                    {parsedBackup.warnings.map((w, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Restore Mode Selector */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-800">Restore Mode</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        restoreMode === 'merge'
                          ? 'border-[#1e3a5f] bg-sky-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={restoreMode === 'merge'}
                          onChange={() => {
                            setRestoreMode('merge');
                            setConfirmPhrase('');
                          }}
                          className="accent-[#1e3a5f]"
                        />
                        <span className="text-xs font-bold text-slate-900">
                          Merge / Safe Restore (Recommended)
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1.5 pl-5 leading-snug">
                        Adds missing records and updates matching IDs. Existing records not in the backup are kept untouched.
                      </p>
                    </label>

                    <label
                      className={`p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        restoreMode === 'replace'
                          ? 'border-red-500 bg-red-50/60'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={restoreMode === 'replace'}
                          onChange={() => setRestoreMode('replace')}
                          className="accent-red-600"
                        />
                        <span className="text-xs font-bold text-red-900">
                          Full Replace (Clean Restore)
                        </span>
                      </div>
                      <p className="text-[11px] text-red-800/80 mt-1.5 pl-5 leading-snug">
                        Makes the selected collections match the backup exactly by deleting records not in the file.
                      </p>
                    </label>
                  </div>
                </div>

                {/* Comparison Diff Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                          <th className="py-2.5 px-3">Collection</th>
                          <th className="py-2.5 px-2 text-right">Live</th>
                          <th className="py-2.5 px-2 text-right">Backup</th>
                          <th className="py-2.5 px-2 text-right text-emerald-700">Add</th>
                          <th className="py-2.5 px-2 text-right text-sky-700">Update</th>
                          <th className="py-2.5 px-2 text-right text-slate-500">Skip</th>
                          <th className="py-2.5 px-3 text-right text-red-700">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {diffItems.map((row) => {
                          const checked = restoreCols.includes(row.key);
                          return (
                            <tr
                              key={row.key}
                              className={checked ? 'bg-white' : 'bg-slate-50/70 opacity-60'}
                            >
                              <td className="py-2.5 px-3">
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      toggleCollection(restoreCols, setRestoreCols, row.key)
                                    }
                                    className="accent-[#1e3a5f] w-3.5 h-3.5 shrink-0"
                                  />
                                  <span className="font-medium text-slate-800">{row.label}</span>
                                </label>
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                                {row.currentCount}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900 font-semibold">
                                {row.backupCount}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                                {checked ? row.toCreate : '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-sky-700 font-semibold">
                                {checked ? row.toUpdate : '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500">
                                {checked ? row.toSkip : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700 font-semibold">
                                {checked ? row.toDelete : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Extra safety guard for Full Replace */}
                {restoreMode === 'replace' && (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
                    <label className="flex items-start gap-2.5 cursor-pointer text-xs text-red-950">
                      <input
                        type="checkbox"
                        checked={autoSafetyBackup}
                        onChange={(e) => setAutoSafetyBackup(e.target.checked)}
                        className="mt-0.5 accent-red-600 w-4 h-4 shrink-0"
                      />
                      <span>
                        <strong>Automatically download a safety backup</strong> of the current live database before replacing ({diffTotals.toDelete.toLocaleString()} record{diffTotals.toDelete === 1 ? '' : 's'} will be removed).
                      </span>
                    </label>
                    <div>
                      <label className="block text-[11px] font-semibold text-red-900 mb-1">
                        Type <code className="font-mono font-bold">RESTORE</code> to confirm full replace
                      </label>
                      <input
                        type="text"
                        value={confirmPhrase}
                        onChange={(e) => setConfirmPhrase(e.target.value)}
                        placeholder="RESTORE"
                        className="w-full sm:w-56 px-3 py-2 text-xs font-mono bg-white border border-red-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400/30"
                      />
                    </div>
                  </div>
                )}

                {/* Progress bar */}
                {restoring && restoreProgress && (
                  <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#1e3a5f]">
                      <span className="inline-flex items-center gap-2">
                        <InlineSmartSpinner size="xs" />
                        <span>{restoreProgress.phase}</span>
                      </span>
                      <span className="font-mono tabular-nums">{restoreProgress.percent}%</span>
                    </div>
                    <div className="h-2 bg-white rounded-full overflow-hidden border border-sky-200">
                      <div
                        className="h-full bg-[#1e3a5f] transition-all duration-300 rounded-full"
                        style={{ width: `${restoreProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Summary after restore */}
                {restoreSummary && !restoring && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5 text-emerald-700" />
                    <div>
                      <div className="font-bold">Restore completed successfully</div>
                      <div className="mt-1">
                        Added <strong>{restoreSummary.created}</strong> · Updated{' '}
                        <strong>{restoreSummary.updated}</strong> · Skipped{' '}
                        <strong>{restoreSummary.skipped}</strong>
                        {restoreSummary.deleted > 0 && (
                          <>
                            {' '}· Removed <strong>{restoreSummary.deleted}</strong>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Action Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="text-[11px] text-slate-500">
                    Will apply{' '}
                    <strong className="text-slate-800">
                      {(diffTotals.toCreate + diffTotals.toUpdate).toLocaleString()}
                    </strong>{' '}
                    writes
                    {diffTotals.toDelete > 0 && (
                      <>
                        {' '}and <strong className="text-red-700">{diffTotals.toDelete.toLocaleString()}</strong> removals
                      </>
                    )}
                    .
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                    >
                      Choose Different File
                    </button>
                    <button
                      type="button"
                      disabled={!canRunRestore}
                      onClick={() => void handleRunRestore()}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-lg transition-colors disabled:opacity-50 ${
                        restoreMode === 'replace'
                          ? 'bg-red-700 hover:bg-red-800'
                          : 'bg-[#1e3a5f] hover:bg-[#162d4b]'
                      }`}
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>
                        {restoring
                          ? 'Restoring...'
                          : restoreMode === 'replace'
                            ? 'Replace Database'
                            : 'Restore Backup'}
                      </span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
