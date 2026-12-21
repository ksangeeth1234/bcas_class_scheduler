import { useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  CalendarDays,
  ShieldCheck,
  Users,
  Building2,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  Classroom,
  Lecturer,
  ScheduleDoc,
  ScheduleHistoryDoc,
} from '../types';
import { getDepartmentTone } from '../data/bcasDirectory';
import {
  addDays,
  currentTimeHHMM,
  formatDateDisplay,
  formatTime12h,
  getLiveClassState,
  todayISO,
} from '../lib/schedulerEngine';
import {
  ExportFormat,
  REPORT_AGENT_NAME,
  ReportContext,
  ReportType,
  computeReportStats,
  exportReportAsExcel,
  exportReportAsPdf,
} from '../lib/reportEngine';
import { ReportGenerationLoader } from './SmartLoader';

interface ReportsViewProps {
  schedules: ScheduleDoc[];
  history: ScheduleHistoryDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const REPORT_CARDS: Array<{
  id: ReportType;
  title: string;
  description: string;
  icon: typeof CalendarDays;
  accent: string;
}> = [
  {
    id: 'daily',
    title: 'Daily Class Schedule',
    description: 'Printable timetable of every class, lecturer, hall, and free seat for a chosen date.',
    icon: CalendarDays,
    accent: 'text-sky-700 bg-sky-50 border-sky-200',
  },
  {
    id: 'audit',
    title: 'Classes Audit Report',
    description: 'Compliance review flagging overdue unmarked classes, cancellations, hall changes, and over-capacity rooms plus history trail.',
    icon: ShieldCheck,
    accent: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  },
  {
    id: 'department',
    title: 'Department & Lecturer Utilization',
    description: 'Teaching hours, completion rates, and workload balance grouped by department and staff member.',
    icon: Users,
    accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  {
    id: 'halls',
    title: 'Hall Capacity & Seat Usage',
    description: 'Occupancy rates, total booked hours, unused halls, and over-capacity warnings across physical rooms.',
    icon: Building2,
    accent: 'text-amber-700 bg-amber-50 border-amber-200',
  },
];

export function ReportsView({
  schedules,
  history,
  lecturers,
  classrooms,
  onToast,
}: ReportsViewProps) {
  const today = todayISO();
  const [reportType, setReportType] = useState<ReportType>('daily');
  const [selectedDate, setSelectedDate] = useState(today);
  const [rangeStart, setRangeStart] = useState(addDays(today, -30));
  const [rangeEnd, setRangeEnd] = useState(addDays(today, 30));

  const [loader, setLoader] = useState<{
    open: boolean;
    title: string;
    format: ExportFormat;
  }>({ open: false, title: '', format: 'pdf' });

  const ctx: ReportContext = useMemo(
    () => ({
      reportType,
      selectedDate,
      rangeStart,
      rangeEnd,
      schedules,
      history,
      lecturers,
      classrooms,
    }),
    [reportType, selectedDate, rangeStart, rangeEnd, schedules, history, lecturers, classrooms]
  );

  const stats = useMemo(() => computeReportStats(ctx), [ctx]);

  const scopedSchedules = useMemo(() => {
    if (reportType === 'daily') {
      return schedules
        .filter((s) => s.scheduleDate === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return schedules
      .filter((s) => {
        if (rangeStart && s.scheduleDate < rangeStart) return false;
        if (rangeEnd && s.scheduleDate > rangeEnd) return false;
        return true;
      })
      .sort(
        (a, b) =>
          b.scheduleDate.localeCompare(a.scheduleDate) || a.startTime.localeCompare(b.startTime)
      );
  }, [schedules, reportType, selectedDate, rangeStart, rangeEnd]);

  const scopedHistory = useMemo(
    () =>
      history.filter((h) => {
        if (rangeStart && h.originalDate < rangeStart && h.newDate < rangeStart) return false;
        if (rangeEnd && h.originalDate > rangeEnd && h.newDate > rangeEnd) return false;
        return true;
      }),
    [history, rangeStart, rangeEnd]
  );

  const deptPreview = useMemo(() => {
    const map = new Map<string, { dept: string; sessions: number; completed: number; cancelled: number; hours: number }>();
    for (const s of scopedSchedules) {
      const cur = map.get(s.department) ?? {
        dept: s.department,
        sessions: 0,
        completed: 0,
        cancelled: 0,
        hours: 0,
      };
      cur.sessions++;
      if (s.status === 'Completed') cur.completed++;
      if (s.status === 'Cancelled') cur.cancelled++;
      if (s.status !== 'Cancelled' && s.status !== 'Rescheduled') cur.hours += s.totalHours;
      map.set(s.department, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.hours - a.hours);
  }, [scopedSchedules]);

  const hallPreview = useMemo(() => {
    return classrooms
      .filter((c) => !c.isVirtual)
      .map((room) => {
        const bookings = scopedSchedules.filter(
          (s) => s.classroomId === room.facilityId && s.status !== 'Cancelled' && s.status !== 'Rescheduled'
        );
        const totalHours = bookings.reduce((sum, s) => sum + s.totalHours, 0);
        const avgStudents =
          bookings.length > 0
            ? Math.round(bookings.reduce((sum, s) => sum + s.enrolledStudents, 0) / bookings.length)
            : 0;
        const avgFill =
          bookings.length > 0 && room.capacity > 0
            ? Math.round((avgStudents / room.capacity) * 100)
            : 0;
        return { room, bookings: bookings.length, totalHours: Math.round(totalHours * 10) / 10, avgFill };
      })
      .sort((a, b) => b.bookings - a.bookings)
      .slice(0, 12);
  }, [classrooms, scopedSchedules]);

  const triggerExport = (targetCtx: ReportContext, format: ExportFormat, title: string) => {
    setLoader({ open: true, title, format });
    window.setTimeout(() => {
      try {
        const fileName =
          format === 'pdf' ? exportReportAsPdf(targetCtx) : exportReportAsExcel(targetCtx);
        onToast(`${REPORT_AGENT_NAME} generated ${fileName}`, 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Unable to export report.', 'error');
      } finally {
        setLoader((prev) => ({ ...prev, open: false }));
      }
    }, 1900);
  };

  const quickExportToday = (format: ExportFormat) => {
    const todayCtx: ReportContext = {
      reportType: 'daily',
      selectedDate: today,
      rangeStart: today,
      rangeEnd: today,
      schedules,
      history,
      lecturers,
      classrooms,
    };
    triggerExport(todayCtx, format, `Today's Schedules (${formatDateDisplay(today)})`);
  };

  const activeCard = REPORT_CARDS.find((c) => c.id === reportType) ?? REPORT_CARDS[0];
  const nowTime = currentTimeHHMM();

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#112238] text-white rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300">
            Powered by {REPORT_AGENT_NAME} Report Engine
          </div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Reports &amp; Classes Audit
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Export today&apos;s schedules instantly or generate full compliance audit, department workload, and lecture hall utilization reports in PDF and Excel format.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => quickExportToday('pdf')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#112238] bg-white rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Today&apos;s PDF</span>
          </button>
          <button
            type="button"
            onClick={() => quickExportToday('xlsx')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Today&apos;s Excel</span>
          </button>
        </div>
      </div>

      {/* Report Type Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {REPORT_CARDS.map((card) => {
          const Icon = card.icon;
          const active = card.id === reportType;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setReportType(card.id)}
              className={`text-left p-4 rounded-xl border transition-all bg-white ${
                active
                  ? 'border-[#1e3a5f] ring-2 ring-[#1e3a5f]/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className={`w-9 h-9 rounded-lg border flex items-center justify-center mb-3 ${card.accent}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="text-sm font-bold text-slate-900">{card.title}</div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{card.description}</p>
            </button>
          );
        })}
      </div>

      {/* Scope Controls + Export Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          {reportType === 'daily' ? (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                Schedule Date
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
                {selectedDate !== today && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(today)}
                    className="text-xs font-medium text-sky-700 hover:text-sky-900 px-2 py-2"
                  >
                    Today
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                  From Date
                </label>
                <input
                  type="date"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                  To Date
                </label>
                <input
                  type="date"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => triggerExport(ctx, 'pdf', activeCard.title)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Generate PDF</span>
          </button>
          <button
            type="button"
            onClick={() => triggerExport(ctx, 'xlsx', activeCard.title)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Generate Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* KPI Preview Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Total Classes</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{stats.totalSessions}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Completed</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {stats.completed}
            <span className="text-xs font-medium text-slate-400 ml-1.5">{stats.completionRate}%</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Cancelled</div>
          <div className="text-xl font-bold text-rose-700 mt-1 tabular-nums">{stats.cancelled}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Overdue / Unmarked</div>
          <div className="text-xl font-bold text-amber-700 mt-1 tabular-nums">{stats.overdue}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Hall Relocations</div>
          <div className="text-xl font-bold text-indigo-700 mt-1 tabular-nums">{stats.relocated}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Over-Capacity</div>
          <div className="text-xl font-bold text-rose-700 mt-1 tabular-nums">{stats.overCapacityCount}</div>
        </div>
      </div>

      {/* Live Preview Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">{activeCard.title} — Live Preview</h2>
            <p className="text-xs text-slate-500">
              {reportType === 'daily'
                ? formatDateDisplay(selectedDate)
                : `${formatDateDisplay(rangeStart)} to ${formatDateDisplay(rangeEnd)}`}
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            {stats.totalHours}h total teaching time
          </span>
        </div>

        <div className="overflow-x-auto">
          {(reportType === 'daily' || reportType === 'audit') && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4">Date / Time</th>
                  <th className="py-2.5 px-3">Module &amp; Lecturer</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Hall</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4">Audit Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                      No class records found for this selection.
                    </td>
                  </tr>
                ) : (
                  scopedSchedules.slice(0, 15).map((s) => {
                    const tone = getDepartmentTone(s.department);
                    const live = getLiveClassState(s, today, nowTime);
                    const overCap =
                      s.classType !== 'Online' && s.hallCapacity > 0 && s.enrolledStudents > s.hallCapacity;
                    const relocated = Boolean(s.roomChangeType && s.originalClassroomName);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{s.scheduleDate}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {formatTime12h(s.startTime)}–{formatTime12h(s.endTime)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{s.subjectLabel}</div>
                          <div className="text-[11px] text-slate-500">{s.lecturerName}</div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <span className={`w-2 h-2 rounded-full ${tone.bar}`} />
                            {s.department}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-800">{s.classroomName || 'Online'}</div>
                          {relocated && (
                            <div className="text-[11px] text-amber-700 inline-flex items-center gap-1">
                              <ArrowRightLeft className="w-3 h-3" />
                              was {s.originalClassroomName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 font-medium">
                          {s.status}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {live === 'overdue' ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" /> Unmarked / Overdue
                            </span>
                          ) : overCap ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" /> Over capacity
                            </span>
                          ) : relocated ? (
                            <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                              <ArrowRightLeft className="w-3.5 h-3.5" /> Relocated
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Compliant
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {reportType === 'department' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-3 text-right">Classes</th>
                  <th className="py-2.5 px-3 text-right">Completed</th>
                  <th className="py-2.5 px-3 text-right">Cancelled</th>
                  <th className="py-2.5 px-4 text-right">Active Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deptPreview.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-4 text-center text-slate-500">
                      No department activity found in this date range.
                    </td>
                  </tr>
                ) : (
                  deptPreview.map((d) => {
                    const tone = getDepartmentTone(d.dept);
                    return (
                      <tr key={d.dept} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          <span className="inline-flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${tone.bar}`} />
                            {d.dept}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{d.sessions}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 font-medium">{d.completed}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-rose-700">{d.cancelled}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-900">
                          {Math.round(d.hours * 10) / 10}h
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {reportType === 'halls' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4">Hall / Lab</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Seats</th>
                  <th className="py-2.5 px-3 text-right">Bookings</th>
                  <th className="py-2.5 px-3 text-right">Hours</th>
                  <th className="py-2.5 px-4 text-right">Avg Fill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hallPreview.map(({ room, bookings, totalHours, avgFill }) => (
                  <tr key={room.facilityId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{room.name}</td>
                    <td className="py-2.5 px-3 text-slate-500">{room.category}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{room.capacity}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{bookings}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{totalHours}h</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-800">
                      {avgFill}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {(reportType === 'daily' || reportType === 'audit') && scopedSchedules.length > 15 && (
          <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
            Showing first 15 of {scopedSchedules.length} records. Export PDF or Excel to include every row.
          </div>
        )}
      </div>

      {/* Audit History Trail Preview */}
      {reportType === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Reschedule &amp; Hall Relocation Audit Trail</h3>
            <span className="text-xs text-slate-500">{scopedHistory.length} logged events</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 px-4">Original Slot</th>
                  <th className="py-2.5 px-3">New Slot</th>
                  <th className="py-2.5 px-4">Reason / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedHistory.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 px-4 text-center text-slate-500">
                      No reschedule or relocation audit events recorded in this date range.
                    </td>
                  </tr>
                ) : (
                  scopedHistory.slice(0, 10).map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 px-4 whitespace-nowrap text-slate-600">
                        {h.originalDate} · {h.originalTimeRange}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-900 font-medium">
                        {h.newDate} · {h.newTimeRange}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{h.reason || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ReportGenerationLoader
        open={loader.open}
        reportTitle={loader.title}
        format={loader.format}
        agentName={REPORT_AGENT_NAME}
      />
    </div>
  );
}
