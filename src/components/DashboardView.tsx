import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarPlus,
  Users,
  Wand2,
  Armchair,
} from 'lucide-react';
import {
  ALL_DEPARTMENTS,
  getDayScheduleType,
  getDepartmentTone,
  getSlotsForDate,
} from '../data/bcasDirectory';
import { AppView, Classroom, Lecturer, ScheduleDoc } from '../types';
import {
  currentTimeHHMM,
  findCurrentTimeSlot,
  formatDateDisplay,
  formatTime12h,
  getHallAvailabilityForSlot,
  getLiveClassState,
  isActiveSchedule,
  todayISO,
} from '../lib/schedulerEngine';

interface DashboardViewProps {
  schedules: ScheduleDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
  canEdit: boolean;
  onNavigate: (view: AppView) => void;
  onNewSchedule: (prefill?: { date?: string; slotId?: string; classroomId?: string }) => void;
  onEditSchedule: (schedule: ScheduleDoc) => void;
}

export function DashboardView({
  schedules,
  lecturers,
  classrooms,
  canEdit,
  onNavigate,
  onNewSchedule,
  onEditSchedule,
}: DashboardViewProps) {
  const [checkDate, setCheckDate] = useState(todayISO());
  const daySlots = useMemo(() => getSlotsForDate(checkDate), [checkDate]);
  const dayType = useMemo(() => getDayScheduleType(checkDate), [checkDate]);
  const [checkSlotId, setCheckSlotId] = useState<string>(() => {
    const active = findCurrentTimeSlot(todayISO(), currentTimeHHMM());
    return active?.id ?? getSlotsForDate(todayISO())[0].id;
  });

  useEffect(() => {
    if (!daySlots.some((s) => s.id === checkSlotId)) {
      const active = checkDate === todayISO() ? findCurrentTimeSlot(checkDate, currentTimeHHMM()) : null;
      setCheckSlotId(active?.id ?? daySlots[0].id);
    }
  }, [daySlots, checkSlotId, checkDate]);

  const physicalClassrooms = useMemo(
    () => classrooms.filter((c) => !c.isVirtual),
    [classrooms]
  );

  const slotAvailability = useMemo(
    () => getHallAvailabilityForSlot(physicalClassrooms, schedules, checkDate, [checkSlotId]),
    [physicalClassrooms, schedules, checkDate, checkSlotId]
  );

  const seatSummary = useMemo(() => {
    const totalSeats = slotAvailability.reduce((s, r) => s + r.totalSeats, 0);
    const availableSeats = slotAvailability.reduce((s, r) => s + r.availableSeats, 0);
    const occupiedSeats = slotAvailability.reduce((s, r) => s + r.occupiedSeats, 0);
    const freeHalls = slotAvailability.filter((r) => r.status === 'Available').length;
    const occupiedHalls = slotAvailability.filter((r) => r.status === 'Occupied').length;
    return { totalSeats, availableSeats, occupiedSeats, freeHalls, occupiedHalls };
  }, [slotAvailability]);

  const activeSchedules = useMemo(
    () => schedules.filter(isActiveSchedule),
    [schedules]
  );

  const ongoingTodayCount = useMemo(() => {
    const today = todayISO();
    const now = currentTimeHHMM();
    return schedules.filter(
      (s) => s.scheduleDate === today && getLiveClassState(s, today, now) === 'ongoing'
    ).length;
  }, [schedules]);

  const todayCount = useMemo(() => {
    const today = todayISO();
    return schedules.filter((s) => s.scheduleDate === today && isActiveSchedule(s)).length;
  }, [schedules]);

  const upcomingSchedules = useMemo(() => {
    const today = todayISO();
    return activeSchedules
      .filter((s) => s.scheduleDate >= today)
      .sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate) || a.startTime.localeCompare(b.startTime))
      .slice(0, 8);
  }, [activeSchedules]);

  const deptStats = useMemo(() => {
    return ALL_DEPARTMENTS.filter((d) => d !== 'Unassigned').map((dept) => {
      const staffCount = lecturers.filter((l) => l.department === dept).length;
      const sessions = activeSchedules.filter((s) => s.department === dept);
      const totalHours = sessions.reduce((sum, s) => sum + s.totalHours, 0);
      return { dept, staffCount, sessions: sessions.length, totalHours };
    }).sort((a, b) => b.totalHours - a.totalHours || b.staffCount - a.staffCount);
  }, [activeSchedules, lecturers]);

  const maxDeptHours = Math.max(10, ...deptStats.map((d) => d.totalHours));

  const currentSlot = daySlots.find((s) => s.id === checkSlotId);

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Campus Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Live seat availability across {physicalClassrooms.length} physical halls and {lecturers.length} BCAS academic staff.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('tracker')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Activity className="w-4 h-4 text-emerald-700" />
            Live Tracker ({ongoingTodayCount} ongoing)
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('auto-scheduler')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#1e3a5f] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Wand2 className="w-4 h-4" />
                Run Auto-Scheduler
              </button>
              <button
                type="button"
                onClick={() => onNewSchedule({ date: checkDate, slotId: checkSlotId })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] transition-colors whitespace-nowrap"
              >
                <CalendarPlus className="w-4 h-4" />
                Schedule Class
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Seat Check Toolbar + KPI Row */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <Armchair className="w-4 h-4 text-[#1e3a5f]" />
            <span>Live Seat Availability Check</span>
            <span className="text-xs text-slate-500 font-normal">· {dayType} schedule</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span>Date</span>
              <input
                type="date"
                value={checkDate}
                onChange={(e) => setCheckDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 tabular-nums"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span>Time Slot</span>
              <select
                value={checkSlotId}
                onChange={(e) => setCheckSlotId(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 tabular-nums"
              >
                {daySlots.map((sl) => (
                  <option key={sl.id} value={sl.id}>
                    {sl.label} ({sl.durationHrs}h)
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Available Seats</div>
            <div className="text-3xl font-bold text-emerald-700 mt-1.5 tabular-nums font-mono">
              {seatSummary.availableSeats.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              of {seatSummary.totalSeats.toLocaleString()} total seats · {currentSlot?.label}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Free Lecture Halls</div>
            <div className="text-3xl font-bold text-slate-900 mt-1.5 tabular-nums font-mono">
              {seatSummary.freeHalls}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {seatSummary.occupiedHalls} occupied · {physicalClassrooms.length} physical total
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('tracker')}
            className="text-left bg-white border border-slate-200 hover:border-[#1e3a5f] rounded-xl p-5 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500">Ongoing Now</div>
            <div className="text-3xl font-bold text-sky-700 mt-1.5 tabular-nums font-mono">
              {ongoingTodayCount}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {todayCount} scheduled today · Open tracker →
            </div>
          </button>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Academic Faculty</div>
            <div className="text-3xl font-bold text-slate-900 mt-1.5 tabular-nums font-mono">
              {lecturers.length}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {lecturers.filter((l) => l.facultyType === 'Internal').length} internal ·{' '}
              {lecturers.filter((l) => l.facultyType === 'Visiting').length} visiting
            </div>
          </div>
        </div>
      </section>

      {/* Main Split: Upcoming Schedules & Department Utilization */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Upcoming Scheduled Classes */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Upcoming Classes</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Next scheduled sessions with room seat balances
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a5f] hover:underline whitespace-nowrap"
            >
              View timetable
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingSchedules.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">No upcoming classes scheduled yet</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Add a class manually with conflict checking or use Auto-Schedule to assign multiple batches across free halls automatically.
              </p>
              {canEdit && (
                <div className="flex items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onNewSchedule()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b]"
                  >
                    Add First Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('auto-scheduler')}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    Auto-Schedule
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Date & Time</th>
                    <th className="py-2.5 px-4">Module / Batch</th>
                    <th className="py-2.5 px-4">Lecturer</th>
                    <th className="py-2.5 px-4">Hall</th>
                    <th className="py-2.5 px-4 text-right">Seats Left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {upcomingSchedules.map((sch) => {
                    const seatsLeft = sch.hallCapacity - sch.enrolledStudents;
                    const over = sch.classType !== 'Online' && seatsLeft < 0;
                    const tone = getDepartmentTone(sch.department);
                    return (
                      <tr
                        key={sch.id}
                        onClick={() => {
                          if (canEdit) onEditSchedule(sch);
                        }}
                        className={`transition-colors ${canEdit ? 'hover:bg-slate-50 cursor-pointer' : ''}`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900 tabular-nums">
                            {formatDateDisplay(sch.scheduleDate)}
                          </div>
                          <div className="text-slate-500 font-mono tabular-nums">
                            {formatTime12h(sch.startTime)}–{formatTime12h(sch.endTime)} · {sch.totalHours}h
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 truncate max-w-[200px]">
                            {sch.subjectLabel || 'Untitled module'}
                          </div>
                          <div className="text-slate-500">
                            {sch.batchName || sch.classType}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="text-slate-800">{sch.lecturerName}</div>
                          <div className="text-slate-500 flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: tone.hex }}
                              aria-hidden="true"
                            />
                            <span>{sch.department}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                          {sch.classroomName || 'Online'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums">
                          {sch.classType === 'Online' ? (
                            <span className="text-slate-500">Virtual</span>
                          ) : over ? (
                            <span className="text-red-700 font-semibold">{seatsLeft} short</span>
                          ) : (
                            <span className="text-emerald-700 font-semibold">
                              {seatsLeft} / {sch.hallCapacity}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Department Hours & Faculty Summary */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Department Workload</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scheduled teaching hours across academic departments
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a5f] hover:underline whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              Directory
            </button>
          </div>
          <div className="p-5 space-y-3.5">
            {deptStats.map((d) => {
              const pct = maxDeptHours > 0 ? Math.min(100, Math.round((d.totalHours / maxDeptHours) * 100)) : 0;
              const tone = getDepartmentTone(d.dept);
              return (
                <div key={d.dept} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-800 truncate flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: tone.hex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{d.dept}</span>
                    </span>
                    <span className="text-slate-500 whitespace-nowrap font-mono tabular-nums">
                      {d.totalHours}h · {d.sessions} cls · {d.staffCount} staff
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${tone.bar}`}
                      style={{ width: `${Math.max(d.totalHours > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Snapshot of Hall Seat Availability for Selected Slot */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Largest Available Halls ({formatDateDisplay(checkDate)} · {currentSlot?.label})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any free hall to schedule immediately with zero conflict checks
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('halls')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a5f] hover:underline whitespace-nowrap"
          >
            All {classrooms.length} halls
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Facility</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4 text-right">Total Seats</th>
                <th className="py-2.5 px-4 text-right">Occupied</th>
                <th className="py-2.5 px-4 text-right">Available</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {[...slotAvailability]
                .sort((a, b) => b.availableSeats - a.availableSeats)
                .slice(0, 8)
                .map((row) => (
                  <tr key={row.classroom.facilityId} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <span className="font-mono text-slate-400 mr-2">{row.classroom.facilityId}</span>
                      {row.classroom.name}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {row.classroom.category}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.totalSeats}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.occupiedSeats}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {row.availableSeats}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.status === 'Available' ? (
                        <span className="text-emerald-700 font-medium">Available</span>
                      ) : row.status === 'Occupied' ? (
                        <span className="text-amber-700 font-medium">
                          Occupied · {row.occupyingSchedule?.lecturerName}
                        </span>
                      ) : (
                        <span className="text-red-700 font-medium">Maintenance</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canEdit && row.status === 'Available' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onNewSchedule({
                              date: checkDate,
                              slotId: checkSlotId,
                              classroomId: row.classroom.facilityId,
                            })
                          }
                          className="text-xs font-semibold text-[#1e3a5f] hover:underline"
                        >
                          Book Hall
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
