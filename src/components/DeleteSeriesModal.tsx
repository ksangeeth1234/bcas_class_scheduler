import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Trash2,
  X,
} from 'lucide-react';
import { ScheduleDoc } from '../types';
import { formatDateDisplay, formatTime12h } from '../lib/schedulerEngine';
import { deleteSchedule, deleteSchedulesBatch } from '../lib/firestoreService';
import { InlineSmartSpinner } from './SmartLoader';

export type DeleteScope = 'single' | 'future' | 'all';

interface DeleteSeriesModalProps {
  target: ScheduleDoc | null;
  allSchedules: ScheduleDoc[];
  onClose: () => void;
  onDeleted: (removedIds: string[], summaryMessage: string) => Promise<void> | void;
  onError: (message: string) => void;
}

function formatDurationSpan(firstISO: string, lastISO: string, totalCount: number): string {
  const start = new Date(`${firstISO}T00:00:00`);
  const end = new Date(`${lastISO}T00:00:00`);
  const diffDays = Math.max(0, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
  if (diffDays === 0) return `${totalCount} session${totalCount === 1 ? '' : 's'}`;
  const weeks = Math.round(diffDays / 7);
  if (weeks >= 8) {
    const months = Math.round(diffDays / 30);
    return `${totalCount} sessions across ~${weeks} weeks (~${months} month${months === 1 ? '' : 's'})`;
  }
  if (weeks >= 1) {
    return `${totalCount} sessions across ${weeks} week${weeks === 1 ? '' : 's'} (${diffDays + 1} days)`;
  }
  return `${totalCount} sessions across ${diffDays + 1} days`;
}

export function DeleteSeriesModal({
  target,
  allSchedules,
  onClose,
  onDeleted,
  onError,
}: DeleteSeriesModalProps) {
  const [scope, setScope] = useState<DeleteScope>('single');
  const [showDates, setShowDates] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const seriesSessions = useMemo(() => {
    if (!target) return [];
    if (!target.seriesId) return [target];
    const matches = allSchedules
      .filter((s) => s.seriesId === target.seriesId)
      .sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate) || a.startTime.localeCompare(b.startTime));
    if (!matches.some((m) => m.id === target.id)) {
      matches.push(target);
      matches.sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate) || a.startTime.localeCompare(b.startTime));
    }
    return matches;
  }, [target, allSchedules]);

  const futureSessions = useMemo(() => {
    if (!target) return [];
    return seriesSessions.filter(
      (s) => s.id === target.id || s.scheduleDate >= target.scheduleDate
    );
  }, [target, seriesSessions]);

  useEffect(() => {
    setScope('single');
    setShowDates(false);
  }, [target?.id]);

  if (!target) return null;

  const isMulti = seriesSessions.length > 1;
  const hasFutureExtras = isMulti && futureSessions.length > 1 && futureSessions.length < seriesSessions.length;
  const firstDate = seriesSessions[0]?.scheduleDate ?? target.scheduleDate;
  const lastDate = seriesSessions[seriesSessions.length - 1]?.scheduleDate ?? target.scheduleDate;
  const pastCount = seriesSessions.filter((s) => s.scheduleDate < target.scheduleDate).length;
  const laterCount = seriesSessions.filter((s) => s.scheduleDate > target.scheduleDate).length;

  const idsToDelete =
    scope === 'all'
      ? seriesSessions.map((s) => s.id)
      : scope === 'future'
        ? futureSessions.map((s) => s.id)
        : [target.id];

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      if (idsToDelete.length === 1) {
        await deleteSchedule(idsToDelete[0]);
      } else {
        await deleteSchedulesBatch(idsToDelete);
      }

      const label = target.subjectLabel || target.batchName || 'Schedule';
      const summary =
        scope === 'all' && idsToDelete.length > 1
          ? `Deleted entire series for "${label}" (${idsToDelete.length} sessions, ${firstDate} → ${lastDate}).`
          : scope === 'future' && idsToDelete.length > 1
            ? `Deleted "${label}" on ${target.scheduleDate} and ${idsToDelete.length - 1} following session${idsToDelete.length - 1 === 1 ? '' : 's'}.`
            : `Deleted "${label}" on ${formatDateDisplay(target.scheduleDate)}.`;

      await onDeleted(idsToDelete, summary);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete schedule.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={() => !deleting && onClose()}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-series-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="delete-series-title" className="text-base font-bold text-slate-900">
                {isMulti ? 'Delete Recurring Schedule?' : 'Delete Schedule?'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isMulti
                  ? 'This lecture belongs to a multi-week series. Choose what to delete.'
                  : 'This action permanently removes the schedule from Firebase.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Close delete confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected schedule summary */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
          <div className="font-bold text-slate-900 text-sm">
            {target.subjectLabel || 'Untitled module'}
            {target.batchName ? (
              <span className="font-medium text-slate-500 ml-1.5">· {target.batchName}</span>
            ) : null}
          </div>
          <div className="text-slate-700 font-medium">
            Selected date: <strong className="text-slate-900">{formatDateDisplay(target.scheduleDate)}</strong>{' '}
            <span className="font-mono text-slate-600">
              ({formatTime12h(target.startTime)}–{formatTime12h(target.endTime)})
            </span>
          </div>
          <div className="text-slate-500">
            {target.lecturerName} · {target.classroomName || 'Online'} · {target.department}
          </div>
        </div>

        {/* Multi-week Series Duration & Dates Info */}
        {isMulti && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
            <div className="flex items-start gap-2.5">
              <CalendarRange className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 text-xs space-y-1">
                <div className="font-bold text-amber-950">
                  {formatDurationSpan(firstDate, lastDate, seriesSessions.length)}
                </div>
                <div className="text-amber-900 font-mono text-[11px]">
                  {formatDateDisplay(firstDate)} → {formatDateDisplay(lastDate)}
                </div>
                <div className="text-[11px] text-amber-800">
                  {pastCount > 0 ? `${pastCount} earlier` : 'First session'}
                  {' · '}
                  1 selected
                  {' · '}
                  {laterCount > 0 ? `${laterCount} later` : 'Last session'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowDates((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 hover:underline pt-0.5"
            >
              {showDates ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{showDates ? 'Hide scheduled dates' : `View all ${seriesSessions.length} dates`}</span>
            </button>

            {showDates && (
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pt-1">
                {seriesSessions.map((s) => {
                  const isSelected = s.id === target.id;
                  const isTargeted =
                    scope === 'all' ||
                    (scope === 'future' && s.scheduleDate >= target.scheduleDate) ||
                    isSelected;
                  return (
                    <span
                      key={s.id}
                      className={`px-2 py-0.5 rounded font-mono text-[10.5px] border ${
                        isSelected
                          ? 'bg-rose-600 text-white border-rose-600 font-bold'
                          : isTargeted
                            ? 'bg-rose-100 text-rose-900 border-rose-300 font-semibold'
                            : 'bg-white text-slate-600 border-amber-200'
                      }`}
                    >
                      {s.scheduleDate}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Delete Scope Picker */}
        {isMulti && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">Choose delete option:</div>

            <label
              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                scope === 'single'
                  ? 'border-[#1e3a5f] bg-sky-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="delete-scope"
                checked={scope === 'single'}
                onChange={() => setScope('single')}
                className="mt-0.5 accent-[#1e3a5f]"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900">
                  Selected date only ({formatDateDisplay(target.scheduleDate)})
                </div>
                <div className="text-slate-500 mt-0.5">
                  Removes only <strong>1 session</strong>; the other {seriesSessions.length - 1} date{seriesSessions.length - 1 === 1 ? '' : 's'} remain untouched.
                </div>
              </div>
            </label>

            {hasFutureExtras && (
              <label
                className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                  scope === 'future'
                    ? 'border-amber-500 bg-amber-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="delete-scope"
                  checked={scope === 'future'}
                  onChange={() => setScope('future')}
                  className="mt-0.5 accent-amber-600"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">
                    This date &amp; all future dates ({futureSessions.length} sessions)
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Keeps {pastCount} earlier session{pastCount === 1 ? '' : 's'} before {target.scheduleDate} and deletes {target.scheduleDate} → {lastDate}.
                  </div>
                </div>
              </label>
            )}

            <label
              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                scope === 'all'
                  ? 'border-rose-600 bg-rose-50/80'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="delete-scope"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
                className="mt-0.5 accent-rose-600"
              />
              <div className="text-xs">
                <div className="font-bold text-rose-900">
                  Entire series — delete all {seriesSessions.length} dates
                </div>
                <div className="text-rose-700/90 mt-0.5">
                  Permanently removes every session from <strong>{firstDate}</strong> to <strong>{lastDate}</strong>.
                </div>
              </div>
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-60"
          >
            {deleting ? (
              <InlineSmartSpinner size="xs" label="Deleting..." />
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {scope === 'all' && isMulti
                    ? `Delete All ${seriesSessions.length} Sessions`
                    : scope === 'future' && hasFutureExtras
                      ? `Delete ${futureSessions.length} Sessions`
                      : 'Delete 1 Session'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
