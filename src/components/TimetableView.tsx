import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  History,
  Repeat,
  Search,
  Trash2,
  X,
  CheckCircle2,
  Ban,
  Building2,
  Plus,
} from 'lucide-react';
import {
  ALL_DEPARTMENTS,
  WEEKDAY_TIME_SLOTS,
  getDayScheduleType,
  getDepartmentTone,
  getSlotsForDate,
} from '../data/bcasDirectory';
import { Classroom, ScheduleDoc, ScheduleHistoryDoc, ScheduleStatus } from '../types';
import {
  addDays,
  currentTimeHHMM,
  formatDateDisplay,
  formatShortDate,
  formatTime12h,
  getHallAvailabilityForWindow,
  getWeekDates,
  getWeekStartMonday,
  isActiveSchedule,
  timesOverlap,
  todayISO,
} from '../lib/schedulerEngine';
import { deleteSchedule, updateScheduleStatus } from '../lib/firestoreService';

interface TimetableViewProps {
  schedules: ScheduleDoc[];
  history: ScheduleHistoryDoc[];
  classrooms: Classroom[];
  canEdit: boolean;
  onEdit: (schedule: ScheduleDoc) => void;
  onReschedule: (schedule: ScheduleDoc) => void;
  onNewAtSlot: (date: string, slotId: string, classroomId?: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type: 'success' | 'error') => void;
}

export function TimetableView({
  schedules,
  history,
  classrooms,
  canEdit,
  onEdit,
  onReschedule,
  onNewAtSlot,
  onRefresh,
  onToast,
}: TimetableViewProps) {
  const [tab, setTab] = useState<'day' | 'grid' | 'list' | 'history'>('day');
  const [selectedDay, setSelectedDay] = useState(todayISO());
  const [selectedSlotId, setSelectedSlotId] = useState<string>('ALL');
  const [weekRefDate, setWeekRefDate] = useState(todayISO());
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [roomFilter, setRoomFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ScheduleStatus>('All');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ScheduleDoc | null>(null);

  const daySlots = useMemo(() => getSlotsForDate(selectedDay), [selectedDay]);
  const dayType = useMemo(() => getDayScheduleType(selectedDay), [selectedDay]);
  const weekDates = useMemo(() => getWeekDates(weekRefDate), [weekRefDate]);
  const nowTime = currentTimeHHMM();
  const isTodaySelected = selectedDay === todayISO();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((s) => {
      if (deptFilter !== 'All' && s.department !== deptFilter) return false;
      if (roomFilter !== 'All' && s.classroomId !== roomFilter) return false;
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (q) {
        const hay = `${s.subjectLabel} ${s.batchName} ${s.lecturerName} ${s.coLecturerName} ${s.classroomName} ${s.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [schedules, deptFilter, roomFilter, statusFilter, search]);

  const activeSlotsToShow = useMemo(() => {
    if (selectedSlotId === 'ALL') return daySlots;
    const match = daySlots.find((s) => s.id === selectedSlotId);
    return match ? [match] : daySlots;
  }, [daySlots, selectedSlotId]);

  const handleStatusChange = async (sch: ScheduleDoc, newStatus: ScheduleStatus) => {
    setBusyId(sch.id);
    try {
      await updateScheduleStatus(sch.id, newStatus);
      await onRefresh();
      onToast(`Marked schedule as ${newStatus}.`, 'success');
    } catch {
      onToast('Could not update schedule status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (sch: ScheduleDoc) => {
    setBusyId(sch.id);
    try {
      await deleteSchedule(sch.id);
      await onRefresh();
      onToast('Schedule deleted from Firebase.', 'success');
      setConfirmDelete(null);
    } catch {
      onToast('Failed to delete schedule.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const exportCSV = () => {
    const headers = [
      'Date', 'Day', 'Start', 'End', 'Hours', 'Department',
      'Lecturer', 'Co-Lecturer', 'Module', 'Batch', 'Class Type',
      'Classroom', 'Original Hall', 'Change Type', 'Students', 'Capacity', 'Available Seats', 'Status',
    ];
    const rows = filtered.map((s) => [
      s.scheduleDate, s.dayName, s.startTime, s.endTime, s.totalHours,
      s.department, s.lecturerName, s.coLecturerName, s.subjectLabel, s.batchName,
      s.classType, s.classroomName, s.originalClassroomName ?? '', s.roomChangeType ?? '',
      s.enrolledStudents, s.hallCapacity, Math.max(0, s.hallCapacity - s.enrolledStudents), s.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bcas_timetable_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusColor = (status: ScheduleStatus) => {
    switch (status) {
      case 'Completed':
        return 'text-emerald-700';
      case 'Cancelled':
        return 'text-red-700';
      case 'Rescheduled':
        return 'text-amber-700';
      default:
        return 'text-[#1e3a5f]';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Timetable & Slot Explorer
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect current day slots automatically, click any slot to see lecturers, modules, and available halls, or browse the weekly grid.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center p-0.5 bg-slate-200/70 rounded-lg">
            {(
              [
                ['day', 'Daily Slots'],
                ['grid', 'Weekly Grid'],
                ['list', 'All List'],
                ['history', `History (${history.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportCSV}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Shared Filters */}
      {tab !== 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Search</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Module, batch, lecturer, hall..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Department</label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="All">All Departments</option>
              {ALL_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Lecture Hall</label>
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 max-w-[200px]"
            >
              <option value="All">All Halls</option>
              {classrooms.map((c) => (
                <option key={c.facilityId} value={c.facilityId}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | ScheduleStatus)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="All">All Statuses</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Rescheduled">Rescheduled</option>
            </select>
          </div>
        </div>
      )}

      {/* SMART DAILY SLOT-AWARE VIEW */}
      {tab === 'day' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay(addDays(selectedDay, -1));
                    setSelectedSlotId('ALL');
                  }}
                  className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"
                  aria-label="Previous day"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={selectedDay}
                  onChange={(e) => {
                    setSelectedDay(e.target.value);
                    setSelectedSlotId('ALL');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay(addDays(selectedDay, 1));
                    setSelectedSlotId('ALL');
                  }}
                  className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"
                  aria-label="Next day"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay(todayISO());
                    setSelectedSlotId('ALL');
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Today
                </button>
              </div>
              <span className="text-xs font-medium text-slate-600">
                {formatDateDisplay(selectedDay)} · <strong>{dayType}</strong> timetable ({daySlots.length} slots)
              </span>
            </div>

            {/* Slot Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedSlotId('ALL')}
                className={`px-3 py-1.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  selectedSlotId === 'ALL'
                    ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All Slots Today
              </button>
              {daySlots.map((sl) => {
                const isNow = isTodaySelected && nowTime >= sl.startTime && nowTime < sl.endTime;
                const count = filtered.filter(
                  (s) =>
                    s.scheduleDate === selectedDay &&
                    isActiveSchedule(s) &&
                    timesOverlap(s.startTime, s.endTime, sl.startTime, sl.endTime)
                ).length;
                return (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => setSelectedSlotId(sl.id)}
                    className={`px-2.5 py-1.5 text-[11px] font-mono rounded-md border transition-colors whitespace-nowrap ${
                      selectedSlotId === sl.id
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                        : isNow
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {sl.startTime}–{sl.endTime} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Slot Sections */}
          <div className="space-y-4">
            {activeSlotsToShow.map((slot) => {
              const isOngoingSlot =
                isTodaySelected && nowTime >= slot.startTime && nowTime < slot.endTime;
              const slotSchedules = filtered.filter(
                (s) =>
                  s.scheduleDate === selectedDay &&
                  timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime)
              );
              const freeHalls = getHallAvailabilityForWindow(
                classrooms.filter((c) => !c.isVirtual),
                schedules,
                selectedDay,
                slot.startTime,
                slot.endTime
              ).filter((h) => h.status === 'Available');

              return (
                <section
                  key={slot.id}
                  className={`bg-white border rounded-xl overflow-hidden ${
                    isOngoingSlot ? 'border-emerald-400' : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                      isOngoingSlot
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {slot.label}
                      </span>
                      <span className="text-xs text-slate-500">
                        {slot.durationHrs}h · {slotSchedules.filter(isActiveSchedule).length} active class{slotSchedules.filter(isActiveSchedule).length !== 1 ? 'es' : ''}
                      </span>
                      {isOngoingSlot && (
                        <span className="text-xs font-bold text-emerald-700">
                          Current Slot
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-emerald-700 font-medium tabular-nums">
                        {freeHalls.length} free halls
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onNewAtSlot(selectedDay, slot.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1e3a5f] bg-white border border-slate-200 rounded-md hover:bg-sky-50"
                        >
                          <Plus className="w-3 h-3" />
                          Add Class
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-4 space-y-4">
                    {slotSchedules.length === 0 ? (
                      <div className="text-xs text-slate-500 py-2">
                        No classes scheduled in this slot.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {slotSchedules.map((sch) => {
                          const tone = getDepartmentTone(sch.department);
                          const seatsLeft = sch.hallCapacity - sch.enrolledStudents;
                          const isCancelled = sch.status === 'Cancelled';
                          return (
                            <div
                              key={sch.id}
                              onClick={() => {
                                if (canEdit) onEdit(sch);
                              }}
                              className={`p-3.5 rounded-xl border transition-colors ${tone.bg} ${tone.border} ${
                                canEdit ? 'cursor-pointer hover:border-[#1e3a5f]' : ''
                              } ${isCancelled ? 'opacity-60' : ''}`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                                <span className={`font-bold flex items-center gap-1.5 truncate ${tone.text}`}>
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: tone.hex }}
                                  />
                                  {sch.department}
                                </span>
                                <span className={`font-semibold shrink-0 ${statusColor(sch.status)}`}>
                                  {sch.status}
                                </span>
                              </div>
                              <div className={`text-sm font-bold text-slate-900 truncate ${isCancelled ? 'line-through' : ''}`}>
                                {sch.subjectLabel || 'Untitled module'}
                              </div>
                              <div className="text-xs text-slate-700 mt-1">
                                <strong>{sch.lecturerName}</strong>
                                {sch.batchName ? ` · ${sch.batchName}` : ''}
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 mt-2 pt-2 border-t border-black/5 font-mono tabular-nums">
                                <span className="truncate font-sans font-medium text-slate-800">
                                  {sch.classroomName || 'Online'}
                                </span>
                                {sch.classType !== 'Online' && (
                                  <span className={seatsLeft < 0 ? 'text-red-700 font-bold' : 'text-emerald-700 font-semibold'}>
                                    {seatsLeft}/{sch.hallCapacity} free
                                  </span>
                                )}
                              </div>
                              {sch.roomChangeType && sch.originalClassroomName && (
                                <div className="text-[10px] text-amber-800 mt-1.5">
                                  Moved from {sch.originalClassroomName} ({sch.roomChangeType === 'temporary' ? 'Today' : 'Permanent'})
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Show available free halls prominently when a single slot is inspected */}
                    {selectedSlotId !== 'ALL' && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Building2 className="w-4 h-4 text-emerald-700" />
                          Available Lecture Halls in {slot.label} ({freeHalls.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          {freeHalls.map((h) => (
                            <button
                              key={h.classroom.facilityId}
                              type="button"
                              disabled={!canEdit}
                              onClick={() => {
                                if (canEdit) onNewAtSlot(selectedDay, slot.id, h.classroom.facilityId);
                              }}
                              className={`text-left p-2.5 rounded-lg border border-slate-200 bg-slate-50 transition-colors text-xs ${
                                canEdit ? 'hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer' : 'cursor-default'
                              }`}
                            >
                              <div className="font-semibold text-slate-900 truncate">
                                {h.classroom.name}
                              </div>
                              <div className="text-[11px] font-mono text-emerald-700 tabular-nums mt-0.5">
                                {h.availableSeats} seats available
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* WEEKLY GRID VIEW */}
      {tab === 'grid' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWeekRefDate(addDays(getWeekStartMonday(weekRefDate), -7))}
                className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"
                aria-label="Previous week"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-bold text-slate-900 tabular-nums px-2">
                {formatShortDate(weekDates[0])} – {formatShortDate(weekDates[6])}
              </span>
              <button
                type="button"
                onClick={() => setWeekRefDate(addDays(getWeekStartMonday(weekRefDate), 7))}
                className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"
                aria-label="Next week"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setWeekRefDate(todayISO())}
                className="ml-2 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Today
              </button>
            </div>
            <div className="text-xs text-slate-500">
              Color-coded by department · Click any day in Daily Slots for exact Sat/Sun slot times
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse table-fixed">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="w-28 py-2.5 px-3 text-left border-r border-slate-200">Weekday Slot</th>
                  {weekDates.map((d) => {
                    const isToday = d === todayISO();
                    return (
                      <th
                        key={d}
                        className={`py-2.5 px-2 text-left border-r border-slate-100 last:border-r-0 ${
                          isToday ? 'bg-sky-50 text-[#1e3a5f]' : ''
                        }`}
                      >
                        <div>{formatDateDisplay(d).split(',')[0]}</div>
                        <div className="font-mono font-normal text-slate-500 tabular-nums">
                          {formatShortDate(d)}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[11px]">
                {WEEKDAY_TIME_SLOTS.map((slot) => (
                  <tr key={slot.id}>
                    <td className="p-2 align-top bg-slate-50/70 border-r border-slate-200 font-mono text-slate-700 tabular-nums">
                      <div className="font-semibold">{slot.startTime}</div>
                      <div className="text-slate-400">{slot.endTime}</div>
                    </td>
                    {weekDates.map((d) => {
                      const items = filtered.filter(
                        (s) =>
                          s.scheduleDate === d &&
                          isActiveSchedule(s) &&
                          timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime)
                      );
                      return (
                        <td
                          key={d}
                          onClick={() => {
                            if (canEdit && items.length === 0) onNewAtSlot(d, getSlotsForDate(d)[0].id);
                          }}
                          className={`p-1 align-top border-r border-slate-100 last:border-r-0 ${
                            canEdit && items.length === 0 ? 'hover:bg-sky-50/40 cursor-pointer' : ''
                          }`}
                        >
                          <div className="space-y-1 min-h-[48px]">
                            {items.map((sch) => {
                              const tone = getDepartmentTone(sch.department);
                              return (
                                <button
                                  key={sch.id}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (canEdit) onEdit(sch);
                                  }}
                                  className={`w-full text-left p-1.5 rounded border ${tone.bg} ${tone.border} transition-colors ${
                                    canEdit ? 'hover:border-[#1e3a5f] cursor-pointer' : 'cursor-default'
                                  }`}
                                >
                                  <div className={`font-semibold truncate ${tone.text}`}>
                                    {sch.subjectLabel || sch.batchName || 'Class'}
                                  </div>
                                  <div className="text-slate-600 truncate">
                                    {sch.lecturerName} · {sch.classroomName || 'Online'}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LIST VIEW */}
      {tab === 'list' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Module / Batch</th>
                  <th className="py-3 px-4">Lecturer & Dept</th>
                  <th className="py-3 px-4">Hall</th>
                  <th className="py-3 px-4 text-right">Seats Left</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((sch) => {
                  const tone = getDepartmentTone(sch.department);
                  const seatsLeft = sch.hallCapacity - sch.enrolledStudents;
                  const busy = busyId === sch.id;
                  return (
                    <tr key={sch.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 tabular-nums">
                          {formatDateDisplay(sch.scheduleDate)}
                        </div>
                        <div className="font-mono text-slate-500 tabular-nums">
                          {formatTime12h(sch.startTime)}–{formatTime12h(sch.endTime)} · {sch.totalHours}h
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{sch.subjectLabel || 'Untitled module'}</div>
                        <div className="text-[11px] text-slate-500">
                          {sch.batchName ? `${sch.batchName} · ` : ''}{sch.classType}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-slate-900 font-medium">
                          {sch.lecturerName}
                          {sch.coLecturerName ? ` / ${sch.coLecturerName}` : ''}
                        </div>
                        <div className={`text-[11px] font-medium flex items-center gap-1.5 ${tone.text}`}>
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tone.hex }} />
                          {sch.department}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-slate-800">{sch.classroomName || 'Online'}</div>
                        {sch.roomChangeType && sch.originalClassroomName && (
                          <div className="text-[10px] text-amber-700">
                            was {sch.originalClassroomName} ({sch.roomChangeType === 'temporary' ? 'Today' : 'Perm'})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {sch.classType === 'Online' ? (
                          <span className="text-slate-400">Virtual</span>
                        ) : seatsLeft < 0 ? (
                          <span className="text-red-700 font-semibold">
                            {seatsLeft} / {sch.hallCapacity}
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-semibold">
                            {seatsLeft} / {sch.hallCapacity}
                          </span>
                        )}
                      </td>
                      <td className={`py-3 px-4 whitespace-nowrap font-semibold ${statusColor(sch.status)}`}>
                        {sch.status}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onEdit(sch)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                              title="Edit schedule"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy || sch.status === 'Completed' || sch.status === 'Cancelled'}
                              onClick={() => onReschedule(sch)}
                              className="p-1.5 text-slate-500 hover:text-[#1e3a5f] hover:bg-slate-100 rounded disabled:opacity-30"
                              title="Reschedule class"
                            >
                              <Repeat className="w-3.5 h-3.5" />
                            </button>
                            {sch.status === 'Scheduled' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(sch, 'Completed')}
                                  className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                                  title="Mark completed"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(sch, 'Cancelled')}
                                  className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded"
                                  title="Cancel class"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDelete(sch)}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                              title="Delete schedule"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">Read-only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      No schedules found for the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* RESCHEDULE & HALL CHANGE HISTORY TAB */}
      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-slate-900">
            <History className="w-4 h-4 text-[#1e3a5f]" />
            Reschedule & Hall Change Audit History
          </div>
          {history.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No classes have been rescheduled or relocated yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Original Date & Time</th>
                    <th className="py-3 px-4">New Date & Time</th>
                    <th className="py-3 px-4">Details / Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-slate-700">
                        {formatDateDisplay(h.originalDate)} · {h.originalTimeRange}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-emerald-700 font-semibold">
                        {formatDateDisplay(h.newDate)} · {h.newTimeRange}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {h.reason || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Delete confirmation modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">Delete Schedule?</h3>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Permanently delete <strong>{confirmDelete.subjectLabel || confirmDelete.batchName || 'this schedule'}</strong> on{' '}
              {formatDateDisplay(confirmDelete.scheduleDate)} ({confirmDelete.startTime}–{confirmDelete.endTime}) from Firebase?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => void handleDelete(confirmDelete)}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {busyId === confirmDelete.id ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
