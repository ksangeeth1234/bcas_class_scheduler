import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Ban,
  Building2,
  CalendarPlus,
  Check,
  Clock,
  Search,
  X,
} from 'lucide-react';
import {
  getDayScheduleType,
  getDepartmentTone,
  getSlotsForDate,
} from '../data/bcasDirectory';
import { Classroom, ScheduleDoc } from '../types';
import {
  currentTimeHHMM,
  findCurrentTimeSlot,
  formatDateDisplay,
  formatTime12h,
  getHallAvailabilityForWindow,
  getLiveClassState,
  LiveClassState,
  suggestFreeHallsForSlot,
  todayISO,
} from '../lib/schedulerEngine';
import { relocateScheduleHall, updateScheduleStatus } from '../lib/firestoreService';

interface ClassTrackerViewProps {
  uid: string;
  schedules: ScheduleDoc[];
  classrooms: Classroom[];
  canEdit: boolean;
  onRefresh: () => Promise<void>;
  onNewSchedule: (prefill?: { date?: string; slotId?: string; classroomId?: string }) => void;
  onToast: (message: string, type: 'success' | 'error') => void;
}

type TrackerFilter = 'all' | 'ongoing' | 'upcoming' | 'completed' | 'cancelled' | 'relocated';

export function ClassTrackerView({
  uid,
  schedules,
  classrooms,
  canEdit,
  onRefresh,
  onNewSchedule,
  onToast,
}: ClassTrackerViewProps) {
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [nowTime, setNowTime] = useState(currentTimeHHMM());
  const [filter, setFilter] = useState<TrackerFilter>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Room relocation modal
  const [relocating, setRelocating] = useState<ScheduleDoc | null>(null);
  const [newRoomId, setNewRoomId] = useState('');
  const [relocScope, setRelocScope] = useState<'temporary' | 'permanent'>('temporary');
  const [relocReason, setRelocReason] = useState('');
  const [savingReloc, setSavingReloc] = useState(false);

  // Available halls drawer slot selector
  const daySlots = useMemo(() => getSlotsForDate(selectedDate), [selectedDate]);
  const [checkSlotId, setCheckSlotId] = useState<string>(() => {
    const active = findCurrentTimeSlot(todayISO(), currentTimeHHMM());
    return active?.id ?? getSlotsForDate(todayISO())[0].id;
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNowTime(currentTimeHHMM()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!daySlots.some((s) => s.id === checkSlotId)) {
      const current = findCurrentTimeSlot(selectedDate, nowTime);
      setCheckSlotId(current?.id ?? daySlots[0].id);
    }
  }, [daySlots, checkSlotId, selectedDate, nowTime]);

  const dayType = getDayScheduleType(selectedDate);
  const today = todayISO();

  const daySchedules = useMemo(() => {
    return schedules
      .filter((s) => s.scheduleDate === selectedDate)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .map((s) => ({
        schedule: s,
        liveState: getLiveClassState(s, today, nowTime),
      }));
  }, [schedules, selectedDate, today, nowTime]);

  const counts = useMemo(() => {
    const c = {
      all: daySchedules.length,
      ongoing: 0,
      upcoming: 0,
      overdue: 0,
      completed: 0,
      cancelled: 0,
      relocated: 0,
    };
    for (const item of daySchedules) {
      if (item.liveState === 'ongoing') c.ongoing++;
      else if (item.liveState === 'upcoming') c.upcoming++;
      else if (item.liveState === 'overdue') c.overdue++;
      else if (item.liveState === 'completed') c.completed++;
      else if (item.liveState === 'cancelled') c.cancelled++;
      if (item.schedule.roomChangeType === 'temporary' || item.schedule.roomChangeType === 'permanent') {
        c.relocated++;
      }
    }
    return c;
  }, [daySchedules]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return daySchedules.filter(({ schedule: s, liveState }) => {
      if (filter === 'ongoing' && liveState !== 'ongoing') return false;
      if (filter === 'upcoming' && liveState !== 'upcoming') return false;
      if (filter === 'completed' && liveState !== 'completed') return false;
      if (filter === 'cancelled' && liveState !== 'cancelled') return false;
      if (filter === 'relocated' && !s.roomChangeType) return false;
      if (q) {
        const hay = `${s.lecturerName} ${s.subjectLabel} ${s.batchName} ${s.classroomName} ${s.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [daySchedules, filter, search]);

  const activeCheckSlot = daySlots.find((s) => s.id === checkSlotId) ?? daySlots[0];
  const freeHallsNow = useMemo(() => {
    if (!activeCheckSlot) return [];
    return getHallAvailabilityForWindow(
      classrooms.filter((c) => !c.isVirtual),
      schedules,
      selectedDate,
      activeCheckSlot.startTime,
      activeCheckSlot.endTime
    ).filter((h) => h.status === 'Available');
  }, [classrooms, schedules, selectedDate, activeCheckSlot]);

  const freeHallsForReloc = useMemo(() => {
    if (!relocating) return [];
    return suggestFreeHallsForSlot(
      classrooms,
      schedules,
      relocating.scheduleDate,
      relocating.timeSlotIds,
      0,
      relocating.department,
      relocating.id
    );
  }, [relocating, classrooms, schedules]);

  const handleToggleComplete = async (sch: ScheduleDoc) => {
    setBusyId(sch.id);
    const nextStatus = sch.status === 'Completed' ? 'Scheduled' : 'Completed';
    try {
      await updateScheduleStatus(sch.id, nextStatus);
      await onRefresh();
      onToast(
        nextStatus === 'Completed'
          ? `Marked ${sch.subjectLabel || sch.batchName || 'class'} as Completed.`
          : `Reopened ${sch.subjectLabel || sch.batchName || 'class'} as Scheduled.`,
        'success'
      );
    } catch {
      onToast('Could not update class status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (sch: ScheduleDoc) => {
    setBusyId(sch.id);
    try {
      await updateScheduleStatus(sch.id, 'Cancelled');
      await onRefresh();
      onToast(`Cancelled ${sch.subjectLabel || sch.batchName || 'class'}.`, 'success');
    } catch {
      onToast('Could not cancel class.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openRelocate = (sch: ScheduleDoc) => {
    setRelocating(sch);
    setNewRoomId('');
    setRelocScope('temporary');
    setRelocReason('');
  };

  const handleSaveRelocation = async () => {
    if (!relocating || !newRoomId) return;
    const room = classrooms.find((c) => c.facilityId === newRoomId);
    if (!room) return;
    setSavingReloc(true);
    try {
      const count = await relocateScheduleHall({
        uid,
        target: relocating,
        newClassroom: room,
        scope: relocScope,
        reason: relocReason,
        allSchedules: schedules,
      });
      await onRefresh();
      onToast(
        `Moved class to ${room.name} (${relocScope === 'temporary' ? 'this day only' : `${count} session(s) permanently`}).`,
        'success'
      );
      setRelocating(null);
    } catch {
      onToast('Failed to change lecture hall.', 'error');
    } finally {
      setSavingReloc(false);
    }
  };

  const stateLabel = (state: LiveClassState) => {
    switch (state) {
      case 'ongoing':
        return { text: 'Ongoing Now', cls: 'text-emerald-700 font-bold' };
      case 'upcoming':
        return { text: 'Upcoming', cls: 'text-sky-700 font-semibold' };
      case 'overdue':
        return { text: 'Awaiting Tick', cls: 'text-amber-700 font-semibold' };
      case 'completed':
        return { text: 'Completed', cls: 'text-emerald-800 font-semibold' };
      case 'cancelled':
        return { text: 'Cancelled', cls: 'text-red-700 font-semibold' };
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Live Class Tracker
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {formatDateDisplay(selectedDate)} · {dayType} schedule · Tick completed classes, cancel sessions, or relocate halls temporarily or permanently.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white tabular-nums"
          />
          <button
            type="button"
            onClick={() => setSelectedDate(todayISO())}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Today
          </button>
          <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-semibold text-[#1e3a5f] bg-white border border-slate-200 rounded-lg tabular-nums">
            <Clock className="w-3.5 h-3.5" />
            {formatTime12h(nowTime)}
          </span>
        </div>
      </div>

      {/* Tracker Summary Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {(
          [
            ['all', 'Total Today', counts.all, 'text-slate-900'],
            ['ongoing', 'Ongoing Now', counts.ongoing, 'text-emerald-700'],
            ['upcoming', 'Upcoming', counts.upcoming, 'text-sky-700'],
            ['completed', 'Completed', counts.completed, 'text-emerald-800'],
            ['cancelled', 'Cancelled', counts.cancelled, 'text-red-700'],
            ['relocated', 'Hall Changed', counts.relocated, 'text-amber-700'],
          ] as const
        ).map(([key, label, value, color]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`text-left p-4 rounded-xl border transition-colors bg-white ${
              filter === key
                ? 'border-[#1e3a5f] ring-1 ring-[#1e3a5f]'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500">{label}</div>
            <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${color}`}>
              {value}
            </div>
          </button>
        ))}
      </div>

      {/* Split Layout: Tracker Cards + Free Halls Right Now */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-4">
          {/* Search bar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-2.5">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter today's tracker by lecturer, module, hall, or department..."
              className="flex-1 text-xs bg-transparent outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <Clock className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">
                No classes match this tracker filter
              </div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Schedule a class on {formatDateDisplay(selectedDate)} to track ongoing status, mark completion ticks, and manage hall changes.
              </p>
              <button
                type="button"
                onClick={() => onNewSchedule({ date: selectedDate, slotId: checkSlotId })}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b]"
              >
                <CalendarPlus className="w-4 h-4" />
                Add Schedule for {selectedDate}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map(({ schedule: sch, liveState }) => {
                const tone = getDepartmentTone(sch.department);
                const state = stateLabel(liveState);
                const isDone = sch.status === 'Completed';
                const isCancelled = sch.status === 'Cancelled' || sch.status === 'Rescheduled';
                const busy = busyId === sch.id;
                const seatsLeft = sch.hallCapacity - sch.enrolledStudents;

                return (
                  <div
                    key={sch.id}
                    className={`bg-white border rounded-xl overflow-hidden transition-opacity ${
                      isCancelled ? 'opacity-65 border-slate-200' : tone.border
                    }`}
                  >
                    <div className={`px-4 py-2 ${tone.bg} border-b ${tone.border} flex flex-wrap items-center justify-between gap-2 text-xs`}>
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: tone.hex }}
                          aria-hidden="true"
                        />
                        <span className={`font-bold ${tone.text}`}>{sch.department}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {formatTime12h(sch.startTime)} – {formatTime12h(sch.endTime)} ({sch.totalHours}h)
                        </span>
                      </div>
                      <span className={state.cls}>{state.text}</span>
                    </div>

                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        {/* One-Click Completion Tick (Admin only) */}
                        {canEdit ? (
                          <button
                            type="button"
                            disabled={busy || isCancelled}
                            onClick={() => void handleToggleComplete(sch)}
                            title={isDone ? 'Completed (click to reopen)' : 'Tick to mark class Completed'}
                            className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
                              isDone
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-300 hover:border-emerald-600 text-transparent'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        ) : (
                          <div
                            className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                              isDone
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-slate-50 border-slate-200 text-transparent'
                            }`}
                            aria-label={isDone ? 'Completed' : 'Not completed'}
                          >
                            <Check className="w-4 h-4" />
                          </div>
                        )}

                        <div className="min-w-0 space-y-1">
                          <div className={`text-sm font-bold text-slate-900 ${isCancelled ? 'line-through' : ''}`}>
                            {sch.subjectLabel || 'Untitled module'}
                            {sch.batchName && (
                              <span className="text-xs font-medium text-slate-500 ml-2">
                                {sch.batchName}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600">
                            <strong className="text-slate-800">{sch.lecturerName}</strong>
                            {sch.coLecturerName ? ` / ${sch.coLecturerName}` : ''}
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span>{sch.classroomName || 'Online'}</span>
                            {sch.classType !== 'Online' && (
                              <>
                                <span className="text-slate-400 mx-1.5">·</span>
                                <span className={`font-mono tabular-nums ${seatsLeft < 0 ? 'text-red-700 font-semibold' : 'text-emerald-700 font-medium'}`}>
                                  {seatsLeft} / {sch.hallCapacity} seats left
                                </span>
                              </>
                            )}
                          </div>
                          {sch.roomChangeType && sch.originalClassroomName && (
                            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 inline-block">
                              Hall changed ({sch.roomChangeType === 'temporary' ? 'This day only' : 'Permanent'}):{' '}
                              {sch.originalClassroomName} → <strong>{sch.classroomName}</strong>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Tracker Quick Actions */}
                      {canEdit && (
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {!isCancelled && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openRelocate(sch)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1e3a5f] bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              Change Hall
                            </button>
                          )}
                          {!isCancelled && !isDone && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCancel(sch)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 whitespace-nowrap"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Available Halls Right Now Side Panel */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Building2 className="w-4 h-4 text-[#1e3a5f]" />
              Available Halls in Slot
            </div>
            <select
              value={checkSlotId}
              onChange={(e) => setCheckSlotId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 font-mono"
            >
              {daySlots.map((sl) => (
                <option key={sl.id} value={sl.id}>
                  {sl.label} ({sl.durationHrs}h)
                </option>
              ))}
            </select>
            <div className="text-[11px] text-slate-500">
              {freeHallsNow.length} free physical hall{freeHallsNow.length !== 1 ? 's' : ''}
              {canEdit ? ' · click Book to assign' : ''}
            </div>
          </div>

          <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100">
            {freeHallsNow.map((item) => (
              <div
                key={item.classroom.facilityId}
                className="px-4 py-3 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">
                    {item.classroom.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {item.classroom.category}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {item.availableSeats} seats
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        onNewSchedule({
                          date: selectedDate,
                          slotId: checkSlotId,
                          classroomId: item.classroom.facilityId,
                        })
                      }
                      className="px-2 py-1 text-[11px] font-semibold text-[#1e3a5f] border border-slate-200 rounded hover:bg-sky-50"
                    >
                      Book
                    </button>
                  )}
                </div>
              </div>
            ))}
            {freeHallsNow.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                All physical halls are occupied for this time slot.
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Room Relocation Modal (Temporary vs Permanent) */}
      {relocating && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 bg-[#112238] text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Change Lecture Hall</h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {relocating.subjectLabel || relocating.batchName} · {relocating.lecturerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRelocating(null)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                Current hall: <strong>{relocating.classroomName || 'Unassigned'}</strong> ·{' '}
                {formatDateDisplay(relocating.scheduleDate)} ({formatTime12h(relocating.startTime)}–{formatTime12h(relocating.endTime)}) ·{' '}
                <span className="font-mono">{relocating.enrolledStudents} students</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Change Scope
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <label
                    className={`p-3 rounded-lg border cursor-pointer ${
                      relocScope === 'temporary'
                        ? 'border-[#1e3a5f] bg-sky-50 text-[#1e3a5f]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={relocScope === 'temporary'}
                      onChange={() => setRelocScope('temporary')}
                      className="accent-[#1e3a5f] mr-2"
                    />
                    <strong>This day only</strong>
                    <div className="text-[11px] text-slate-500 mt-0.5 ml-5">
                      Temporary relocation for today
                    </div>
                  </label>
                  <label
                    className={`p-3 rounded-lg border cursor-pointer ${
                      relocScope === 'permanent'
                        ? 'border-[#1e3a5f] bg-sky-50 text-[#1e3a5f]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={relocScope === 'permanent'}
                      onChange={() => setRelocScope('permanent')}
                      className="accent-[#1e3a5f] mr-2"
                    />
                    <strong>Permanent</strong>
                    <div className="text-[11px] text-slate-500 mt-0.5 ml-5">
                      Updates this & future series dates
                    </div>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Free Lecture Hall ({freeHallsForReloc.length} available)
                </label>
                <select
                  value={newRoomId}
                  onChange={(e) => setNewRoomId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Choose new hall...</option>
                  {freeHallsForReloc.map((h) => (
                    <option key={h.facilityId} value={h.facilityId}>
                      {h.name} — {h.capacity} seats
                      {h.capacity >= relocating.enrolledStudents
                        ? ` (${h.capacity - relocating.enrolledStudents} free)`
                        : ' (Too small)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason (optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={relocReason}
                  onChange={(e) => setRelocReason(e.target.value)}
                  placeholder="e.g., Projector repair, larger batch..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRelocating(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!newRoomId || savingReloc}
                onClick={() => void handleSaveRelocation()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] disabled:opacity-50"
              >
                {savingReloc ? 'Updating...' : 'Confirm Hall Change'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
