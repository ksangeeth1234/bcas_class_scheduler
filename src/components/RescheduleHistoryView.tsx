import { useMemo, useState } from 'react';
import {
  Search,
  History,
  ArrowRight,
  CheckSquare,
  Square,
  CalendarClock,
  Pencil,
  CheckCircle2,
  Clock,
  ArrowRightLeft,
} from 'lucide-react';
import { ScheduleDoc, ScheduleHistoryDoc } from '../types';
import { getDepartmentTone } from '../data/bcasDirectory';
import { formatDateDisplay, formatTime12h } from '../lib/schedulerEngine';
import { updateScheduleStatus } from '../lib/firestoreService';
import { InlineSmartSpinner } from './SmartLoader';

interface RescheduleHistoryViewProps {
  schedules: ScheduleDoc[];
  history: ScheduleHistoryDoc[];
  onEdit: (sch: ScheduleDoc) => void;
  onReschedule: (sch: ScheduleDoc) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type TypeFilter = 'all' | 'datetime' | 'hall';
type ConductedFilter = 'all' | 'conducted' | 'pending' | 'cancelled';

export function RescheduleHistoryView({
  schedules,
  history,
  onEdit,
  onReschedule,
  onRefresh,
  onToast,
}: RescheduleHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [conductedFilter, setConductedFilter] = useState<ConductedFilter>('all');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const scheduleMap = useMemo(() => {
    const map = new Map<string, ScheduleDoc>();
    for (const s of schedules) map.set(s.id, s);
    return map;
  }, [schedules]);

  const enriched = useMemo(() => {
    return history.map((h) => {
      const sch = scheduleMap.get(h.scheduleId) ?? null;
      const isHallOnly =
        h.originalDate === h.newDate &&
        h.originalTimeRange === h.newTimeRange &&
        /^Hall changed/i.test(h.reason || '');
      const isConducted = sch?.status === 'Completed';
      const isCancelled = sch?.status === 'Cancelled';
      return { h, sch, isHallOnly, isConducted, isCancelled };
    });
  }, [history, scheduleMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ h, sch, isHallOnly, isConducted, isCancelled }) => {
      if (typeFilter === 'datetime' && isHallOnly) return false;
      if (typeFilter === 'hall' && !isHallOnly) return false;
      if (conductedFilter === 'conducted' && !isConducted) return false;
      if (conductedFilter === 'pending' && (isConducted || isCancelled || !sch)) return false;
      if (conductedFilter === 'cancelled' && !isCancelled) return false;
      if (q) {
        const hay = [
          h.scheduleId,
          h.originalDate,
          h.newDate,
          h.reason,
          sch?.subjectLabel,
          sch?.batchName,
          sch?.lecturerName,
          sch?.department,
          sch?.classroomName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, search, typeFilter, conductedFilter]);

  const stats = useMemo(() => {
    let conducted = 0;
    let pending = 0;
    let hallChanges = 0;
    for (const item of enriched) {
      if (item.isHallOnly) hallChanges++;
      if (item.isConducted) conducted++;
      else if (item.sch && !item.isCancelled) pending++;
    }
    return { total: enriched.length, conducted, pending, hallChanges };
  }, [enriched]);

  const handleToggleConducted = async (sch: ScheduleDoc) => {
    const nextStatus = sch.status === 'Completed' ? 'Scheduled' : 'Completed';
    setTogglingId(sch.id);
    try {
      await updateScheduleStatus(sch.id, nextStatus);
      await onRefresh();
      onToast(
        nextStatus === 'Completed'
          ? `Marked "${sch.subjectLabel}" as conducted.`
          : `Reverted "${sch.subjectLabel}" back to pending.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update conducted status.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Reschedule History
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track every rescheduled class and hall relocation, and tick whether each rescheduled session was actually conducted.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Logged Changes</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Admin audit records</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Conducted (Ticked)</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {stats.conducted}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Verified completed</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Pending Confirmation</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{stats.pending}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Not yet marked conducted</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Hall Relocations</div>
          <div className="text-2xl font-bold text-indigo-700 mt-1 tabular-nums">
            {stats.hallChanges}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Same slot room moves</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search module, lecturer, hall, date, or reason..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            aria-label="Filter by change type"
          >
            <option value="all">All Change Types</option>
            <option value="datetime">Date / Time Reschedules</option>
            <option value="hall">Hall Relocations Only</option>
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={conductedFilter}
            onChange={(e) => setConductedFilter(e.target.value as ConductedFilter)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            aria-label="Filter by conducted status"
          >
            <option value="all">All Statuses</option>
            <option value="conducted">Conducted (Ticked)</option>
            <option value="pending">Pending / Not Yet Conducted</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-3 px-4 w-32">Conducted?</th>
                <th className="py-3 px-3">Module &amp; Lecturer</th>
                <th className="py-3 px-3">Original Slot</th>
                <th className="py-3 px-3 w-8" />
                <th className="py-3 px-3">Rescheduled To</th>
                <th className="py-3 px-3">Reason / Details</th>
                <th className="py-3 pl-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center text-slate-500">
                    <History className="w-6 h-6 text-slate-300 mx-auto mb-2" />
                    No reschedule history records match your current filters.
                  </td>
                </tr>
              ) : (
                filtered.map(({ h, sch, isHallOnly, isConducted, isCancelled }) => {
                  const tone = sch ? getDepartmentTone(sch.department) : null;
                  const busy = sch ? togglingId === sch.id : false;

                  return (
                    <tr key={h.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Conducted Tick Column */}
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        {sch ? (
                          isCancelled ? (
                            <span className="inline-flex items-center gap-1.5 text-rose-700 font-semibold text-[11px]">
                              Cancelled
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleConducted(sch)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                                isConducted
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-amber-50 hover:border-amber-300'
                              }`}
                              title={
                                isConducted
                                  ? 'Click to unmark conducted'
                                  : 'Tick to confirm this rescheduled class was conducted'
                              }
                            >
                              {busy ? (
                                <InlineSmartSpinner size="xs" />
                              ) : isConducted ? (
                                <CheckSquare className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Square className="w-3.5 h-3.5 text-slate-400" />
                              )}
                              <span>{isConducted ? 'Conducted' : 'Mark Done'}</span>
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Deleted</span>
                        )}
                      </td>

                      {/* Module / Lecturer */}
                      <td className="py-3 px-3 align-top min-w-[190px]">
                        {sch ? (
                          <>
                            <div className="font-semibold text-slate-900">
                              {sch.subjectLabel || 'Untitled'}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              {sch.lecturerName}
                              {sch.batchName ? ` · ${sch.batchName}` : ''}
                            </div>
                            {tone && (
                              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                                <span className={`w-2 h-2 rounded-full ${tone.bar}`} />
                                <span>{sch.department}</span>
                                <span>· {sch.classroomName || 'Online'}</span>
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="text-slate-500 font-mono text-[11px]">
                            ID: {h.scheduleId}
                            <div className="font-sans text-slate-400">Schedule removed</div>
                          </div>
                        )}
                      </td>

                      {/* Original Date & Time */}
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="font-medium text-slate-600 line-through">
                          {formatDateDisplay(h.originalDate)}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          {h.originalTimeRange}
                        </div>
                      </td>

                      <td className="py-3 px-1 align-top pt-4 text-slate-400">
                        {isHallOnly ? (
                          <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-500" />
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5 text-sky-600" />
                        )}
                      </td>

                      {/* Rescheduled To */}
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatDateDisplay(h.newDate)}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {sch
                            ? `${formatTime12h(sch.startTime)}–${formatTime12h(sch.endTime)}`
                            : h.newTimeRange}
                        </div>
                        {sch && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-medium">
                            {isConducted ? (
                              <span className="text-emerald-700 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Verified Conducted
                              </span>
                            ) : (
                              <span className="text-amber-700 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Pending Delivery
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Reason */}
                      <td className="py-3 px-3 align-top max-w-[260px] text-slate-600">
                        <div className="leading-relaxed">{h.reason || '—'}</div>
                      </td>

                      {/* Actions */}
                      <td className="py-3 pl-3 pr-4 align-top text-right whitespace-nowrap">
                        {sch && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(sch)}
                              className="p-1.5 text-slate-500 hover:text-[#1e3a5f] hover:bg-slate-100 rounded-lg transition-colors"
                              title="Edit schedule"
                              aria-label="Edit schedule"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onReschedule(sch)}
                              className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                              title="Reschedule again"
                              aria-label="Reschedule again"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
