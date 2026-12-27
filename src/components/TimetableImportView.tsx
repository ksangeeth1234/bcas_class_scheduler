import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ALL_DEPARTMENTS,
  DAYS_OF_WEEK,
  getDepartmentTone,
  getGroupedLecturers,
} from '../data/bcasDirectory';
import { createCustomLecturer } from '../lib/firestoreService';
import {
  formatDateDisplay,
  formatDurationCompact,
  getDayName,
  getSlotWindow,
  offsetWeeks,
  timeToMinutes,
} from '../lib/schedulerEngine';
import {
  ImportCommitProgress,
  ImportCommitResult,
  ReconciledImportRow,
  commitImportedSchedules,
  downloadTimetableImportTemplate,
  mapWindowToSlotIds,
  nextDateForDayName,
  parseTimetableExcel,
  parseTimetablePdfOrImage,
  reconcileImportEntries,
} from '../lib/timetableImportEngine';
import {
  Classroom,
  FacultyType,
  Lecturer,
  ScheduleDoc,
  SubjectDoc,
} from '../types';
import { ComboboxOption, SearchableCombobox } from './SearchableCombobox';
import { InlineSmartSpinner, TimetableImportLoader } from './SmartLoader';

const WEEK_OPTIONS = [0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 52];

const DESIGNATION_OPTIONS = [
  'Internal Lecturer',
  'Internal Assistant Lecturer',
  'Lecturer Cum Coordinator',
  'Senior Lecturer Cum Coordinator',
  'Assistant Lecturer Cum Coordinator',
  'Deputy HOD',
  'HOD',
  'Professor',
  'Visiting Lecturer',
];

interface TimetableImportViewProps {
  uid: string;
  schedules: ScheduleDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
  subjects: SubjectDoc[];
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export function TimetableImportView({
  uid,
  schedules,
  lecturers,
  classrooms,
  subjects,
  onRefresh,
  onToast,
}: TimetableImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedDay, setSelectedDay] = useState<string>('Monday');
  const [anchorDate, setAnchorDate] = useState<string>(() => nextDateForDayName('Monday'));
  const [importedDays, setImportedDays] = useState<Record<string, number>>({});

  // Upload & extraction state
  const [isDragging, setIsDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [currentFileName, setCurrentFileName] = useState('');
  const [extractError, setExtractError] = useState('');

  // Extracted & reconciled rows
  const [rows, setRows] = useState<ReconciledImportRow[]>([]);
  const [activeTab, setActiveTab] = useState<'active' | 'excluded'>('active');
  const [filterUnmatchedOnly, setFilterUnmatchedOnly] = useState(false);

  // Recurrence (exact same options as Add Schedule)
  const [repeatWeekly, setRepeatWeekly] = useState(true);
  const [direction, setDirection] = useState<'future' | 'prev' | 'both'>('future');
  const [futureWeeks, setFutureWeeks] = useState(4);
  const [previousWeeks, setPreviousWeeks] = useState(0);

  // Inline Add New Lecturer modal
  const [addLecRowId, setAddLecRowId] = useState<string | null>(null);
  const [newLecName, setNewLecName] = useState('');
  const [newLecDept, setNewLecDept] = useState(ALL_DEPARTMENTS[2]);
  const [newLecType, setNewLecType] = useState<FacultyType>('Internal');
  const [newLecDesig, setNewLecDesig] = useState('Internal Lecturer');
  const [newLecCode, setNewLecCode] = useState('');
  const [addingLec, setAddingLec] = useState(false);

  // Commit state
  const [committing, setCommitting] = useState(false);
  const [commitProgress, setCommitProgress] = useState<ImportCommitProgress | null>(null);
  const [commitError, setCommitError] = useState('');
  const [lastResult, setLastResult] = useState<ImportCommitResult | null>(null);

  const groupedLecturers = useMemo(() => getGroupedLecturers(lecturers), [lecturers]);

  const lecturerOptions: ComboboxOption[] = useMemo(() => {
    const opts: ComboboxOption[] = [];
    for (const g of groupedLecturers) {
      const tone = getDepartmentTone(g.department);
      for (const l of g.lecturers) {
        opts.push({
          value: l.id,
          label: l.name,
          sublabel: `${l.designation} · ${l.facultyType}`,
          meta: l.id,
          group: `Department of ${g.department}`,
          accentHex: tone.hex,
        });
      }
    }
    return opts;
  }, [groupedLecturers]);

  const classroomOptions: ComboboxOption[] = useMemo(
    () =>
      classrooms.map((c) => ({
        value: c.facilityId,
        label: c.name,
        sublabel: `${c.facilityId} · ${c.category}`,
        meta: c.isVirtual ? 'Online' : `${c.capacity} seats`,
        group: c.category,
        accentHex: c.status === 'Maintenance' ? '#dc2626' : '#059669',
      })),
    [classrooms]
  );

  const effectiveFutureWeeks =
    repeatWeekly && (direction === 'future' || direction === 'both') ? futureWeeks : 0;
  const effectivePrevWeeks =
    repeatWeekly && (direction === 'prev' || direction === 'both') ? previousWeeks : 0;
  const totalAffectedDates = 1 + effectiveFutureWeeks + effectivePrevWeeks;

  const activeList = useMemo(
    () => rows.filter((r) => !r.excludedByRule),
    [rows]
  );
  const excludedList = useMemo(
    () => rows.filter((r) => r.excludedByRule),
    [rows]
  );
  const displayedActive = useMemo(
    () =>
      filterUnmatchedOnly
        ? activeList.filter((r) => !r.lecturerId || (!r.classroomId && r.classType !== 'Online'))
        : activeList,
    [activeList, filterUnmatchedOnly]
  );

  const stats = useMemo(() => {
    const includedRows = rows.filter((r) => r.included);
    const missingLecturer = includedRows.filter((r) => !r.lecturerId).length;
    const missingHall = includedRows.filter(
      (r) => r.classType !== 'Online' && !r.classroomId
    ).length;
    const invalidTime = includedRows.filter(
      (r) => !r.startTime || !r.endTime || timeToMinutes(r.endTime) <= timeToMinutes(r.startTime)
    ).length;
    const newModulesSet = new Set(
      includedRows
        .filter((r) => r.isNewModule && r.moduleLabel.trim())
        .map((r) => r.moduleLabel.trim().toLowerCase())
    );
    const newBatchesSet = new Set(
      includedRows
        .filter((r) => r.isNewBatch && r.batchName.trim())
        .map((r) => r.batchName.trim().toLowerCase())
    );
    return {
      totalExtracted: rows.length,
      included: includedRows.length,
      excluded: excludedList.length,
      missingLecturer,
      missingHall,
      invalidTime,
      newModules: newModulesSet.size,
      newBatches: newBatchesSet.size,
      hasBlockingIssues: missingLecturer > 0 || missingHall > 0 || invalidTime > 0,
    };
  }, [rows, excludedList.length]);

  const handleSelectDay = (day: string) => {
    setSelectedDay(day);
    setAnchorDate(nextDateForDayName(day));
    setExtractError('');
    setLastResult(null);
  };

  const handleFilePicked = async (file: File | null | undefined) => {
    if (!file) return;
    setExtractError('');
    setLastResult(null);
    setCurrentFileName(file.name);
    setAnalyzing(true);
    try {
      const lower = file.name.toLowerCase();
      const isExcel =
        lower.endsWith('.xlsx') ||
        lower.endsWith('.xls') ||
        file.type.includes('spreadsheet') ||
        file.type.includes('excel');

      const extracted = isExcel
        ? await parseTimetableExcel(file, selectedDay)
        : await parseTimetablePdfOrImage(file, selectedDay);

      // Snap anchorDate if the timetable header explicitly names another weekday
      let targetDay = selectedDay;
      let targetDate = anchorDate;
      if (extracted.dayName) {
        const matched = DAYS_OF_WEEK.find(
          (d) => d.toLowerCase() === extracted.dayName.toLowerCase()
        );
        if (matched && matched !== selectedDay) {
          targetDay = matched;
          targetDate = nextDateForDayName(matched);
          setSelectedDay(matched);
          setAnchorDate(targetDate);
        }
      }

      const reconciled = reconcileImportEntries({
        entries: extracted.entries,
        anchorDate: targetDate,
        lecturers,
        classrooms,
        subjects,
        schedules,
      });

      setRows(reconciled);
      setActiveTab('active');
      setFilterUnmatchedOnly(false);

      const excCount = reconciled.filter((r) => r.excludedByRule).length;
      const incCount = reconciled.length - excCount;
      onToast(
        `Scanned ${reconciled.length} block${reconciled.length === 1 ? '' : 's'} for ${targetDay}: ${incCount} ready, ${excCount} excluded (exam/rescheduled/crossed-out).`,
        'success'
      );
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Unable to parse timetable file.');
    } finally {
      setAnalyzing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateRowTime = (rowId: string, field: 'startTime' | 'endTime', value: string) => {
    const isHHMM = /^\d{2}:\d{2}$/.test(value);
    const minsToHHMM = (total: number) => {
      const clamped = Math.max(0, Math.min(23 * 60 + 55, total));
      const h = Math.floor(clamped / 60);
      const m = clamped % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };

    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        let nextStart = field === 'startTime' ? value : r.startTime;
        let nextEnd = field === 'endTime' ? value : r.endTime;

        // If user moves startTime forward past current endTime, preserve previous duration
        // instead of immediately locking them into an "Invalid time" error.
        if (
          field === 'startTime' &&
          isHHMM &&
          /^\d{2}:\d{2}$/.test(r.endTime) &&
          timeToMinutes(nextStart) >= timeToMinutes(r.endTime)
        ) {
          const prevDur =
            /^\d{2}:\d{2}$/.test(r.startTime) && timeToMinutes(r.endTime) > timeToMinutes(r.startTime)
              ? timeToMinutes(r.endTime) - timeToMinutes(r.startTime)
              : 60;
          nextEnd = minsToHHMM(timeToMinutes(nextStart) + Math.max(30, prevDur));
        }

        const next: ReconciledImportRow = {
          ...r,
          startTime: nextStart,
          endTime: nextEnd,
        };

        if (
          /^\d{2}:\d{2}$/.test(nextStart) &&
          /^\d{2}:\d{2}$/.test(nextEnd) &&
          timeToMinutes(nextEnd) > timeToMinutes(nextStart)
        ) {
          const day = getDayName(anchorDate) || selectedDay;
          const ids = mapWindowToSlotIds(nextStart, nextEnd, day);
          const win = getSlotWindow(ids);
          next.timeSlotIds = ids;
          next.totalHours = Math.max(
            0.1,
            win.totalHours > 0
              ? win.totalHours
              : Math.round(((timeToMinutes(nextEnd) - timeToMinutes(nextStart)) / 60) * 100) / 100
          );
        }
        return next;
      })
    );
  };

  const updateRow = (rowId: string, patch: Partial<ReconciledImportRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r))
    );
  };

  const handleAssignLecturer = (rowId: string, lecturerId: string) => {
    const lec = lecturers.find((l) => l.id === lecturerId);
    updateRow(rowId, {
      lecturerId,
      lecturerMatch: lecturerId ? 'exact' : 'none',
      department: lec?.department ?? 'Unassigned',
    });
  };

  const handleAssignHall = (rowId: string, classroomId: string) => {
    const room = classrooms.find((c) => c.facilityId === classroomId);
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              classroomId,
              classroomMatch: classroomId ? 'exact' : 'none',
              classType: room?.isVirtual ? 'Online' : r.classType,
            }
          : r
      )
    );
  };

  const openAddLecturerModal = (row: ReconciledImportRow) => {
    setAddLecRowId(row.rowId);
    setNewLecName(row.lecturerRaw || '');
    setNewLecDept(ALL_DEPARTMENTS[2]);
    setNewLecType('Internal');
    setNewLecDesig('Internal Lecturer');
    setNewLecCode('');
  };

  const handleCreateLecturerForRow = async () => {
    if (!newLecName.trim() || !addLecRowId) return;
    setAddingLec(true);
    try {
      const created = await createCustomLecturer({
        uid,
        name: newLecName.trim(),
        department: newLecDept,
        designation: newLecDesig,
        facultyType: newLecType,
        lecturerCode: newLecCode.trim() || undefined,
      });
      await onRefresh();

      // Match this newly created lecturer to the target row AND any other unmatched row with the same raw lecturer text
      const targetRow = rows.find((r) => r.rowId === addLecRowId);
      const matchKey = (targetRow?.lecturerRaw ?? '').trim().toLowerCase();
      setRows((prev) =>
        prev.map((r) => {
          if (
            r.rowId === addLecRowId ||
            (!r.lecturerId && matchKey && r.lecturerRaw.trim().toLowerCase() === matchKey)
          ) {
            return {
              ...r,
              lecturerId: created.id,
              lecturerMatch: 'exact',
              department: created.department,
            };
          }
          return r;
        })
      );
      setAddLecRowId(null);
      onToast(`Added ${created.name} (${created.department}) and linked to matching rows.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create new lecturer.', 'error');
    } finally {
      setAddingLec(false);
    }
  };

  const formatFriendlyCommitError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err ?? 'Failed to import schedules.');
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as {
          error?: string;
          path?: string;
          authInfo?: { email?: string; emailVerified?: boolean };
        };
        const base = parsed.error || 'Firestore write rejected.';
        if (base.toLowerCase().includes('permission')) {
          return `Database permission denied (${parsed.path || 'schedules'}). Make sure your signed-in account (${parsed.authInfo?.email || 'current user'}) has Admin access and verified email.`;
        }
        return `Database write failed (${parsed.path || 'schedules'}): ${base}`;
      } catch {
        return raw;
      }
    }
    return raw;
  };

  const handleCommit = async () => {
    setCommitError('');
    if (stats.included === 0) {
      const msg = 'Select at least one class row to import.';
      setCommitError(msg);
      onToast(msg, 'error');
      return;
    }
    if (stats.hasBlockingIssues) {
      const msg =
        'Please resolve missing lecturers, halls, or invalid time ranges before importing.';
      setCommitError(msg);
      setFilterUnmatchedOnly(true);
      setActiveTab('active');
      onToast(msg, 'error');
      return;
    }
    setCommitting(true);
    setCommitProgress({
      phase: 'Preparing batch import...',
      percent: 5,
      completed: 0,
      total: stats.included * totalAffectedDates,
    });
    try {
      const result = await commitImportedSchedules({
        uid,
        rows,
        recurrence: {
          anchorDate,
          repeatWeekly,
          direction,
          futureWeeks: effectiveFutureWeeks,
          previousWeeks: effectivePrevWeeks,
        },
        existingSchedules: schedules,
        lecturers,
        classrooms,
        subjects,
        onProgress: setCommitProgress,
      });

      setLastResult(result);
      if (result.createdSchedules > 0) {
        setImportedDays((prev) => ({
          ...prev,
          [selectedDay]: (prev[selectedDay] ?? 0) + result.createdSchedules,
        }));
      }
      await onRefresh();
      if (result.createdSchedules === 0 && result.skippedConflicts > 0) {
        onToast(
          `0 schedules saved — all ${result.skippedConflicts} slot(s) already existed or conflicted on those dates.`,
          'error'
        );
      } else {
        onToast(
          `Imported ${result.createdSchedules} schedule${result.createdSchedules === 1 ? '' : 's'}${
            result.createdModules > 0 ? `, auto-created ${result.createdModules} new module(s)` : ''
          }${result.skippedConflicts > 0 ? `, skipped ${result.skippedConflicts} conflict(s)` : ''}.`,
          'success'
        );
      }
    } catch (err) {
      const friendly = formatFriendlyCommitError(err);
      setCommitError(friendly);
      onToast(friendly, 'error');
    } finally {
      setCommitting(false);
    }
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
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
            Smart Timetable Import
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Upload daily matrix PDFs or Excel files (Monday–Sunday) to feed classes automatically. Exams, rescheduled labels, and crossed-out words are skipped automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadTimetableImportTemplate(selectedDay)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#1e3a5f] bg-white border border-slate-200 rounded-lg hover:bg-sky-50 self-start md:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download {selectedDay} Excel Template</span>
        </button>
      </div>

      {/* Day-wise Tabs (Monday -> Sunday) */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 overflow-x-auto">
        {DAYS_OF_WEEK.map((day) => {
          const active = selectedDay === day;
          const importedCount = importedDays[day] ?? 0;
          return (
            <button
              key={day}
              type="button"
              onClick={() => handleSelectDay(day)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-2 ${
                active
                  ? 'bg-[#112238] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{day}</span>
              {importedCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                    active ? 'bg-emerald-500/25 text-emerald-200' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  +{importedCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Upload + Anchor Date + Recurrence Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Upload Dropzone */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.xlsx,.xls,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => void handleFilePicked(e.target.files?.[0])}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFilePicked(e.dataTransfer.files?.[0]);
            }}
            onClick={() => !analyzing && fileInputRef.current?.click()}
            className={`flex-1 min-h-[175px] border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-sky-600 bg-sky-50'
                : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-[#1e3a5f]'
            }`}
          >
            <div className="flex items-center gap-2 mb-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                <FileText className="w-5 h-5 text-red-700" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
              </div>
            </div>
            <div className="text-sm font-bold text-slate-900">
              Drop {selectedDay}&apos;s Timetable PDF or Excel file here
            </div>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              Matrix format with Lecture Halls on the left column and Time Slots along the top row. Digital <code className="font-mono">.pdf</code> and <code className="font-mono">.xlsx</code> / <code className="font-mono">.xls</code> files parse locally with no API key required.
            </p>
            <div className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1e3a5f] text-white text-xs font-semibold">
              <Upload className="w-3.5 h-3.5" />
              <span>Browse File</span>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-sky-700" />
              Expected cell example:
            </span>
            <code className="font-mono text-slate-800">
              DHM B21 - OHS - Ms. Semini (9am-12pm)
            </code>
            <span className="text-slate-400">|</span>
            <code className="font-mono text-slate-800">
              HND DL B04-SC-Mr.Ravindu-DL
            </code>
            <span className="text-sky-700 font-medium">(-DL = Online)</span>
          </div>

          {extractError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{extractError}</span>
            </div>
          )}
        </div>

        {/* Anchor Date & Recurrence (Exact same options as Add Schedule) */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 pb-2 border-b border-slate-200">
            <CalendarDays className="w-4 h-4 text-[#1e3a5f]" />
            <span>Start Date &amp; Repeat Schedule</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Starting {selectedDay} Date <span className="text-red-600">*</span>
            </label>
            <input
              type="date"
              value={anchorDate}
              onChange={(e) => {
                const nextDate = e.target.value;
                setAnchorDate(nextDate);
                const dName = getDayName(nextDate);
                if (dName) setSelectedDay(dName);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
            />
          </div>

          <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="text-xs font-bold text-slate-900">Schedule Duration</div>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="radio"
                  checked={!repeatWeekly}
                  onChange={() => setRepeatWeekly(false)}
                  className="accent-[#1e3a5f]"
                />
                <span>This date only</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="radio"
                  checked={repeatWeekly}
                  onChange={() => setRepeatWeekly(true)}
                  className="accent-[#1e3a5f]"
                />
                <span>Apply schedule to multiple weeks</span>
              </label>
            </div>

            {repeatWeekly && (
              <div className="pt-2.5 border-t border-slate-200 space-y-2.5">
                <div className="flex flex-wrap gap-3 text-xs">
                  {(
                    [
                      ['future', 'Future Dates Only'],
                      ['both', 'Previous + Current + Future'],
                      ['prev', 'Previous Dates Only'],
                    ] as const
                  ).map(([val, label]) => (
                    <label key={val} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={direction === val}
                        onChange={() => setDirection(val)}
                        className="accent-[#1e3a5f]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {(direction === 'future' || direction === 'both') && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Future Weeks
                      </label>
                      <select
                        value={futureWeeks}
                        onChange={(e) => setFutureWeeks(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        {WEEK_OPTIONS.map((w) => (
                          <option key={w} value={w}>
                            {w === 0 ? 'None' : w === 52 ? '52 wks (1 yr)' : `${w} week${w > 1 ? 's' : ''}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {(direction === 'prev' || direction === 'both') && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Previous Weeks
                      </label>
                      <select
                        value={previousWeeks}
                        onChange={(e) => setPreviousWeeks(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        {WEEK_OPTIONS.map((w) => (
                          <option key={w} value={w}>
                            {w === 0 ? 'None' : w === 52 ? '52 wks (1 yr)' : `${w} week${w > 1 ? 's' : ''}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5">
                  <strong className="font-mono text-slate-900">{totalAffectedDates}</strong> date{totalAffectedDates === 1 ? '' : 's'} per class{' '}
                  ({effectivePrevWeeks > 0 ? `from ${formatDateDisplay(offsetWeeks(anchorDate, -effectivePrevWeeks))} · ` : ''}
                  {formatDateDisplay(anchorDate)}
                  {effectiveFutureWeeks > 0 ? ` → ${formatDateDisplay(offsetWeeks(anchorDate, effectiveFutureWeeks))}` : ''}).
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Persistent Commit Error Banner */}
      {commitError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start justify-between gap-3 text-xs text-red-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4.5 h-4.5 text-red-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Could not feed data to Firebase</div>
              <div className="mt-0.5 break-words">{commitError}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCommitError('')}
            className="p-1 text-red-600 hover:text-red-900 shrink-0"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Commit Result Banner */}
      {lastResult && (
        <div
          className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
            lastResult.createdSchedules === 0 && lastResult.skippedConflicts > 0
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {lastResult.createdSchedules === 0 && lastResult.skippedConflicts > 0 ? (
              <AlertTriangle className="w-4.5 h-4.5 text-amber-700 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-700 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-bold">
                {lastResult.createdSchedules === 0 && lastResult.skippedConflicts > 0
                  ? `No new schedules saved for ${selectedDay}`
                  : `Timetable feed completed for ${selectedDay}`}
              </div>
              <div className="mt-0.5">
                Created <strong>{lastResult.createdSchedules}</strong> schedule record{lastResult.createdSchedules === 1 ? '' : 's'}
                {lastResult.createdModules > 0 && (
                  <>
                    {' '}· Auto-added <strong>{lastResult.createdModules}</strong> new module{lastResult.createdModules === 1 ? '' : 's'}
                  </>
                )}
                {lastResult.skippedConflicts > 0 && (
                  <>
                    {' '}· Skipped <strong>{lastResult.skippedConflicts}</strong> conflicting/duplicate slot{lastResult.skippedConflicts === 1 ? '' : 's'}
                  </>
                )}
              </div>
            </div>
          </div>
          <span className="text-[11px] font-medium opacity-80">
            {lastResult.createdSchedules === 0 && lastResult.skippedConflicts > 0
              ? 'These slots already exist or overlap on the selected date(s).'
              : 'Select the next day tab above to continue importing Tuesday–Sunday.'}
          </span>
        </div>
      )}

      {/* Review & Reconciliation Workspace */}
      {rows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Tabs + Filters */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('active')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'active'
                    ? 'bg-white border border-slate-200 text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ready &amp; Needs Review ({activeList.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('excluded')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'excluded'
                    ? 'bg-white border border-slate-200 text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Excluded by Rules ({excludedList.length})
              </button>
            </div>

            {activeTab === 'active' && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600">
                  <Filter className="w-3.5 h-3.5" />
                  <input
                    type="checkbox"
                    checked={filterUnmatchedOnly}
                    onChange={(e) => setFilterUnmatchedOnly(e.target.checked)}
                    className="accent-[#1e3a5f]"
                  />
                  <span>Show unmatched only</span>
                </label>
                <button
                  type="button"
                  onClick={() => setRows([])}
                  className="text-xs font-medium text-slate-500 hover:text-red-700"
                >
                  Clear preview
                </button>
              </div>
            )}
          </div>

          {/* Active Reconciliation Table */}
          {activeTab === 'active' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2.5 pl-4 pr-2 w-10">Use</th>
                    <th className="py-2.5 px-2 min-w-[200px]">Lecture Hall</th>
                    <th className="py-2.5 px-2 min-w-[260px]">Time Window</th>
                    <th className="py-2.5 px-2 min-w-[130px]">Batch</th>
                    <th className="py-2.5 px-2 min-w-[165px]">Module / Subject</th>
                    <th className="py-2.5 px-2 min-w-[245px]">Lecturer (Search or Add)</th>
                    <th className="py-2.5 px-2 min-w-[140px]">Notes</th>
                    <th className="py-2.5 pl-2 pr-4 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedActive.map((row) => {
                    const lecMissing = row.included && !row.lecturerId;
                    const hallMissing =
                      row.included && row.classType !== 'Online' && !row.classroomId;
                    const tone = row.lecturerId ? getDepartmentTone(row.department) : null;
                    const invalidTime =
                      !/^\d{2}:\d{2}$/.test(row.startTime) ||
                      !/^\d{2}:\d{2}$/.test(row.endTime) ||
                      timeToMinutes(row.endTime) <= timeToMinutes(row.startTime);

                    return (
                      <tr
                        key={row.rowId}
                        className={`align-top transition-colors ${
                          !row.included
                            ? 'bg-slate-50/60 opacity-60'
                            : lecMissing || hallMissing || invalidTime
                              ? 'bg-amber-50/50'
                              : 'hover:bg-slate-50/60'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={row.included}
                            onChange={(e) => updateRow(row.rowId, { included: e.target.checked })}
                            className="mt-1 accent-[#1e3a5f] w-4 h-4"
                          />
                        </td>

                        {/* Hall */}
                        <td className="py-2.5 px-2 space-y-1">
                          <SearchableCombobox
                            options={classroomOptions}
                            value={row.classroomId}
                            onChange={(val) => handleAssignHall(row.rowId, val)}
                            placeholder={`Match "${row.hallRaw}"...`}
                            emptyText="Hall not found"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                            <span className="text-slate-400 truncate max-w-[125px]" title={row.hallRaw}>
                              PDF: {row.hallRaw}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(row.rowId, {
                                  classType: row.classType === 'Online' ? 'Physical' : 'Online',
                                })
                              }
                              title="Toggle Physical / Online class mode"
                              className={`px-1.5 py-0.5 rounded font-semibold border transition-colors ${
                                row.classType === 'Online'
                                  ? 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {row.classType === 'Online' ? 'Online' : 'Physical'}
                            </button>
                            {hallMissing && (
                              <span className="w-full text-amber-800 font-semibold">Pick hall</span>
                            )}
                          </div>
                        </td>

                        {/* Time Window */}
                        <td className="py-2.5 px-2 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              aria-label="Start time"
                              value={row.startTime}
                              onChange={(e) => updateRowTime(row.rowId, 'startTime', e.target.value)}
                              className="w-[114px] px-2 py-1 text-[11px] font-mono border border-slate-200 rounded bg-white focus:border-[#1e3a5f] focus:outline-none"
                            />
                            <span className="text-slate-400">–</span>
                            <input
                              type="time"
                              aria-label="End time"
                              value={row.endTime}
                              onChange={(e) => updateRowTime(row.rowId, 'endTime', e.target.value)}
                              className="w-[114px] px-2 py-1 text-[11px] font-mono border border-slate-200 rounded bg-white focus:border-[#1e3a5f] focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10.5px]">
                            {invalidTime ? (
                              <span className="text-red-600 font-semibold">End must be after start</span>
                            ) : (
                              <span className="font-mono font-semibold text-[#1e3a5f]">
                                {formatDurationCompact(row.totalHours)}
                              </span>
                            )}
                            {row.hasConflictOnAnchor && (
                              <span
                                className="text-amber-800 font-semibold truncate max-w-[125px]"
                                title={row.conflictNote}
                              >
                                Conflict on start
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Batch */}
                        <td className="py-2.5 px-2 space-y-1">
                          <input
                            type="text"
                            value={row.batchName}
                            onChange={(e) => updateRow(row.rowId, { batchName: e.target.value })}
                            placeholder="e.g., DHM B21"
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                          />
                          {row.isNewBatch && row.batchName.trim() && (
                            <span className="inline-block text-[10px] font-semibold text-sky-700">
                              New batch
                            </span>
                          )}
                        </td>

                        {/* Module */}
                        <td className="py-2.5 px-2 space-y-1">
                          <input
                            type="text"
                            value={row.moduleLabel}
                            onChange={(e) =>
                              updateRow(row.rowId, {
                                moduleLabel: e.target.value,
                                matchedSubjectId: '',
                              })
                            }
                            placeholder="e.g., OHS"
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                          />
                          {row.isNewModule && row.moduleLabel.trim() && (
                            <span className="inline-block text-[10px] font-semibold text-emerald-700">
                              Will auto-add module
                            </span>
                          )}
                        </td>

                        {/* Lecturer Reconciliation */}
                        <td className="py-2.5 px-2 space-y-1.5">
                          <SearchableCombobox
                            options={lecturerOptions}
                            value={row.lecturerId}
                            onChange={(val) => handleAssignLecturer(row.rowId, val)}
                            placeholder={`Search "${row.lecturerRaw || 'lecturer'}"...`}
                            emptyText="Not in database"
                            addNewLabel={`Add "${row.lecturerRaw || 'new lecturer'}"`}
                            onAddNew={() => openAddLecturerModal(row)}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                            {row.lecturerId && tone ? (
                              <span className="inline-flex items-center gap-1 text-slate-600">
                                <span className={`w-2 h-2 rounded-full ${tone.bar}`} />
                                <span>{row.department}</span>
                                {row.lecturerMatch === 'fuzzy' && (
                                  <span className="text-amber-700 font-semibold">· Auto-matched</span>
                                )}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openAddLecturerModal(row)}
                                className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                              >
                                <UserPlus className="w-3 h-3" />
                                <span>Add &ldquo;{row.lecturerRaw || 'New'}&rdquo;</span>
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Notes */}
                        <td className="py-2.5 px-2">
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) => updateRow(row.rowId, { notes: e.target.value })}
                            placeholder="Optional note..."
                            className="w-full px-2 py-1.5 text-[11px] border border-slate-200 rounded bg-white"
                          />
                          {row.excludeDetail && (
                            <div className="text-[10px] text-amber-700 mt-1 leading-tight">
                              Skipped struck text: {row.excludeDetail}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 pl-2 pr-4">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.rowId)}
                            className="p-1 text-slate-400 hover:text-red-700 rounded"
                            title="Remove row"
                            aria-label="Remove row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Excluded by Rules Tab */
            <div className="divide-y divide-slate-100 text-xs">
              {excludedList.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  No exams, rescheduled classes, or crossed-out entries were found in this file.
                </div>
              ) : (
                excludedList.map((row) => (
                  <div
                    key={row.rowId}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                            row.excludeReason === 'exam'
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : row.excludeReason === 'rescheduled'
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-slate-200 border-slate-300 text-slate-800'
                          }`}
                        >
                          {row.excludeReason === 'strikethrough'
                            ? 'Crossed Out'
                            : row.excludeReason}
                        </span>
                        <span className="font-semibold text-slate-900">{row.hallRaw}</span>
                        <span className="font-mono text-slate-500">
                          {row.startTime}–{row.endTime}
                        </span>
                      </div>
                      <div className="text-slate-600 mt-1 line-through">{row.rawText}</div>
                      {row.excludeDetail && (
                        <div className="text-[11px] text-slate-400 mt-0.5">{row.excludeDetail}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => updateRow(row.rowId, { excludedByRule: false, included: true })}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-sky-50 hover:text-[#1e3a5f] shrink-0"
                    >
                      Include Anyway
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Footer Action Bar */}
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>
                <strong className="text-slate-900">{stats.included}</strong> class{stats.included === 1 ? '' : 'es'} ×{' '}
                <strong className="text-slate-900">{totalAffectedDates}</strong> date{totalAffectedDates === 1 ? '' : 's'} ={' '}
                <strong className="font-mono text-[#1e3a5f]">
                  {stats.included * totalAffectedDates}
                </strong>{' '}
                total sessions
              </span>
              {stats.newModules > 0 && (
                <span className="text-emerald-700 font-medium">
                  · {stats.newModules} new module{stats.newModules === 1 ? '' : 's'} auto-added
                </span>
              )}
              {stats.missingLecturer > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('active');
                    setFilterUnmatchedOnly(true);
                  }}
                  className="text-amber-800 font-semibold underline hover:text-amber-950"
                >
                  · {stats.missingLecturer} unmatched lecturer{stats.missingLecturer === 1 ? '' : 's'}
                </button>
              )}
              {stats.missingHall > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('active');
                    setFilterUnmatchedOnly(true);
                  }}
                  className="text-amber-800 font-semibold underline hover:text-amber-950"
                >
                  · {stats.missingHall} unmatched hall{stats.missingHall === 1 ? '' : 's'}
                </button>
              )}
              {stats.invalidTime > 0 && (
                <span className="text-red-700 font-semibold">
                  · {stats.invalidTime} invalid time range{stats.invalidTime === 1 ? '' : 's'}
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={committing || stats.included === 0 || stats.hasBlockingIssues}
              onClick={() => void handleCommit()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] transition-colors disabled:opacity-50"
            >
              {committing ? (
                <InlineSmartSpinner size="xs" label="Importing..." />
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Feed {stats.included} Class{stats.included === 1 ? '' : 'es'} to {selectedDay}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Inline Add New Lecturer Modal */}
      {addLecRowId && (
        <div className="fixed inset-0 z-[65] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-[#112238] text-white flex items-center justify-between">
              <div className="text-sm font-bold flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-300" />
                Add New Lecturer to Database
              </div>
              <button
                type="button"
                onClick={() => setAddLecRowId(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={newLecName}
                  onChange={(e) => setNewLecName(e.target.value)}
                  placeholder="e.g., Ms. Semini"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Department</label>
                  <select
                    value={newLecDept}
                    onChange={(e) => setNewLecDept(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {ALL_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Faculty Type</label>
                  <select
                    value={newLecType}
                    onChange={(e) => {
                      const t = e.target.value as FacultyType;
                      setNewLecType(t);
                      if (t === 'Visiting') setNewLecDesig('Visiting Lecturer');
                      else if (newLecDesig === 'Visiting Lecturer')
                        setNewLecDesig('Internal Lecturer');
                    }}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Internal">Internal</option>
                    <option value="Visiting">Visiting</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Designation</label>
                  <select
                    value={newLecDesig}
                    onChange={(e) => setNewLecDesig(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {DESIGNATION_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Staff Code (optional)
                  </label>
                  <input
                    type="text"
                    value={newLecCode}
                    onChange={(e) => setNewLecCode(e.target.value)}
                    placeholder="Auto if empty"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddLecRowId(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={addingLec || !newLecName.trim()}
                onClick={() => void handleCreateLecturerForRow()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingLec ? 'Adding...' : 'Save & Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Animated Matrix Scanner / Data Feed Loader */}
      <TimetableImportLoader
        open={analyzing || committing}
        mode={committing ? 'commit' : 'analyze'}
        fileName={currentFileName}
        phaseText={commitProgress?.phase}
        percent={commitProgress?.percent}
      />
    </div>
  );
}
