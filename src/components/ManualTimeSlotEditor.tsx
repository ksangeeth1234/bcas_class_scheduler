import { Clock, Plus, Trash2 } from 'lucide-react';
import {
  formatDurationCompact,
  makeCustomSlotId,
  timeToMinutes,
} from '../lib/schedulerEngine';

export interface ManualSlotDraft {
  uid: string;
  startTime: string;
  endTime: string;
}

export function createManualSlotDraft(startTime = '09:00', endTime = '10:00'): ManualSlotDraft {
  return {
    uid: `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    startTime,
    endTime,
  };
}

export function addMinutesToHHMM(hhmm: string, deltaMins: number): string {
  const total = Math.min(23 * 60 + 59, Math.max(0, timeToMinutes(hhmm) + deltaMins));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeManualDraftDurationHrs(draft: ManualSlotDraft): number {
  if (!draft.startTime || !draft.endTime) return 0;
  const diff = timeToMinutes(draft.endTime) - timeToMinutes(draft.startTime);
  if (diff <= 0) return 0;
  return Math.round((diff / 60) * 100) / 100;
}

export function draftsToCustomSlotIds(drafts: ManualSlotDraft[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const d of drafts) {
    if (computeManualDraftDurationHrs(d) <= 0) continue;
    const id = makeCustomSlotId(d.startTime, d.endTime);
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

interface ManualTimeSlotEditorProps {
  open: boolean;
  onToggleOpen: () => void;
  drafts: ManualSlotDraft[];
  onChange: (next: ManualSlotDraft[]) => void;
  presetHours: number;
  maxSlotsAllowed?: number;
  accent?: 'navy' | 'amber';
}

export function ManualTimeSlotEditor({
  open,
  onToggleOpen,
  drafts,
  onChange,
  presetHours,
  maxSlotsAllowed = 12,
  accent = 'navy',
}: ManualTimeSlotEditorProps) {
  const isAmber = accent === 'amber';

  const validDrafts = drafts.filter((d) => computeManualDraftDurationHrs(d) > 0);
  const manualHours =
    Math.round(
      validDrafts.reduce((sum, d) => sum + computeManualDraftDurationHrs(d), 0) * 100
    ) / 100;
  const combinedHours = Math.round((presetHours + manualHours) * 100) / 100;
  const hasInvalidRow = drafts.some(
    (d) => d.startTime && d.endTime && timeToMinutes(d.endTime) <= timeToMinutes(d.startTime)
  );
  const canAddMore = drafts.length < maxSlotsAllowed;

  const handleOpenToggle = () => {
    if (!open && drafts.length === 0) {
      onChange([createManualSlotDraft('09:00', '10:00')]);
    }
    onToggleOpen();
  };

  const handleAddRow = () => {
    if (!canAddMore) return;
    const last = drafts[drafts.length - 1];
    const nextStart =
      last && last.endTime && timeToMinutes(last.endTime) < 23 * 60
        ? last.endTime
        : '09:00';
    const nextEnd = addMinutesToHHMM(nextStart, 60);
    onChange([...drafts, createManualSlotDraft(nextStart, nextEnd)]);
  };

  const handleUpdateRow = (uid: string, field: 'startTime' | 'endTime', value: string) => {
    onChange(
      drafts.map((d) => (d.uid === uid ? { ...d, [field]: value } : d))
    );
  };

  const handleRemoveRow = (uid: string) => {
    const next = drafts.filter((d) => d.uid !== uid);
    onChange(next);
    if (next.length === 0) {
      onToggleOpen();
    }
  };

  const handleClearAll = () => {
    onChange([]);
    onToggleOpen();
  };

  return (
    <div className="pt-2 space-y-2.5">
      {/* Text link underneath preset time slots */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleOpenToggle}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-2 transition-colors ${
            isAmber
              ? 'text-amber-900 hover:text-amber-950'
              : 'text-[#1e3a5f] hover:text-sky-700'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>
            {open
              ? 'Hide manual time slots'
              : validDrafts.length > 0
                ? `Edit manual time slots (${validDrafts.length} added · ${manualHours.toFixed(2)}h)`
                : 'Or apply time slots manually'}
          </span>
        </button>

        {!open && validDrafts.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="text-[11px] font-medium text-slate-500 hover:text-red-700"
          >
            Clear manual slots
          </button>
        )}
      </div>

      {/* Inline manual time slot editor */}
      {open && (
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            isAmber
              ? 'bg-amber-100/50 border-amber-300'
              : 'bg-sky-50/50 border-sky-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div
                className={`text-xs font-bold ${
                  isAmber ? 'text-amber-950' : 'text-slate-900'
                }`}
              >
                Manual Time Slots
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Pick a custom start &amp; end time. Hours calculate automatically and combine with any preset slots checked above.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearAll}
              className="text-[11px] font-medium text-slate-500 hover:text-red-700 shrink-0"
            >
              Remove all
            </button>
          </div>

          {/* Slot rows */}
          <div className="space-y-2">
            {drafts.map((row, idx) => {
              const dur = computeManualDraftDurationHrs(row);
              const invalid =
                Boolean(row.startTime) &&
                Boolean(row.endTime) &&
                timeToMinutes(row.endTime) <= timeToMinutes(row.startTime);

              return (
                <div
                  key={row.uid}
                  className={`flex flex-wrap sm:flex-nowrap items-end gap-2.5 p-2.5 rounded-lg bg-white border ${
                    invalid ? 'border-red-300' : isAmber ? 'border-amber-200' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-center w-6 h-8 text-[11px] font-mono font-bold text-slate-400 shrink-0">
                    #{idx + 1}
                  </div>
                  <div className="flex-1 min-w-[125px]">
                    <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      value={row.startTime}
                      onChange={(e) => handleUpdateRow(row.uid, 'startTime', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                    />
                  </div>
                  <div className="flex-1 min-w-[125px]">
                    <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                      End Time
                    </label>
                    <input
                      type="time"
                      value={row.endTime}
                      onChange={(e) => handleUpdateRow(row.uid, 'endTime', e.target.value)}
                      className={`w-full px-2.5 py-1.5 text-xs font-mono border rounded-md bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/30 ${
                        invalid ? 'border-red-300 focus:border-red-500' : 'border-slate-200 focus:border-sky-500'
                      }`}
                    />
                  </div>
                  <div className="w-24 shrink-0 text-right pb-1.5">
                    {invalid ? (
                      <span className="text-[11px] font-semibold text-red-600">
                        Invalid
                      </span>
                    ) : (
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          isAmber ? 'text-amber-900' : 'text-[#1e3a5f]'
                        }`}
                      >
                        {dur > 0 ? formatDurationCompact(dur) : '—'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 pb-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleAddRow}
                      disabled={!canAddMore}
                      className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors disabled:opacity-40 ${
                        isAmber
                          ? 'border-amber-300 text-amber-900 hover:bg-amber-100'
                          : 'border-sky-200 text-[#1e3a5f] hover:bg-sky-100'
                      }`}
                      title="Add another manual slot"
                      aria-label="Add another manual slot"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.uid)}
                      className="w-7 h-7 rounded-md border border-slate-200 text-slate-400 hover:text-red-700 hover:border-red-200 hover:bg-red-50 flex items-center justify-center transition-colors"
                      title="Remove this slot"
                      aria-label="Remove this slot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {hasInvalidRow && (
            <p className="text-[11px] font-medium text-red-700">
              End time must be later than start time for each manual slot.
            </p>
          )}

          {/* Add row button + live hours calculation summary */}
          <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleAddRow}
              disabled={!canAddMore}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-40 ${
                isAmber
                  ? 'bg-white border-amber-300 text-amber-900 hover:bg-amber-50'
                  : 'bg-white border-sky-200 text-[#1e3a5f] hover:bg-sky-50'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add another slot</span>
            </button>

            <div className="text-right text-xs font-mono tabular-nums space-y-0.5">
              <div className="text-[11px] text-slate-600 font-sans">
                {presetHours > 0 ? (
                  <>
                    Preset: <strong>{presetHours.toFixed(2)}h</strong> + Manual:{' '}
                    <strong>{manualHours.toFixed(2)}h</strong> ={' '}
                  </>
                ) : (
                  <>Manual total: </>
                )}
                <span
                  className={`font-mono font-bold ${
                    isAmber ? 'text-amber-950' : 'text-[#1e3a5f]'
                  }`}
                >
                  {combinedHours.toFixed(2)} hrs ({formatDurationCompact(combinedHours)})
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
