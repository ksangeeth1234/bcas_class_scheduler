import { useMemo, useState } from 'react';
import {
  Search,
  Pencil,
  Trash2,
  CalendarClock,
  Plus,
  FileDown,
  FileSpreadsheet,
  ArrowRightLeft,
  AlertTriangle,
  X,
  RotateCcw,
} from 'lucide-react';
import { Classroom, Lecturer, ScheduleDoc, ScheduleStatus } from '../types';
import { getDepartmentTone } from '../data/bcasDirectory';
import {
  formatDateDisplay,
  formatTime12h,
  todayISO,
} from '../lib/schedulerEngine';
import { deleteSchedule, deleteSchedulesBatch } from '../lib/firestoreService';
import {
  REPORT_AGENT_NAME,
  exportReportAsExcel,
  exportReportAsPdf,
} from '../lib/reportEngine';
import { InlineSmartSpinner, ReportGenerationLoader } from './SmartLoader';

interface AllSchedulesViewProps {
  schedules: ScheduleDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
  canEdit: boolean;
  onEdit: (sch: ScheduleDoc) => void;
  onReschedule: (sch: ScheduleDoc) => void;
  onNewSchedule: () => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const STATUS_BADGE: Record<ScheduleStatus, string> = {
  Scheduled: 'bg-sky-50 text-sky-800 border-sky-200',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-800 border-rose-200',
  Rescheduled: 'bg-amber-50 text-amber-800 border-amber-200',
};

export function AllSchedulesView({
  schedules,
  lecturers,
  classrooms,
  canEdit,
  onEdit,
  onReschedule,
  onNewSchedule,
  onRefresh,
  onToast,
}: AllSchedulesViewProps) {
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ScheduleStatus>('All');
  const [relocatedOnly, setRelocatedOnly] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmSingle, setConfirmSingle] = useState<ScheduleDoc | null>(null);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [exportLoader, setExportLoader] = useState<{
    open: boolean;
    title: string;
    format: 'pdf' | 'xlsx';
  }>({ open: false, title: '', format: 'pdf' });

  const departments = useMemo(() => {
    const set = new Set<string>();
    schedules.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return ['All', ...Array.from(set).sort()];
  }, [schedules]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...schedules]
      .filter((s) => {
        if (dateFrom && s.scheduleDate < dateFrom) return false;
        if (dateTo && s.scheduleDate > dateTo) return false;
        if (departmentFilter !== 'All' && s.department !== departmentFilter) return false;
        if (statusFilter !== 'All' && s.status !== statusFilter) return false;
        if (relocatedOnly && !(s.roomChangeType && s.originalClassroomName)) return false;
        if (q) {
          const hay = [
            s.id,
            s.subjectLabel,
            s.batchName,
            s.lecturerName,
            s.coLecturerName,
            s.classroomName,
            s.originalClassroomName,
            s.department,
            s.notes,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.scheduleDate.localeCompare(a.scheduleDate) ||
          a.startTime.localeCompare(b.startTime)
      );
  }, [schedules, search, dateFrom, dateTo, departmentFilter, statusFilter, relocatedOnly]);

  const summary = useMemo(() => {
    let scheduled = 0;
    let completed = 0;
    let cancelledOrRescheduled = 0;
    for (const s of filtered) {
      if (s.status === 'Scheduled') scheduled++;
      else if (s.status === 'Completed') completed++;
      else cancelledOrRescheduled++;
    }
    return { total: filtered.length, scheduled, completed, cancelledOrRescheduled };
  }, [filtered]);

  const visibleIds = useMemo(() => filtered.map((s) => s.id), [filtered]);
  const selectedVisibleCount = useMemo(
    () => visibleIds.filter((id) => selectedIds.includes(id)).length,
    [visibleIds, selectedIds]
  );
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    departmentFilter !== 'All' ||
    statusFilter !== 'All' ||
    relocatedOnly;

  const resetFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setDepartmentFilter('All');
    setStatusFilter('All');
    setRelocatedOnly(false);
  };

  const handleDeleteSingle = async () => {
    if (!confirmSingle) return;
    setDeleting(true);
    try {
      await deleteSchedule(confirmSingle.id);
      setSelectedIds((prev) => prev.filter((id) => id !== confirmSingle.id));
      await onRefresh();
      onToast(`Deleted "${confirmSingle.subjectLabel || 'Schedule'}" permanently.`, 'success');
      setConfirmSingle(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete schedule.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteBulk = async () => {
    const idsToDelete = selectedIds.filter((id) => schedules.some((s) => s.id === id));
    if (idsToDelete.length === 0) {
      setConfirmBulk(false);
      return;
    }
    setDeleting(true);
    try {
      const removed = await deleteSchedulesBatch(idsToDelete);
      setSelectedIds([]);
      await onRefresh();
      onToast(`Deleted ${removed} scheduled class${removed === 1 ? '' : 'es'} permanently.`, 'success');
      setConfirmBulk(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete selected schedules.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const runTodayExport = (format: 'pdf' | 'xlsx') => {
    const today = todayISO();
    const title = `Today's Class Schedule (${formatDateDisplay(today)})`;
    setExportLoader({ open: true, title, format });
    window.setTimeout(() => {
      try {
        const ctx = {
          reportType: 'daily' as const,
          selectedDate: today,
          rangeStart: today,
          rangeEnd: today,
          schedules,
          history: [],
          lecturers,
          classrooms,
        };
        const fileName =
          format === 'pdf' ? exportReportAsPdf(ctx) : exportReportAsExcel(ctx);
        onToast(`${REPORT_AGENT_NAME} exported ${fileName}`, 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Report export failed.', 'error');
      } finally {
        setExportLoader((prev) => ({ ...prev, open: false }));
      }
    }, 1850);
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            All Scheduled Classes
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {canEdit
              ? 'View, filter, edit, reschedule, or permanently remove any class schedule across all dates.'
              : 'Browse every scheduled class across all campus dates (view-only access).'}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => runTodayExport('pdf')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-[#1e3a5f]" />
              <span>Today&apos;s PDF</span>
            </button>
            <button
              type="button"
              onClick={() => runTodayExport('xlsx')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Today&apos;s Excel</span>
            </button>
            <button
              type="button"
              onClick={onNewSchedule}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Schedule</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Matching Schedules</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{summary.total}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">of {schedules.length} total records</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Scheduled</div>
          <div className="text-2xl font-bold text-sky-700 mt-1 tabular-nums">{summary.scheduled}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Active / upcoming</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Completed</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{summary.completed}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Signed off finished</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Cancelled / Rescheduled</div>
          <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">
            {summary.cancelledOrRescheduled}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Requires attention / archived</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3">
          <div className="xl:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search module, batch, lecturer, hall, or ID..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>

          <div className="xl:col-span-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Date from"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>

          <div className="xl:col-span-2">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Date to"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
          </div>

          <div className="xl:col-span-2">
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="Filter by department"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d === 'All' ? 'All departments' : d}
                </option>
              ))}
            </select>
          </div>

          <div className="xl:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | ScheduleStatus)}
              aria-label="Filter by status"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              <option value="All">All statuses</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Rescheduled">Rescheduled</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={relocatedOnly}
                onChange={(e) => setRelocatedOnly(e.target.checked)}
                className="rounded border-slate-300 text-[#1e3a5f] focus:ring-sky-500"
              />
              <span>Hall-changed classes only</span>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear filters</span>
              </button>
            )}
          </div>

          {canEdit && selectedIds.length > 0 && (
            <div className="flex items-center gap-2.5 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
              <span className="text-xs font-semibold text-rose-800">
                {selectedIds.length} selected
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-xs text-rose-700 hover:text-rose-900 underline"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmBulk(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {canEdit && (
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Select all visible schedules"
                      className="rounded border-slate-300 text-[#1e3a5f] focus:ring-sky-500"
                    />
                  </th>
                )}
                <th className="py-3 px-3">Date &amp; Time</th>
                <th className="py-3 px-3">Module / Batch</th>
                <th className="py-3 px-3">Lecturer &amp; Dept</th>
                <th className="py-3 px-3">Hall &amp; Seats</th>
                <th className="py-3 px-3">Status</th>
                {canEdit && <th className="py-3 pl-3 pr-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 5} className="py-12 px-4 text-center text-slate-500">
                    {schedules.length === 0
                      ? 'No classes have been scheduled yet.'
                      : 'No schedules match your current filter criteria.'}
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const tone = getDepartmentTone(s.department);
                  const isSelected = selectedIds.includes(s.id);
                  const seatsLeft =
                    s.classType === 'Online' ? null : Math.max(0, s.hallCapacity - s.enrolledStudents);
                  const overCap =
                    s.classType !== 'Online' && s.hallCapacity > 0 && s.enrolledStudents > s.hallCapacity;

                  return (
                    <tr
                      key={s.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-sky-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      {canEdit && (
                        <td className="py-3 pl-4 pr-2 align-top">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(s.id)}
                            aria-label={`Select ${s.subjectLabel}`}
                            className="mt-0.5 rounded border-slate-300 text-[#1e3a5f] focus:ring-sky-500"
                          />
                        </td>
                      )}

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{s.scheduleDate}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {formatTime12h(s.startTime)} – {formatTime12h(s.endTime)} · {s.totalHours}h
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{s.dayName}</div>
                      </td>

                      <td className="py-3 px-3 align-top min-w-[200px]">
                        <div className="font-semibold text-slate-900">{s.subjectLabel || 'Untitled module'}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {s.batchName || s.classType} · {s.classType}
                        </div>
                        {s.notes && (
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{s.notes}</div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top min-w-[180px]">
                        <div className="font-medium text-slate-800">{s.lecturerName}</div>
                        {s.coLecturerName && (
                          <div className="text-[11px] text-slate-500">Co: {s.coLecturerName}</div>
                        )}
                        <div className="inline-flex items-center gap-1.5 mt-1 text-[11px] text-slate-600">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${tone.bar}`} />
                          <span>{s.department}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top min-w-[160px]">
                        <div className="font-medium text-slate-800">{s.classroomName || 'Online'}</div>
                        {s.roomChangeType && s.originalClassroomName && (
                          <div className="inline-flex items-center gap-1 text-[11px] text-amber-700 mt-0.5">
                            <ArrowRightLeft className="w-3 h-3 shrink-0" />
                            <span>
                              was {s.originalClassroomName} ({s.roomChangeType === 'temporary' ? 'today' : 'perm'})
                            </span>
                          </div>
                        )}
                        <div
                          className={`text-[11px] mt-0.5 tabular-nums ${
                            overCap ? 'text-rose-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {s.classType === 'Online'
                            ? 'Virtual session'
                            : overCap
                            ? `Over cap: ${s.enrolledStudents}/${s.hallCapacity}`
                            : `${s.enrolledStudents}/${s.hallCapacity} · ${seatsLeft} free`}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                            STATUS_BADGE[s.status]
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>

                      {canEdit && (
                        <td className="py-3 pl-3 pr-4 align-top whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(s)}
                              className="p-1.5 text-slate-500 hover:text-[#1e3a5f] hover:bg-slate-100 rounded-lg transition-colors"
                              title="Edit schedule"
                              aria-label="Edit schedule"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onReschedule(s)}
                              className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                              title="Reschedule"
                              aria-label="Reschedule class"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSingle(s)}
                              className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete permanently"
                              aria-label="Delete schedule permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Single Delete Confirmation Modal */}
      {confirmSingle && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Delete Schedule?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">This action cannot be undone.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !deleting && setConfirmSingle(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
              <div className="font-semibold text-slate-900">{confirmSingle.subjectLabel}</div>
              <div className="text-slate-600">
                {confirmSingle.scheduleDate} · {formatTime12h(confirmSingle.startTime)}–
                {formatTime12h(confirmSingle.endTime)}
              </div>
              <div className="text-slate-500">
                {confirmSingle.lecturerName} · {confirmSingle.classroomName || 'Online'}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmSingle(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteSingle()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? <InlineSmartSpinner size="xs" label="Deleting..." /> : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {confirmBulk && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Delete {selectedIds.length} Schedules?
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Selected records will be permanently removed from Firestore.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !deleting && setConfirmBulk(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmBulk(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteBulk()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? (
                  <InlineSmartSpinner size="xs" label="Deleting..." />
                ) : (
                  `Delete ${selectedIds.length} Permanently`
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <ReportGenerationLoader
        open={exportLoader.open}
        reportTitle={exportLoader.title}
        format={exportLoader.format}
        agentName={REPORT_AGENT_NAME}
      />
    </div>
  );
}
