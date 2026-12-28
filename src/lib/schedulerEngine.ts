import {
  ALL_TIME_SLOTS,
  BCAS_LECTURERS,
  DAYS_OF_WEEK,
  getDepartmentPreferredRoomCategory,
  getSlotsForDate,
  getSlotsForDayName,
} from '../data/bcasDirectory';
import {
  AutoSchedulePlacement,
  AutoScheduleRequest,
  AutoScheduleUnplaced,
  Classroom,
  ConflictResult,
  Lecturer,
  ScheduleDoc,
  TimeSlot,
} from '../types';

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentTimeHHMM(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toISODate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayName(dateStr: string): string {
  if (!dateStr) return '';
  const dt = parseLocalDate(dateStr);
  const idx = dt.getDay();
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return names[idx] ?? '';
}

export function weekOfMonth(dateStr: string): number {
  if (!dateStr) return 1;
  const dt = parseLocalDate(dateStr);
  const firstDay = new Date(dt.getFullYear(), dt.getMonth(), 1).getDay();
  const offset = firstDay === 0 ? 6 : firstDay - 1;
  return Math.min(6, Math.floor((dt.getDate() + offset - 1) / 7) + 1);
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function offsetWeeks(dateStr: string, weeks: number): string {
  return addDays(dateStr, weeks * 7);
}

export function getWeekStartMonday(dateStr: string): string {
  const dt = parseLocalDate(dateStr);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return toISODate(dt);
}

export function getWeekDates(dateStr: string): string[] {
  const mon = getWeekStartMonday(dateStr);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

export function formatDateDisplay(dateStr: string): string {
  if (!dateStr) return '—';
  const dt = parseLocalDate(dateStr);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '—';
  const dt = parseLocalDate(dateStr);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export function formatTime12h(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const CUSTOM_SLOT_PREFIX = 'custom_';
const CUSTOM_SLOT_RE = /^custom_(\d{2})(\d{2})_(\d{2})(\d{2})$/;

export function timeToMinutes(hhmm: string): number {
  if (!hhmm || !hhmm.includes(':')) return 0;
  const [hStr, mStr] = hhmm.split(':');
  return (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
}

export function formatDurationCompact(hours: number): string {
  const safe = Math.max(0, hours);
  const totalMins = Math.round(safe * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function makeCustomSlotId(startTime: string, endTime: string): string {
  const s = startTime.replace(':', '');
  const e = endTime.replace(':', '');
  return `${CUSTOM_SLOT_PREFIX}${s}_${e}`;
}

export function isCustomSlotId(id: string): boolean {
  return CUSTOM_SLOT_RE.test(id);
}

export function parseCustomSlotId(id: string): TimeSlot | null {
  const m = CUSTOM_SLOT_RE.exec(id);
  if (!m) return null;
  const startTime = `${m[1]}:${m[2]}`;
  const endTime = `${m[3]}:${m[4]}`;
  const startMins = timeToMinutes(startTime);
  const endMins = timeToMinutes(endTime);
  if (endMins <= startMins) return null;
  const durationHrs = Math.round(((endMins - startMins) / 60) * 100) / 100;
  const startHour = Number(m[1]);
  const period: TimeSlot['period'] =
    startHour < 12 ? 'Morning' : startHour < 17 ? 'Afternoon' : 'Evening';
  return {
    id,
    label: `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`,
    startTime,
    endTime,
    durationHrs,
    period,
    dayType: 'Weekday',
  };
}

export function getSlotWindow(timeSlotIds: string[]): {
  slots: TimeSlot[];
  startTime: string;
  endTime: string;
  totalHours: number;
} {
  const idSet = new Set(timeSlotIds);
  const presets = ALL_TIME_SLOTS.filter((s) => idSet.has(s.id));
  const customs: TimeSlot[] = [];
  const seenCustom = new Set<string>();
  for (const id of timeSlotIds) {
    if (!seenCustom.has(id) && isCustomSlotId(id)) {
      const parsed = parseCustomSlotId(id);
      if (parsed) {
        seenCustom.add(id);
        customs.push(parsed);
      }
    }
  }
  const selected = [...presets, ...customs].sort((a, b) =>
    a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime)
  );
  if (selected.length === 0) {
    return { slots: [], startTime: '00:00', endTime: '00:00', totalHours: 0 };
  }
  let maxEnd = selected[0].endTime;
  for (const s of selected) {
    if (s.endTime > maxEnd) maxEnd = s.endTime;
  }
  const totalHours = Math.round(selected.reduce((sum, s) => sum + s.durationHrs, 0) * 100) / 100;
  return {
    slots: selected,
    startTime: selected[0].startTime,
    endTime: maxEnd,
    totalHours,
  };
}

export function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export function isActiveSchedule(s: Pick<ScheduleDoc, 'status'>): boolean {
  return s.status !== 'Cancelled' && s.status !== 'Rescheduled';
}

export type LiveClassState = 'ongoing' | 'upcoming' | 'overdue' | 'completed' | 'cancelled';

export type DisplayLiveStatus =
  | 'live-marked'
  | 'live'
  | 'upcoming'
  | 'overdue'
  | 'completed'
  | 'cancelled';

export function isScheduleInActiveWindow(
  sch: ScheduleDoc,
  todayStr = todayISO(),
  nowTime = currentTimeHHMM()
): boolean {
  return sch.scheduleDate === todayStr && nowTime >= sch.startTime && nowTime < sch.endTime;
}

export function getDisplayLiveStatus(
  sch: ScheduleDoc,
  todayStr = todayISO(),
  nowTime = currentTimeHHMM()
): DisplayLiveStatus {
  if (sch.status === 'Cancelled' || sch.status === 'Rescheduled') return 'cancelled';
  const inWindow = isScheduleInActiveWindow(sch, todayStr, nowTime);
  if (sch.status === 'Completed') {
    return inWindow ? 'live-marked' : 'completed';
  }
  if (inWindow) return 'live';
  if (sch.scheduleDate > todayStr) return 'upcoming';
  if (sch.scheduleDate === todayStr && nowTime < sch.startTime) return 'upcoming';
  return 'overdue';
}

export function getLiveClassState(sch: ScheduleDoc, todayStr = todayISO(), nowTime = currentTimeHHMM()): LiveClassState {
  if (sch.status === 'Completed') return 'completed';
  if (sch.status === 'Cancelled' || sch.status === 'Rescheduled') return 'cancelled';
  if (sch.scheduleDate === todayStr) {
    if (nowTime >= sch.startTime && nowTime < sch.endTime) return 'ongoing';
    if (nowTime < sch.startTime) return 'upcoming';
    return 'overdue';
  }
  if (sch.scheduleDate > todayStr) return 'upcoming';
  return 'overdue';
}

export function findCurrentTimeSlot(dateStr: string, nowTime = currentTimeHHMM()): TimeSlot | null {
  const slots = getSlotsForDate(dateStr);
  return slots.find((s) => nowTime >= s.startTime && nowTime < s.endTime) ?? null;
}

export function checkScheduleConflict(params: {
  schedules: ScheduleDoc[];
  date: string;
  timeSlotIds: string[];
  lecturerId: string;
  coLecturerId?: string;
  classroomId?: string;
  enrolledStudents?: number;
  classrooms: Classroom[];
  excludeId?: string;
}): ConflictResult {
  const {
    schedules,
    date,
    timeSlotIds,
    lecturerId,
    coLecturerId,
    classroomId,
    enrolledStudents = 0,
    classrooms,
    excludeId,
  } = params;

  const messages: string[] = [];
  if (!date || timeSlotIds.length === 0) {
    return { hasConflict: false, messages };
  }

  const { startTime, endTime } = getSlotWindow(timeSlotIds);
  const activeSameDay = schedules.filter(
    (s) => s.scheduleDate === date && isActiveSchedule(s) && s.id !== excludeId
  );

  let lecturerConflict: ScheduleDoc | undefined;
  let coLecturerConflict: ScheduleDoc | undefined;
  let classroomConflict: ScheduleDoc | undefined;

  if (lecturerId) {
    lecturerConflict = activeSameDay.find(
      (s) =>
        (s.lecturerId === lecturerId || s.coLecturerId === lecturerId) &&
        timesOverlap(s.startTime, s.endTime, startTime, endTime)
    );
    if (lecturerConflict) {
      messages.push(
        `Lecturer conflict: ${lecturerConflict.lecturerName} is already assigned (${formatTime12h(lecturerConflict.startTime)}–${formatTime12h(lecturerConflict.endTime)}, ${lecturerConflict.subjectLabel || lecturerConflict.batchName || 'Scheduled class'}).`
      );
    }
  }

  if (coLecturerId && coLecturerId !== lecturerId) {
    coLecturerConflict = activeSameDay.find(
      (s) =>
        (s.lecturerId === coLecturerId || s.coLecturerId === coLecturerId) &&
        timesOverlap(s.startTime, s.endTime, startTime, endTime)
    );
    if (coLecturerConflict) {
      messages.push(
        `Co-lecturer conflict: already assigned from ${formatTime12h(coLecturerConflict.startTime)}–${formatTime12h(coLecturerConflict.endTime)}.`
      );
    }
  }

  if (classroomId) {
    const room = classrooms.find((c) => c.facilityId === classroomId);
    if (room && room.status === 'Maintenance') {
      messages.push(`Hall unavailable: ${room.name} is currently under maintenance.`);
    }
    classroomConflict = activeSameDay.find(
      (s) =>
        s.classroomId === classroomId &&
        timesOverlap(s.startTime, s.endTime, startTime, endTime)
    );
    if (classroomConflict) {
      messages.push(
        `Classroom conflict: ${classroomConflict.classroomName} is already booked (${formatTime12h(classroomConflict.startTime)}–${formatTime12h(classroomConflict.endTime)}) for ${classroomConflict.lecturerName}.`
      );
    }
  }

  let capacityWarning: string | undefined;
  if (classroomId && enrolledStudents > 0) {
    const room = classrooms.find((c) => c.facilityId === classroomId);
    if (room && !room.isVirtual && enrolledStudents > room.capacity) {
      capacityWarning = `Capacity exceeded: ${enrolledStudents} students exceed ${room.name} capacity of ${room.capacity} seats (${enrolledStudents - room.capacity} seats short).`;
    }
  }

  return {
    hasConflict: messages.length > 0,
    messages,
    lecturerConflict,
    coLecturerConflict,
    classroomConflict,
    capacityWarning,
  };
}

export interface HallSlotAvailability {
  classroom: Classroom;
  status: 'Available' | 'Occupied' | 'Maintenance' | 'Virtual';
  occupyingSchedule?: ScheduleDoc;
  totalSeats: number;
  occupiedSeats: number;
  availableSeats: number;
  utilizationPct: number;
  isOverCapacity: boolean;
}

export function getHallAvailabilityForWindow(
  classrooms: Classroom[],
  schedules: ScheduleDoc[],
  date: string,
  startTime: string,
  endTime: string
): HallSlotAvailability[] {
  const active =
    date && startTime && endTime
      ? schedules.filter(
          (s) =>
            s.scheduleDate === date &&
            isActiveSchedule(s) &&
            timesOverlap(s.startTime, s.endTime, startTime, endTime)
        )
      : [];

  return classrooms.map((classroom) => {
    if (classroom.status === 'Maintenance') {
      return {
        classroom,
        status: 'Maintenance',
        totalSeats: classroom.capacity,
        occupiedSeats: 0,
        availableSeats: 0,
        utilizationPct: 0,
        isOverCapacity: false,
      };
    }

    const occ = active.find((s) => s.classroomId === classroom.facilityId);
    if (classroom.isVirtual) {
      return {
        classroom,
        status: occ ? 'Occupied' : 'Virtual',
        occupyingSchedule: occ,
        totalSeats: classroom.capacity,
        occupiedSeats: occ ? occ.enrolledStudents : 0,
        availableSeats: Math.max(0, classroom.capacity - (occ ? occ.enrolledStudents : 0)),
        utilizationPct:
          occ && classroom.capacity > 0
            ? Math.min(100, Math.round((occ.enrolledStudents / classroom.capacity) * 100))
            : 0,
        isOverCapacity: false,
      };
    }

    if (occ) {
      const occupiedSeats = occ.enrolledStudents;
      const availableSeats = Math.max(0, classroom.capacity - occupiedSeats);
      return {
        classroom,
        status: 'Occupied',
        occupyingSchedule: occ,
        totalSeats: classroom.capacity,
        occupiedSeats,
        availableSeats,
        utilizationPct: classroom.capacity > 0 ? Math.round((occupiedSeats / classroom.capacity) * 100) : 0,
        isOverCapacity: occupiedSeats > classroom.capacity,
      };
    }

    return {
      classroom,
      status: 'Available',
      totalSeats: classroom.capacity,
      occupiedSeats: 0,
      availableSeats: classroom.capacity,
      utilizationPct: 0,
      isOverCapacity: false,
    };
  });
}

export function getHallAvailabilityForSlot(
  classrooms: Classroom[],
  schedules: ScheduleDoc[],
  date: string,
  timeSlotIds: string[]
): HallSlotAvailability[] {
  const { startTime, endTime } = getSlotWindow(timeSlotIds);
  return getHallAvailabilityForWindow(classrooms, schedules, date, startTime, endTime);
}

export interface LecturerWorkload {
  monthLabel: string;
  totalHours: number;
  normHours: number;
  gapHours: number;
  percentage: number;
  sessionCount: number;
  targetMet: boolean;
  recentSubjects: string[];
}

export function calculateLecturerMonthlyWorkload(
  lecturerId: string,
  dateStr: string,
  schedules: ScheduleDoc[],
  excludeId?: string,
  lecturersList?: Lecturer[]
): LecturerWorkload {
  const source = lecturersList ?? BCAS_LECTURERS;
  const lec = source.find((l) => l.id === lecturerId);
  const dt = dateStr ? parseLocalDate(dateStr) : new Date();
  const month = dt.getMonth() + 1;
  const year = dt.getFullYear();
  const monthLabel = dt.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

  const matching = schedules.filter(
    (s) =>
      s.id !== excludeId &&
      isActiveSchedule(s) &&
      (s.lecturerId === lecturerId || s.coLecturerId === lecturerId) &&
      s.scheduleMonth === month &&
      s.scheduleYear === year
  );

  const totalHours = matching.reduce((sum, s) => sum + s.totalHours, 0);
  const normHours = lec?.normHours ?? 80;
  const gapHours = totalHours - normHours;
  const percentage = normHours > 0 ? Math.round((totalHours / normHours) * 100) : 0;

  const recentSet = new Set<string>();
  schedules
    .filter((s) => (s.lecturerId === lecturerId || s.coLecturerId === lecturerId) && s.subjectLabel)
    .sort((a, b) => b.scheduleDate.localeCompare(a.scheduleDate))
    .forEach((s) => {
      if (recentSet.size < 5) recentSet.add(s.subjectLabel);
    });

  return {
    monthLabel,
    totalHours,
    normHours,
    gapHours,
    percentage,
    sessionCount: matching.length,
    targetMet: totalHours >= normHours,
    recentSubjects: Array.from(recentSet),
  };
}

export function suggestFreeHallsForSlot(
  classrooms: Classroom[],
  schedules: ScheduleDoc[],
  date: string,
  timeSlotIds: string[],
  minSeats: number,
  department?: string,
  excludeId?: string
): Classroom[] {
  const { startTime, endTime } = getSlotWindow(timeSlotIds);
  const busyRoomIds = new Set(
    schedules
      .filter(
        (s) =>
          s.id !== excludeId &&
          s.scheduleDate === date &&
          isActiveSchedule(s) &&
          s.classroomId &&
          timesOverlap(s.startTime, s.endTime, startTime, endTime)
      )
      .map((s) => s.classroomId)
  );

  const preferredCat = department ? getDepartmentPreferredRoomCategory(department) : 'Any';

  return classrooms
    .filter((c) => !c.isVirtual && c.status === 'Active' && !busyRoomIds.has(c.facilityId) && c.capacity >= minSeats)
    .sort((a, b) => {
      const aPref = preferredCat !== 'Any' && a.category === preferredCat ? 0 : 1;
      const bPref = preferredCat !== 'Any' && b.category === preferredCat ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      return a.capacity - b.capacity;
    });
}

function getConsecutiveSlotWindowsForDay(
  dayName: string,
  durationSlots: number,
  period: AutoScheduleRequest['preferredPeriod']
): TimeSlot[][] {
  const daySlots = getSlotsForDayName(dayName);
  const cappedDur = Math.max(1, Math.min(daySlots.length, durationSlots));
  const windows: TimeSlot[][] = [];
  for (let i = 0; i <= daySlots.length - cappedDur; i++) {
    const slice = daySlots.slice(i, i + cappedDur);
    if (period !== 'Any' && slice[0].period !== period) continue;
    windows.push(slice);
  }
  if (windows.length === 0 && period !== 'Any') {
    for (let i = 0; i <= daySlots.length - cappedDur; i++) {
      windows.push(daySlots.slice(i, i + cappedDur));
    }
  }
  return windows;
}

export function runAutoScheduler(params: {
  requests: AutoScheduleRequest[];
  startDate: string;
  existingSchedules: ScheduleDoc[];
  classrooms: Classroom[];
  lecturers?: Lecturer[];
}): { placements: AutoSchedulePlacement[]; unplaced: AutoScheduleUnplaced[] } {
  const { requests, startDate, existingSchedules, classrooms, lecturers } = params;
  const staffPool = lecturers ?? BCAS_LECTURERS;
  const placements: AutoSchedulePlacement[] = [];
  const unplaced: AutoScheduleUnplaced[] = [];

  interface Booking {
    date: string;
    startTime: string;
    endTime: string;
    lecturerId: string;
    coLecturerId: string;
    classroomId: string;
  }

  const ledger: Booking[] = existingSchedules
    .filter(isActiveSchedule)
    .map((s) => ({
      date: s.scheduleDate,
      startTime: s.startTime,
      endTime: s.endTime,
      lecturerId: s.lecturerId,
      coLecturerId: s.coLecturerId,
      classroomId: s.classroomId,
    }));

  const isFree = (
    date: string,
    startTime: string,
    endTime: string,
    lecturerId: string,
    coLecturerId: string,
    classroomId: string
  ): boolean => {
    return !ledger.some((b) => {
      if (b.date !== date) return false;
      if (!timesOverlap(b.startTime, b.endTime, startTime, endTime)) return false;
      if (lecturerId && (b.lecturerId === lecturerId || b.coLecturerId === lecturerId)) return true;
      if (coLecturerId && (b.lecturerId === coLecturerId || b.coLecturerId === coLecturerId)) return true;
      if (classroomId && b.classroomId === classroomId) return true;
      return false;
    });
  };

  const sortedRequests = [...requests].sort((a, b) => {
    const aSpec = a.preferredCategory !== 'Any' ? 0 : 1;
    const bSpec = b.preferredCategory !== 'Any' ? 0 : 1;
    if (aSpec !== bSpec) return aSpec - bSpec;
    if (b.enrolledStudents !== a.enrolledStudents) return b.enrolledStudents - a.enrolledStudents;
    return b.durationSlots - a.durationSlots;
  });

  const weekStart = getWeekStartMonday(startDate);
  const baseDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  for (const req of sortedRequests) {
    const lec = staffPool.find((l) => l.id === req.lecturerId);
    const coLec = req.coLecturerId ? staffPool.find((l) => l.id === req.coLecturerId) : undefined;
    if (!lec) {
      unplaced.push({
        requestId: req.id,
        subjectLabel: req.subjectLabel,
        batchName: req.batchName,
        lecturerName: 'Unknown lecturer',
        dateHint: startDate,
        reason: 'Selected lecturer was not found in directory.',
      });
      continue;
    }

    const allowedDays = req.preferredDays.length > 0 ? req.preferredDays : [...DAYS_OF_WEEK.slice(0, 5)];
    const candidateBaseDates = baseDates
      .filter((d) => allowedDays.includes(getDayName(d)))
      .sort((a, b) => {
        const aAfter = a >= startDate ? 0 : 1;
        const bAfter = b >= startDate ? 0 : 1;
        if (aAfter !== bAfter) return aAfter - bAfter;
        return a.localeCompare(b);
      });

    const repeatWeeks = Math.max(1, Math.min(24, req.repeatWeeks || 1));
    const deptPrefCat = getDepartmentPreferredRoomCategory(lec.department);

    const candidateRooms: Classroom[] =
      req.classType === 'Online'
        ? [
            classrooms.find((c) => c.facilityId === 'CR-033') ?? {
              facilityId: '',
              name: 'Online (Virtual)',
              category: 'Virtual / Remote Work',
              defaultCapacity: 200,
              capacityIsSpecified: false,
              isVirtual: true,
              capacity: 200,
              status: 'Active',
              equipmentNote: '',
              hasCustomSetting: false,
            },
          ]
        : classrooms
            .filter((c) => !c.isVirtual && c.status === 'Active' && c.capacity >= req.enrolledStudents)
            .sort((a, b) => {
              const aMatch =
                req.preferredCategory !== 'Any'
                  ? a.category === req.preferredCategory
                    ? 0
                    : 1
                  : deptPrefCat !== 'Any' && a.category === deptPrefCat
                    ? 0
                    : 1;
              const bMatch =
                req.preferredCategory !== 'Any'
                  ? b.category === req.preferredCategory
                    ? 0
                    : 1
                  : deptPrefCat !== 'Any' && b.category === deptPrefCat
                    ? 0
                    : 1;
              if (aMatch !== bMatch) return aMatch - bMatch;
              const aInst =
                a.category === 'Auditorium & Institutional Facilities' && a.facilityId !== 'CR-024' ? 1 : 0;
              const bInst =
                b.category === 'Auditorium & Institutional Facilities' && b.facilityId !== 'CR-024' ? 1 : 0;
              if (aInst !== bInst) return aInst - bInst;
              return a.capacity - b.capacity;
            });

    if (req.classType !== 'Online' && candidateRooms.length === 0) {
      unplaced.push({
        requestId: req.id,
        subjectLabel: req.subjectLabel,
        batchName: req.batchName,
        lecturerName: lec.name,
        dateHint: startDate,
        reason: `No active lecture hall has capacity for ${req.enrolledStudents} students.`,
      });
      continue;
    }

    let placed = false;
    const seriesId = repeatWeeks > 1 ? `auto_${Date.now().toString(36)}_${req.id.slice(0, 6)}` : '';

    outer: for (const baseDate of candidateBaseDates) {
      const targetDayName = getDayName(baseDate);
      const slotWindows = getConsecutiveSlotWindowsForDay(
        targetDayName,
        req.durationSlots,
        req.preferredPeriod
      );
      const targetDates = Array.from({ length: repeatWeeks }, (_, w) => offsetWeeks(baseDate, w));

      for (const windowSlots of slotWindows) {
        const startTime = windowSlots[0].startTime;
        const endTime = windowSlots[windowSlots.length - 1].endTime;
        const timeSlotIds = windowSlots.map((s) => s.id);
        const totalHours = windowSlots.reduce((sum, s) => sum + s.durationHrs, 0);

        for (const room of candidateRooms) {
          const allWeeksFree = targetDates.every((d) =>
            isFree(d, startTime, endTime, lec.id, req.coLecturerId, room.isVirtual ? '' : room.facilityId)
          );
          if (allWeeksFree) {
            for (const d of targetDates) {
              ledger.push({
                date: d,
                startTime,
                endTime,
                lecturerId: lec.id,
                coLecturerId: req.coLecturerId,
                classroomId: room.isVirtual ? '' : room.facilityId,
              });
              placements.push({
                requestId: req.id,
                subjectLabel: req.subjectLabel,
                batchName: req.batchName,
                lecturerId: lec.id,
                lecturerName: lec.name,
                coLecturerId: req.coLecturerId,
                coLecturerName: coLec?.name ?? '',
                department: lec.department,
                classType: req.classType,
                scheduleDate: d,
                dayName: targetDayName,
                timeSlotIds,
                startTime,
                endTime,
                totalHours,
                classroomId: room.facilityId,
                classroomName: room.name,
                hallCapacity: room.capacity,
                enrolledStudents: req.enrolledStudents,
                availableSeats: Math.max(0, room.capacity - req.enrolledStudents),
                seriesId,
                notes: req.notes,
              });
            }
            placed = true;
            break outer;
          }
        }
      }
    }

    if (!placed) {
      unplaced.push({
        requestId: req.id,
        subjectLabel: req.subjectLabel,
        batchName: req.batchName,
        lecturerName: lec.name,
        dateHint: startDate,
        reason: `No conflict-free slot & hall (${req.enrolledStudents}+ seats) found across ${repeatWeeks} week${repeatWeeks > 1 ? 's' : ''} on ${allowedDays.join(', ')}.`,
      });
    }
  }

  return { placements, unplaced };
}

// ============================================================
// Month / Next-Month Availability Finder
// ============================================================

export type MonthDayFilter =
  | 'Weekday'
  | 'Saturday'
  | 'Sunday'
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday';

export interface MonthlyHallAvailability {
  classroom: Classroom;
  status: 'Available' | 'Partial' | 'Occupied' | 'Maintenance' | 'Virtual';
  totalDates: number;
  freeDates: string[];
  bookedDates: Array<{ date: string; schedule: ScheduleDoc }>;
  availabilityPct: number;
  peakOccupiedSeats: number;
  nextFreeDate: string | null;
}

export function getMonthISOOffset(monthOffset = 1): string {
  const now = new Date();
  const dt = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabel(monthISO: string): string {
  if (!monthISO || !/^\d{4}-\d{2}$/.test(monthISO)) return monthISO;
  const [y, m] = monthISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, 1);
  return dt.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function getDatesInMonthForFilter(monthISO: string, dayFilter: MonthDayFilter): string[] {
  if (!monthISO || !/^\d{4}-\d{2}$/.test(monthISO)) return [];
  const [y, m] = monthISO.split('-').map(Number);
  const year = y;
  const monthIdx = (m || 1) - 1;
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const dates: string[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIdx, d);
    const dayIdx = dt.getDay(); // 0=Sun..6=Sat
    const dayName = dt.toLocaleDateString('en-US', { weekday: 'long' });
    const matches =
      dayFilter === 'Weekday'
        ? dayIdx >= 1 && dayIdx <= 5
        : dayFilter === 'Saturday'
          ? dayIdx === 6
          : dayFilter === 'Sunday'
            ? dayIdx === 0
            : dayName === dayFilter;
    if (matches) {
      dates.push(`${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
  }
  return dates;
}

export function getMonthlyHallAvailability(
  classrooms: Classroom[],
  schedules: ScheduleDoc[],
  monthISO: string,
  dayFilter: MonthDayFilter,
  slotId: string
): { dates: string[]; startTime: string; endTime: string; rows: MonthlyHallAvailability[] } {
  const dates = getDatesInMonthForFilter(monthISO, dayFilter);
  const { startTime, endTime } = getSlotWindow([slotId]);
  const dateSet = new Set(dates);

  const relevantActive =
    dates.length > 0 && startTime && endTime
      ? schedules.filter(
          (s) =>
            dateSet.has(s.scheduleDate) &&
            isActiveSchedule(s) &&
            timesOverlap(s.startTime, s.endTime, startTime, endTime)
        )
      : [];

  const rows: MonthlyHallAvailability[] = classrooms.map((classroom) => {
    if (classroom.status === 'Maintenance') {
      return {
        classroom,
        status: 'Maintenance',
        totalDates: dates.length,
        freeDates: [],
        bookedDates: [],
        availabilityPct: 0,
        peakOccupiedSeats: 0,
        nextFreeDate: null,
      };
    }

    const freeDates: string[] = [];
    const bookedDates: Array<{ date: string; schedule: ScheduleDoc }> = [];
    let peakOccupiedSeats = 0;

    for (const date of dates) {
      const occ = relevantActive.find(
        (s) => s.scheduleDate === date && s.classroomId === classroom.facilityId
      );
      if (occ) {
        bookedDates.push({ date, schedule: occ });
        if (occ.enrolledStudents > peakOccupiedSeats) peakOccupiedSeats = occ.enrolledStudents;
      } else {
        freeDates.push(date);
      }
    }

    const availabilityPct =
      dates.length > 0 ? Math.round((freeDates.length / dates.length) * 100) : 0;

    if (classroom.isVirtual) {
      return {
        classroom,
        status: bookedDates.length === dates.length && dates.length > 0 ? 'Occupied' : 'Virtual',
        totalDates: dates.length,
        freeDates,
        bookedDates,
        availabilityPct,
        peakOccupiedSeats,
        nextFreeDate: freeDates[0] ?? null,
      };
    }

    const status: MonthlyHallAvailability['status'] =
      freeDates.length === dates.length
        ? 'Available'
        : freeDates.length === 0
          ? 'Occupied'
          : 'Partial';

    return {
      classroom,
      status,
      totalDates: dates.length,
      freeDates,
      bookedDates,
      availabilityPct,
      peakOccupiedSeats,
      nextFreeDate: freeDates[0] ?? null,
    };
  });

  return { dates, startTime, endTime, rows };
}

