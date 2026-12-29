import { Lecturer } from '../types';

export type WeekDayName =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export interface ShiftWindow {
  start: string; // 24-hour HH:MM
  end: string; // 24-hour HH:MM
}

export interface LecturerRoster {
  lecturerId?: string; // Exact BCAS_LECTURERS id when matched
  fullName: string; // Official full name from roster sheet
  shifts: Partial<Record<WeekDayName, ShiftWindow>>;
}

export const ORDERED_WEEK_DAYS: WeekDayName[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function buildUniformShifts(
  days: WeekDayName[],
  start: string,
  end: string
): Partial<Record<WeekDayName, ShiftWindow>> {
  const map: Partial<Record<WeekDayName, ShiftWindow>> = {};
  for (const d of days) {
    map[d] = { start, end };
  }
  return map;
}

const MON_FRI: WeekDayName[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const WED_SUN: WeekDayName[] = ['Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MON_TUE_WED_SAT_SUN: WeekDayName[] = ['Monday', 'Tuesday', 'Wednesday', 'Saturday', 'Sunday'];
const MON_TUE_WED_THU_SAT: WeekDayName[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday'];
const MON_WED_THU_SAT_SUN: WeekDayName[] = ['Monday', 'Wednesday', 'Thursday', 'Saturday', 'Sunday'];
const MON_WED_THU_FRI_SUN: WeekDayName[] = ['Monday', 'Wednesday', 'Thursday', 'Friday', 'Sunday'];
const MON_THU_FRI_SAT_SUN: WeekDayName[] = ['Monday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TUE_WED_THU_SAT_SUN: WeekDayName[] = ['Tuesday', 'Wednesday', 'Thursday', 'Saturday', 'Sunday'];
const TUE_WED_FRI_SAT_SUN: WeekDayName[] = ['Tuesday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'];
const MON_WED_FRI_SAT_SUN: WeekDayName[] = ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Official BCAS Lecturer Working-Day Rosters (46 unique staff / 47 roster rules).
 * Any day omitted from `shifts` is treated as an OFF / non-working day.
 */
export const LECTURER_ROSTERS: LecturerRoster[] = [
  { lecturerId: 'LEC0006', fullName: 'Tuan Anis Saboordeen', shifts: buildUniformShifts(MON_TUE_WED_THU_SAT, '08:30', '17:30') },
  { lecturerId: 'LEC0003', fullName: 'Ramesh Dammika Dayananda', shifts: buildUniformShifts(['Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday'], '08:30', '17:30') },
  { lecturerId: 'LEC0069', fullName: 'Seyed Shakir Moulana', shifts: buildUniformShifts(MON_TUE_WED_THU_SAT, '08:30', '17:30') },
  { lecturerId: 'LEC0028', fullName: 'Kalawila Pathirage Dulani Ruwanika', shifts: buildUniformShifts(MON_FRI, '08:30', '17:30') },
  { lecturerId: 'LEC0008', fullName: 'Bamunu Arachchilage Padmika Menu Chamodya', shifts: buildUniformShifts(MON_FRI, '08:00', '17:00') },
  { lecturerId: 'LEC0027', fullName: 'Nabadawa Vithanage Piyumika Anjali', shifts: buildUniformShifts(MON_FRI, '08:30', '17:30') },
  { lecturerId: 'LEC0044', fullName: 'Pranawan Viswanathan', shifts: buildUniformShifts(['Monday', 'Tuesday', 'Friday', 'Saturday', 'Sunday'], '08:30', '17:30') },
  { lecturerId: 'LEC0026', fullName: 'Samitha Ranasinghe', shifts: buildUniformShifts(MON_FRI, '08:30', '17:30') },
  { lecturerId: 'LEC0047', fullName: 'Chinthaka Weediyage', shifts: buildUniformShifts(MON_FRI, '09:00', '18:00') },
  { lecturerId: 'LEC0007', fullName: 'Pramodi Thilakarathne', shifts: buildUniformShifts(MON_TUE_WED_SAT_SUN, '08:30', '17:30') },
  { lecturerId: 'LEC0005', fullName: 'Tharinda Kaushalya', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0042', fullName: 'Rashmi Balamana', shifts: buildUniformShifts(WED_SUN, '09:00', '18:00') },
  { lecturerId: 'LEC0009', fullName: 'Ayeshwery Samarakoon', shifts: buildUniformShifts(MON_THU_FRI_SAT_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0002', fullName: 'Ravindu Udith Ishara', shifts: buildUniformShifts(MON_TUE_WED_SAT_SUN, '08:30', '17:30') },
  { lecturerId: 'LEC0010', fullName: 'Sandali Bhagya', shifts: buildUniformShifts(MON_WED_THU_SAT_SUN, '08:30', '17:30') },
  { lecturerId: 'LEC0070', fullName: 'Fathima Shazna', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0046', fullName: 'Disara Venuri', shifts: buildUniformShifts(MON_WED_THU_SAT_SUN, '08:30', '17:30') },
  { lecturerId: 'LEC0012', fullName: 'Nadeesha Hansani Dasanayaka', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0049', fullName: 'Chanuki Anjana', shifts: buildUniformShifts(MON_TUE_WED_SAT_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0054', fullName: 'Semini Guruge', shifts: buildUniformShifts(MON_WED_THU_FRI_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0013', fullName: 'Maleesha Gunasekera', shifts: buildUniformShifts(MON_TUE_WED_SAT_SUN, '08:30', '17:30') },
  { lecturerId: 'LEC0068', fullName: 'Chavika Hansini', shifts: buildUniformShifts(['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], '08:00', '17:00') },
  { lecturerId: 'LEC0017', fullName: 'Jadharshny Sivapragasam', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0058', fullName: 'Alokani Munasinghe', shifts: buildUniformShifts(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Sunday'], '08:00', '17:00') },
  { lecturerId: 'LEC0065', fullName: 'Indrachapa Jayasundera', shifts: buildUniformShifts(TUE_WED_FRI_SAT_SUN, '08:30', '17:30') },
  {
    lecturerId: 'LEC0031',
    fullName: 'Kithsiri Kumara',
    shifts: {
      Monday: { start: '08:30', end: '17:30' },
      Tuesday: { start: '08:30', end: '15:00' },
      Wednesday: { start: '08:30', end: '15:00' },
      Thursday: { start: '08:30', end: '15:00' },
      Friday: { start: '08:30', end: '17:30' },
    },
  },
  { lecturerId: 'LEC0032', fullName: 'Rushmika Ebenezer', shifts: buildUniformShifts(MON_THU_FRI_SAT_SUN, '08:30', '17:30') },
  { lecturerId: 'LEC0048', fullName: 'Nayomi Hansika', shifts: buildUniformShifts(MON_WED_FRI_SAT_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0014', fullName: 'Uvindya Jayasundara', shifts: buildUniformShifts(TUE_WED_THU_SAT_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0071', fullName: 'Hiruni Minoli', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0103', fullName: 'Bhagya Bhavini', shifts: buildUniformShifts(MON_TUE_WED_SAT_SUN, '08:30', '17:30') },
  { lecturerId: 'LEC0077', fullName: 'Ayesha Shashikala', shifts: buildUniformShifts(MON_TUE_WED_SAT_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0092', fullName: 'Shani Thissera', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0107', fullName: 'Mohanaranjini Raveendran', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0105', fullName: 'Hasara Nandasena', shifts: buildUniformShifts(TUE_WED_THU_SAT_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0093', fullName: 'Harsha Lakmal', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0101', fullName: 'Niluni Thenuwara', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC0104', fullName: 'Chethana Dabare', shifts: buildUniformShifts(['Monday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], '08:30', '17:30') },
  { lecturerId: 'LEC134', fullName: 'Tharushika Dilini', shifts: buildUniformShifts(TUE_WED_FRI_SAT_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC137', fullName: 'Dinesh Wehigaldeniya', shifts: buildUniformShifts(MON_WED_THU_FRI_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC133', fullName: 'Fathima Safroon', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  // Custom-lecturer fallback entries (matched by exact/normalized name if added in Firestore)
  { fullName: 'Dilantha Senarathna', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { lecturerId: 'LEC145', fullName: 'Kaushani Dewmini', shifts: buildUniformShifts(MON_WED_FRI_SAT_SUN, '08:00', '17:00') },
  { fullName: 'Umesha Rangani', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
  { fullName: 'Dinithi Dilshani', shifts: buildUniformShifts(MON_TUE_WED_SAT_SUN, '08:00', '17:00') },
  { fullName: 'Anjali Rathnayake', shifts: buildUniformShifts(WED_SUN, '08:00', '17:00') },
];

const ROSTER_BY_ID = new Map<string, LecturerRoster>();
for (const r of LECTURER_ROSTERS) {
  if (r.lecturerId) {
    ROSTER_BY_ID.set(r.lecturerId.toUpperCase(), r);
  }
}

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|miss|prof|rev|chef)\.?\s*/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getLecturerRoster(lecturer: Pick<Lecturer, 'id' | 'name'>): LecturerRoster | null {
  const byId = ROSTER_BY_ID.get((lecturer.id || '').toUpperCase());
  if (byId) return byId;

  // Fallback for custom lecturers added via Firestore: match strictly against unassigned roster entries
  const clean = normalizeName(lecturer.name || '');
  if (!clean) return null;
  const tokens = clean.split(' ').filter((t) => t.length >= 3);

  for (const r of LECTURER_ROSTERS) {
    if (r.lecturerId) continue; // Already reserved for a specific BCAS directory ID
    const fullNorm = normalizeName(r.fullName);
    if (fullNorm === clean) return r;
    const fullTokens = fullNorm.split(' ');
    // Require first + last name match or unique exact multi-token match
    if (tokens.length >= 2 && tokens.every((t) => fullTokens.includes(t))) {
      return r;
    }
    if (
      tokens.length === 1 &&
      fullTokens[0] === tokens[0] &&
      !LECTURER_ROSTERS.some(
        (other) => other !== r && normalizeName(other.fullName).split(' ').includes(tokens[0])
      )
    ) {
      return r;
    }
  }

  return null;
}

export function getRosterDayShift(
  roster: LecturerRoster | null,
  dayName: string
): ShiftWindow | null {
  if (!roster) return null;
  return roster.shifts[dayName as WeekDayName] ?? null;
}

export function getWorkingDaysList(roster: LecturerRoster): WeekDayName[] {
  return ORDERED_WEEK_DAYS.filter((d) => Boolean(roster.shifts[d]));
}

export function getOffDaysList(roster: LecturerRoster): WeekDayName[] {
  return ORDERED_WEEK_DAYS.filter((d) => !roster.shifts[d]);
}

export function shortDayName(day: WeekDayName): string {
  return day.slice(0, 3);
}

/**
 * Groups identical shift windows for compact display (e.g., "Mon, Fri: 08:30–17:30 · Tue, Wed, Thu: 08:30–15:00").
 */
export function formatRosterShiftSummary(roster: LecturerRoster): string {
  const byWindow = new Map<string, WeekDayName[]>();
  for (const d of ORDERED_WEEK_DAYS) {
    const win = roster.shifts[d];
    if (!win) continue;
    const key = `${win.start}–${win.end}`;
    const arr = byWindow.get(key) ?? [];
    arr.push(d);
    byWindow.set(key, arr);
  }
  return Array.from(byWindow.entries())
    .map(([range, days]) => `${days.map(shortDayName).join(', ')} (${range})`)
    .join(' · ');
}

export type SlotShiftStatus = 'no-roster' | 'off-day' | 'in-shift' | 'partial' | 'outside-shift';

export function evaluateSlotAgainstShift(
  slotStart: string,
  slotEnd: string,
  roster: LecturerRoster | null,
  dayName: string
): { status: SlotShiftStatus; shift: ShiftWindow | null; note?: string } {
  if (!roster) return { status: 'no-roster', shift: null };
  const shift = getRosterDayShift(roster, dayName);
  if (!shift) {
    return { status: 'off-day', shift: null, note: 'Off day' };
  }
  if (slotEnd <= shift.start || slotStart >= shift.end) {
    return {
      status: 'outside-shift',
      shift,
      note: `Outside shift (${shift.start}–${shift.end})`,
    };
  }
  if (slotStart < shift.start) {
    return {
      status: 'partial',
      shift,
      note: `Starts ${shift.start}`,
    };
  }
  if (slotEnd > shift.end) {
    return {
      status: 'partial',
      shift,
      note: `Ends ${shift.end}`,
    };
  }
  return { status: 'in-shift', shift };
}
