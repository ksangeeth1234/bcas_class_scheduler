import * as XLSX from 'xlsx';
import { getDepartmentTone } from '../data/bcasDirectory';
import { Lecturer, ScheduleDoc } from '../types';

export type UtilizationMode = 'monthly' | 'ytd' | 'annual';
export type UtilizationHoursBasis = 'active' | 'completed';

export const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface InternalLecturerUtilization {
  lecturer: Lecturer;
  department: string;
  monthlyNorm: number;
  targetNorm: number; // monthlyNorm (monthly), monthlyNorm * month (ytd), monthlyNorm * 12 (annual)
  hours: number; // selected mode hours
  completedHours: number; // completed-only hours in selected mode
  sessions: number;
  currentMonthHours: number;
  prevMonthHours: number;
  momDelta: number;
  ytdHours: number;
  ytdNorm: number;
  ytdAchieved: boolean;
  annualHours: number;
  annualNorm: number;
  annualAchieved: boolean;
  monthlyBreakdown: number[]; // length 12, index 0 = Jan .. 11 = Dec
  variance: number; // hours - targetNorm
  utilizationPct: number; // 0..N
  achieved: boolean; // hours >= targetNorm
}

export interface DepartmentUtilizationSummary {
  department: string;
  colorHex: string;
  lecturerCount: number;
  achievedCount: number;
  belowNormCount: number;
  targetNormTotal: number;
  totalHours: number; // active mode hours
  completedHours: number;
  currentMonthHours: number;
  prevMonthHours: number;
  momDelta: number;
  momPctChange: number | null; // null if prevMonthHours === 0
  monthlyBreakdown: number[]; // 12 months sum for department
  annualTotalHours: number;
  annualNormTotal: number;
  utilizationPct: number;
  lecturers: InternalLecturerUtilization[];
}

export interface UtilizationReportData {
  year: number;
  month: number; // 1..12
  prevYear: number;
  prevMonth: number; // 1..12
  mode: UtilizationMode;
  hoursBasis: UtilizationHoursBasis;
  lecturers: InternalLecturerUtilization[];
  achievedLecturers: InternalLecturerUtilization[];
  belowNormLecturers: InternalLecturerUtilization[];
  departments: DepartmentUtilizationSummary[];
  totals: {
    lecturerCount: number;
    achievedCount: number;
    belowNormCount: number;
    achievedPct: number;
    targetNormTotal: number;
    totalHours: number;
    completedHours: number;
    currentMonthHours: number;
    prevMonthHours: number;
    momDelta: number;
    momPctChange: number | null;
    utilizationPct: number;
    monthlyTotals: number[]; // 12 months total across all internal lecturers
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function safeSheetText(val: unknown): string {
  const s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
}

function getPreviousMonthYear(year: number, month: number): { prevYear: number; prevMonth: number } {
  if (month <= 1) return { prevYear: year - 1, prevMonth: 12 };
  return { prevYear: year, prevMonth: month - 1 };
}

function sortDepartments(a: string, b: string): number {
  if (a === 'Unassigned' && b !== 'Unassigned') return 1;
  if (b === 'Unassigned' && a !== 'Unassigned') return -1;
  return a.localeCompare(b);
}

export function getAvailableYears(schedules: ScheduleDoc[]): number[] {
  const nowYear = new Date().getFullYear();
  const years = new Set<number>([nowYear, nowYear - 1, nowYear + 1]);
  for (const s of schedules) {
    if (s.scheduleYear >= 2020 && s.scheduleYear <= 2035) {
      years.add(s.scheduleYear);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

export function computeUtilizationReport(params: {
  schedules: ScheduleDoc[];
  lecturers: Lecturer[];
  year: number;
  month: number; // 1..12
  mode: UtilizationMode;
  hoursBasis: UtilizationHoursBasis;
  departmentFilter?: string;
}): UtilizationReportData {
  const { schedules, lecturers, year, month, mode, hoursBasis, departmentFilter } = params;
  const { prevYear, prevMonth } = getPreviousMonthYear(year, month);

  // Strictly INTERNAL active lecturers only
  const internalLecturers = lecturers.filter((l) => {
    if (l.facultyType !== 'Internal') return false;
    if (l.status === 'Inactive') return false;
    if (departmentFilter && departmentFilter !== 'All' && l.department !== departmentFilter) {
      return false;
    }
    return true;
  });

  // Pre-aggregate schedule hours per lecturer ID so calculation stays O(S + L)
  interface LecBucket {
    monthHours: number[]; // selected year active/basis hours (0..11)
    monthCompleted: number[]; // selected year completed hours (0..11)
    monthSessions: number[]; // selected year session counts (0..11)
    prevMonthHours: number; // prevMonth/prevYear basis hours
  }

  const buckets = new Map<string, LecBucket>();
  const getBucket = (id: string): LecBucket => {
    let b = buckets.get(id);
    if (!b) {
      b = {
        monthHours: new Array(12).fill(0),
        monthCompleted: new Array(12).fill(0),
        monthSessions: new Array(12).fill(0),
        prevMonthHours: 0,
      };
      buckets.set(id, b);
    }
    return b;
  };

  for (const s of schedules) {
    if (s.status === 'Cancelled' || s.status === 'Rescheduled') continue;
    const isCompleted = s.status === 'Completed';
    if (hoursBasis === 'completed' && !isCompleted) continue;

    const hrs = Number(s.totalHours) || 0;
    if (hrs <= 0) continue;

    // Parse year/month reliably from scheduleDate if present
    let sy = s.scheduleYear;
    let sm = s.scheduleMonth;
    if (/^\d{4}-\d{2}-\d{2}/.test(s.scheduleDate)) {
      sy = Number(s.scheduleDate.slice(0, 4));
      sm = Number(s.scheduleDate.slice(5, 7));
    }

    const ids: string[] = [];
    if (s.lecturerId) ids.push(s.lecturerId);
    if (s.coLecturerId && s.coLecturerId !== s.lecturerId) ids.push(s.coLecturerId);

    for (const id of ids) {
      const b = getBucket(id);
      if (sy === year && sm >= 1 && sm <= 12) {
        const idx = sm - 1;
        b.monthHours[idx] += hrs;
        b.monthSessions[idx] += 1;
        if (isCompleted) b.monthCompleted[idx] += hrs;
      }
      if (sy === prevYear && sm === prevMonth) {
        b.prevMonthHours += hrs;
      }
    }
  }

  const rows: InternalLecturerUtilization[] = internalLecturers.map((lec) => {
    const b = buckets.get(lec.id);
    const monthlyBreakdown = (b ? b.monthHours : new Array(12).fill(0)).map(round1);
    const monthlyCompleted = b ? b.monthCompleted : new Array(12).fill(0);
    const monthlySessions = b ? b.monthSessions : new Array(12).fill(0);

    const monthlyNorm = Math.max(0, Number(lec.normHours) || 0);
    const currentMonthHours = round1(monthlyBreakdown[month - 1] ?? 0);
    const prevMonthHours = round1(b?.prevMonthHours ?? 0);
    const momDelta = round1(currentMonthHours - prevMonthHours);

    let ytdHoursRaw = 0;
    let ytdCompletedRaw = 0;
    let ytdSessions = 0;
    for (let i = 0; i < month; i++) {
      ytdHoursRaw += b?.monthHours[i] ?? 0;
      ytdCompletedRaw += monthlyCompleted[i] ?? 0;
      ytdSessions += monthlySessions[i] ?? 0;
    }
    const ytdHours = round1(ytdHoursRaw);
    const ytdNorm = round1(monthlyNorm * month);
    const ytdAchieved = ytdHours >= ytdNorm;

    const annualHours = round1((b?.monthHours ?? []).reduce((acc, v) => acc + v, 0));
    const annualCompleted = round1(monthlyCompleted.reduce((acc, v) => acc + v, 0));
    const annualSessions = monthlySessions.reduce((acc, v) => acc + v, 0);
    const annualNorm = round1(monthlyNorm * 12);
    const annualAchieved = annualHours >= annualNorm;

    let hours = currentMonthHours;
    let completedHours = round1(monthlyCompleted[month - 1] ?? 0);
    let sessions = monthlySessions[month - 1] ?? 0;
    let targetNorm = monthlyNorm;

    if (mode === 'ytd') {
      hours = ytdHours;
      completedHours = round1(ytdCompletedRaw);
      sessions = ytdSessions;
      targetNorm = ytdNorm;
    } else if (mode === 'annual') {
      hours = annualHours;
      completedHours = annualCompleted;
      sessions = annualSessions;
      targetNorm = annualNorm;
    }

    const variance = round1(hours - targetNorm);
    const utilizationPct = targetNorm > 0 ? round1((hours / targetNorm) * 100) : hours > 0 ? 100 : 0;
    const achieved = hours >= targetNorm;

    return {
      lecturer: lec,
      department: lec.department || 'Unassigned',
      monthlyNorm,
      targetNorm,
      hours,
      completedHours,
      sessions,
      currentMonthHours,
      prevMonthHours,
      momDelta,
      ytdHours,
      ytdNorm,
      ytdAchieved,
      annualHours,
      annualNorm,
      annualAchieved,
      monthlyBreakdown,
      variance,
      utilizationPct,
      achieved,
    };
  });

  // Sort internally by department -> rank -> name
  rows.sort(
    (a, b) =>
      sortDepartments(a.department, b.department) ||
      a.lecturer.rank - b.lecturer.rank ||
      a.lecturer.name.localeCompare(b.lecturer.name)
  );

  // Group by department
  const deptMap = new Map<string, InternalLecturerUtilization[]>();
  for (const r of rows) {
    const arr = deptMap.get(r.department) ?? [];
    arr.push(r);
    deptMap.set(r.department, arr);
  }

  const departments: DepartmentUtilizationSummary[] = Array.from(deptMap.entries())
    .sort(([a], [b]) => sortDepartments(a, b))
    .map(([dept, lecs]) => {
      const targetNormTotal = round1(lecs.reduce((s, r) => s + r.targetNorm, 0));
      const totalHours = round1(lecs.reduce((s, r) => s + r.hours, 0));
      const completedHours = round1(lecs.reduce((s, r) => s + r.completedHours, 0));
      const currentMonthHours = round1(lecs.reduce((s, r) => s + r.currentMonthHours, 0));
      const prevMonthHours = round1(lecs.reduce((s, r) => s + r.prevMonthHours, 0));
      const momDelta = round1(currentMonthHours - prevMonthHours);
      const momPctChange =
        prevMonthHours > 0 ? round1(((currentMonthHours - prevMonthHours) / prevMonthHours) * 100) : null;
      const achievedCount = lecs.filter((r) => r.achieved).length;
      const belowNormCount = lecs.length - achievedCount;
      const monthlyBreakdown = Array.from({ length: 12 }, (_, mIdx) =>
        round1(lecs.reduce((s, r) => s + (r.monthlyBreakdown[mIdx] ?? 0), 0))
      );
      const annualTotalHours = round1(lecs.reduce((s, r) => s + r.annualHours, 0));
      const annualNormTotal = round1(lecs.reduce((s, r) => s + r.annualNorm, 0));
      const utilizationPct =
        targetNormTotal > 0 ? round1((totalHours / targetNormTotal) * 100) : totalHours > 0 ? 100 : 0;

      return {
        department: dept,
        colorHex: getDepartmentTone(dept).hex,
        lecturerCount: lecs.length,
        achievedCount,
        belowNormCount,
        targetNormTotal,
        totalHours,
        completedHours,
        currentMonthHours,
        prevMonthHours,
        momDelta,
        momPctChange,
        monthlyBreakdown,
        annualTotalHours,
        annualNormTotal,
        utilizationPct,
        lecturers: lecs,
      };
    });

  const achievedLecturers = rows.filter((r) => r.achieved);
  const belowNormLecturers = rows.filter((r) => !r.achieved);

  const lecturerCount = rows.length;
  const achievedCount = achievedLecturers.length;
  const belowNormCount = belowNormLecturers.length;
  const targetNormTotal = round1(rows.reduce((s, r) => s + r.targetNorm, 0));
  const totalHours = round1(rows.reduce((s, r) => s + r.hours, 0));
  const completedHours = round1(rows.reduce((s, r) => s + r.completedHours, 0));
  const currentMonthHours = round1(rows.reduce((s, r) => s + r.currentMonthHours, 0));
  const prevMonthHours = round1(rows.reduce((s, r) => s + r.prevMonthHours, 0));
  const momDelta = round1(currentMonthHours - prevMonthHours);
  const momPctChange =
    prevMonthHours > 0 ? round1(((currentMonthHours - prevMonthHours) / prevMonthHours) * 100) : null;
  const monthlyTotals = Array.from({ length: 12 }, (_, mIdx) =>
    round1(rows.reduce((s, r) => s + (r.monthlyBreakdown[mIdx] ?? 0), 0))
  );

  return {
    year,
    month,
    prevYear,
    prevMonth,
    mode,
    hoursBasis,
    lecturers: rows,
    achievedLecturers,
    belowNormLecturers,
    departments,
    totals: {
      lecturerCount,
      achievedCount,
      belowNormCount,
      achievedPct: lecturerCount > 0 ? round1((achievedCount / lecturerCount) * 100) : 0,
      targetNormTotal,
      totalHours,
      completedHours,
      currentMonthHours,
      prevMonthHours,
      momDelta,
      momPctChange,
      utilizationPct:
        targetNormTotal > 0 ? round1((totalHours / targetNormTotal) * 100) : totalHours > 0 ? 100 : 0,
      monthlyTotals,
    },
  };
}

function autoFitColumns(ws: XLSX.WorkSheet, rows: Array<Array<string | number>>): void {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, c) => {
      const len = String(cell ?? '').length;
      widths[c] = Math.min(42, Math.max(widths[c] ?? 10, len + 2));
    });
  }
  ws['!cols'] = widths.map((w) => ({ wch: w }));
}

function buildCurrVsPrevSummarySheet(data: UtilizationReportData): XLSX.WorkSheet {
  const currLabel = `${MONTH_SHORT[data.month - 1]} ${data.year}`;
  const prevLabel = `${MONTH_SHORT[data.prevMonth - 1]} ${data.prevYear}`;
  const basisLabel =
    data.hoursBasis === 'completed' ? 'Completed Classes Only' : 'All Active (Scheduled + Completed)';

  const aoa: Array<Array<string | number>> = [
    [`BCAS Campus Scheduler — Department Utilization Summary (Internal Lecturers Only)`],
    [`Comparison: ${currLabel} vs ${prevLabel} | Basis: ${basisLabel}`],
    [],
    [
      'Department',
      'Internal Lecturers',
      `Prev Month (${prevLabel}) Hrs`,
      `Current Month (${currLabel}) Hrs`,
      'MoM Change (Hrs)',
      'MoM Change (%)',
      'Avg Hrs / Lecturer (Curr)',
      'Monthly Norm Target (Hrs)',
      'Norm Achieved Count',
      'Below Norm Count',
      'Utilization (%)',
    ],
  ];

  for (const d of data.departments) {
    const monthlyNormDept = round1(d.lecturers.reduce((s, r) => s + r.monthlyNorm, 0));
    const currAchieved = d.lecturers.filter((r) => r.currentMonthHours >= r.monthlyNorm).length;
    const currBelow = d.lecturerCount - currAchieved;
    const utilPct = monthlyNormDept > 0 ? round1((d.currentMonthHours / monthlyNormDept) * 100) : 0;
    const avgCurr = d.lecturerCount > 0 ? round1(d.currentMonthHours / d.lecturerCount) : 0;
    aoa.push([
      safeSheetText(d.department),
      d.lecturerCount,
      d.prevMonthHours,
      d.currentMonthHours,
      d.momDelta,
      d.momPctChange === null ? 'N/A' : `${d.momPctChange > 0 ? '+' : ''}${d.momPctChange}%`,
      avgCurr,
      monthlyNormDept,
      currAchieved,
      currBelow,
      `${utilPct}%`,
    ]);
  }

  const grandMonthlyNorm = round1(data.lecturers.reduce((s, r) => s + r.monthlyNorm, 0));
  const grandCurrAchieved = data.lecturers.filter((r) => r.currentMonthHours >= r.monthlyNorm).length;
  const grandCurrBelow = data.totals.lecturerCount - grandCurrAchieved;
  const grandUtilPct =
    grandMonthlyNorm > 0 ? round1((data.totals.currentMonthHours / grandMonthlyNorm) * 100) : 0;
  const grandAvg =
    data.totals.lecturerCount > 0
      ? round1(data.totals.currentMonthHours / data.totals.lecturerCount)
      : 0;

  aoa.push([]);
  aoa.push([
    'GRAND TOTAL',
    data.totals.lecturerCount,
    data.totals.prevMonthHours,
    data.totals.currentMonthHours,
    data.totals.momDelta,
    data.totals.momPctChange === null
      ? 'N/A'
      : `${data.totals.momPctChange > 0 ? '+' : ''}${data.totals.momPctChange}%`,
    grandAvg,
    grandMonthlyNorm,
    grandCurrAchieved,
    grandCurrBelow,
    `${grandUtilPct}%`,
  ]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  autoFitColumns(ws, aoa);
  return ws;
}

function buildGroupedLecturerSheet(
  title: string,
  subtitle: string,
  departments: DepartmentUtilizationSummary[],
  filterFn: ((r: InternalLecturerUtilization) => boolean) | null,
  monthLabel: string,
  prevLabel: string,
  ytdLabel: string
): XLSX.WorkSheet {
  const aoa: Array<Array<string | number>> = [
    [title],
    [subtitle],
    [],
    [
      'Department',
      'Staff ID',
      'Lecturer Name',
      'Designation',
      'Monthly Norm (Hrs)',
      `${prevLabel} Hrs`,
      `${monthLabel} Hrs`,
      'Month Variance (Hrs)',
      'Month Util (%)',
      'Month Status',
      `${ytdLabel} Cum. Hrs`,
      `${ytdLabel} Norm (Hrs)`,
      'Cum. Variance (Hrs)',
      'Cum. Status',
      'Completed Hrs (YTD)',
      'Sessions (YTD)',
    ],
  ];

  let totalMonthlyNorm = 0;
  let totalPrev = 0;
  let totalCurr = 0;
  let totalYtd = 0;
  let totalYtdNorm = 0;
  let includedCount = 0;

  for (const d of departments) {
    const list = filterFn ? d.lecturers.filter(filterFn) : d.lecturers;
    if (list.length === 0) continue;

    // Department header row
    aoa.push([`>>> ${safeSheetText(d.department.toUpperCase())} (${list.length})`]);

    let dNorm = 0;
    let dPrev = 0;
    let dCurr = 0;
    let dYtd = 0;
    let dYtdNorm = 0;

    for (const r of list) {
      const mVar = round1(r.currentMonthHours - r.monthlyNorm);
      const mPct = r.monthlyNorm > 0 ? round1((r.currentMonthHours / r.monthlyNorm) * 100) : 0;
      const mStatus = r.currentMonthHours >= r.monthlyNorm ? 'Achieved' : 'Below Norm';
      const yVar = round1(r.ytdHours - r.ytdNorm);
      const yStatus = r.ytdAchieved ? 'Achieved' : 'Below Norm';

      aoa.push([
        safeSheetText(r.department),
        safeSheetText(r.lecturer.id),
        safeSheetText(r.lecturer.name),
        safeSheetText(r.lecturer.designation),
        r.monthlyNorm,
        r.prevMonthHours,
        r.currentMonthHours,
        mVar,
        `${mPct}%`,
        mStatus,
        r.ytdHours,
        r.ytdNorm,
        yVar,
        yStatus,
        r.completedHours,
        r.sessions,
      ]);

      dNorm += r.monthlyNorm;
      dPrev += r.prevMonthHours;
      dCurr += r.currentMonthHours;
      dYtd += r.ytdHours;
      dYtdNorm += r.ytdNorm;
      includedCount++;
    }

    const dMPct = dNorm > 0 ? round1((dCurr / dNorm) * 100) : 0;
    aoa.push([
      `${safeSheetText(d.department)} Subtotal`,
      '',
      `${list.length} lecturers`,
      '',
      round1(dNorm),
      round1(dPrev),
      round1(dCurr),
      round1(dCurr - dNorm),
      `${dMPct}%`,
      dCurr >= dNorm ? 'Achieved' : 'Below Norm',
      round1(dYtd),
      round1(dYtdNorm),
      round1(dYtd - dYtdNorm),
      dYtd >= dYtdNorm ? 'Achieved' : 'Below Norm',
      '',
      '',
    ]);
    aoa.push([]);

    totalMonthlyNorm += dNorm;
    totalPrev += dPrev;
    totalCurr += dCurr;
    totalYtd += dYtd;
    totalYtdNorm += dYtdNorm;
  }

  if (includedCount === 0) {
    aoa.push(['No internal lecturers match this category for the selected period.']);
  } else {
    const gMPct = totalMonthlyNorm > 0 ? round1((totalCurr / totalMonthlyNorm) * 100) : 0;
    aoa.push([
      'GRAND TOTAL',
      '',
      `${includedCount} lecturers`,
      '',
      round1(totalMonthlyNorm),
      round1(totalPrev),
      round1(totalCurr),
      round1(totalCurr - totalMonthlyNorm),
      `${gMPct}%`,
      totalCurr >= totalMonthlyNorm ? 'Achieved' : 'Below Norm',
      round1(totalYtd),
      round1(totalYtdNorm),
      round1(totalYtd - totalYtdNorm),
      totalYtd >= totalYtdNorm ? 'Achieved' : 'Below Norm',
      '',
      '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  autoFitColumns(ws, aoa);
  return ws;
}

export function exportMonthlyCumulativeExcel(data: UtilizationReportData): void {
  const monthLabel = `${MONTH_SHORT[data.month - 1]} ${data.year}`;
  const prevLabel = `${MONTH_SHORT[data.prevMonth - 1]} ${data.prevYear}`;
  const ytdLabel = `Jan–${MONTH_SHORT[data.month - 1]}`;
  const basisNote =
    data.hoursBasis === 'completed' ? 'Completed Classes Only' : 'All Active (Scheduled + Completed)';

  const wb = XLSX.utils.book_new();

  // Sheet 1: Executive Summary (Current vs Previous Month by Department)
  XLSX.utils.book_append_sheet(wb, buildCurrVsPrevSummarySheet(data), 'Summary (Curr vs Prev)');

  // Sheet 2: Norm Hours Achieved (separate sheet as requested!)
  const achievedCheck = (r: InternalLecturerUtilization) =>
    data.mode === 'ytd' ? r.ytdAchieved : r.currentMonthHours >= r.monthlyNorm;
  XLSX.utils.book_append_sheet(
    wb,
    buildGroupedLecturerSheet(
      `Internal Lecturers — Norm Hours Achieved (${data.mode === 'ytd' ? ytdLabel : monthLabel} ${data.year})`,
      `Internal Faculty Only | Basis: ${basisNote} | Grouped Department-Wise`,
      data.departments,
      achievedCheck,
      monthLabel,
      prevLabel,
      ytdLabel
    ),
    'Norm Achieved'
  );

  // Sheet 3: Below Norm (Not Achieved) (separate sheet as requested!)
  XLSX.utils.book_append_sheet(
    wb,
    buildGroupedLecturerSheet(
      `Internal Lecturers — Below Norm Hours (${data.mode === 'ytd' ? ytdLabel : monthLabel} ${data.year})`,
      `Internal Faculty Only | Basis: ${basisNote} | Grouped Department-Wise`,
      data.departments,
      (r) => !achievedCheck(r),
      monthLabel,
      prevLabel,
      ytdLabel
    ),
    'Below Norm'
  );

  // Sheet 4: Full Dept-Wise Cumulative Breakdown
  XLSX.utils.book_append_sheet(
    wb,
    buildGroupedLecturerSheet(
      `Internal Lecturers — Monthly Cumulative Utilization (${monthLabel} / ${ytdLabel} ${data.year})`,
      `Internal Faculty Only | Basis: ${basisNote} | Complete Department-Wise Report`,
      data.departments,
      null,
      monthLabel,
      prevLabel,
      ytdLabel
    ),
    'All Internal (Dept Wise)'
  );

  XLSX.writeFile(wb, `BCAS-Internal-Utilization-${MONTH_SHORT[data.month - 1]}-${data.year}.xlsx`);
}

function buildAnnualLecturerSheet(
  title: string,
  subtitle: string,
  year: number,
  departments: DepartmentUtilizationSummary[],
  filterFn: ((r: InternalLecturerUtilization) => boolean) | null
): XLSX.WorkSheet {
  const aoa: Array<Array<string | number>> = [
    [title],
    [subtitle],
    [],
    [
      'Department',
      'Staff ID',
      'Lecturer Name',
      'Designation',
      'Monthly Norm',
      ...MONTH_SHORT.map((m) => `${m} ${year}`),
      'Annual Total (Hrs)',
      'Annual Norm (Hrs)',
      'Variance (Hrs)',
      'Annual Util (%)',
      'Status',
    ],
  ];

  const grandMonths = new Array(12).fill(0);
  let grandTotal = 0;
  let grandNorm = 0;
  let count = 0;

  for (const d of departments) {
    const list = filterFn ? d.lecturers.filter(filterFn) : d.lecturers;
    if (list.length === 0) continue;

    aoa.push([`>>> ${safeSheetText(d.department.toUpperCase())} (${list.length})`]);

    const dMonths = new Array(12).fill(0);
    let dTotal = 0;
    let dNorm = 0;

    for (const r of list) {
      const aPct = r.annualNorm > 0 ? round1((r.annualHours / r.annualNorm) * 100) : 0;
      aoa.push([
        safeSheetText(r.department),
        safeSheetText(r.lecturer.id),
        safeSheetText(r.lecturer.name),
        safeSheetText(r.lecturer.designation),
        r.monthlyNorm,
        ...r.monthlyBreakdown,
        r.annualHours,
        r.annualNorm,
        round1(r.annualHours - r.annualNorm),
        `${aPct}%`,
        r.annualAchieved ? 'Achieved' : 'Below Norm',
      ]);
      r.monthlyBreakdown.forEach((v, i) => {
        dMonths[i] += v;
        grandMonths[i] += v;
      });
      dTotal += r.annualHours;
      dNorm += r.annualNorm;
      grandTotal += r.annualHours;
      grandNorm += r.annualNorm;
      count++;
    }

    const dPct = dNorm > 0 ? round1((dTotal / dNorm) * 100) : 0;
    aoa.push([
      `${safeSheetText(d.department)} Subtotal`,
      '',
      `${list.length} lecturers`,
      '',
      '',
      ...dMonths.map(round1),
      round1(dTotal),
      round1(dNorm),
      round1(dTotal - dNorm),
      `${dPct}%`,
      dTotal >= dNorm ? 'Achieved' : 'Below Norm',
    ]);
    aoa.push([]);
  }

  if (count === 0) {
    aoa.push(['No internal lecturers match this category for the selected year.']);
  } else {
    const gPct = grandNorm > 0 ? round1((grandTotal / grandNorm) * 100) : 0;
    aoa.push([
      'GRAND TOTAL',
      '',
      `${count} lecturers`,
      '',
      '',
      ...grandMonths.map(round1),
      round1(grandTotal),
      round1(grandNorm),
      round1(grandTotal - grandNorm),
      `${gPct}%`,
      grandTotal >= grandNorm ? 'Achieved' : 'Below Norm',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  autoFitColumns(ws, aoa);
  return ws;
}

export function exportAnnualUtilizationExcel(data: UtilizationReportData): void {
  const basisNote =
    data.hoursBasis === 'completed' ? 'Completed Classes Only' : 'All Active (Scheduled + Completed)';
  const wb = XLSX.utils.book_new();

  // Sheet 1: Annual Department Summary with Jan–Dec totals
  const summaryRows: Array<Array<string | number>> = [
    [`BCAS Campus Scheduler — Annual Utilization Summary (${data.year})`],
    [`Internal Lecturers Only | Basis: ${basisNote} | All 12 Months Breakdown`],
    [],
    [
      'Department',
      'Internal Lecturers',
      ...MONTH_SHORT.map((m) => `${m} ${data.year}`),
      'Annual Total (Hrs)',
      'Annual Norm (Hrs)',
      'Variance (Hrs)',
      'Achieved',
      'Below Norm',
      'Util (%)',
    ],
  ];

  const totM = new Array(12).fill(0);
  let totHrs = 0;
  let totNorm = 0;
  let totAch = 0;
  let totBel = 0;

  for (const d of data.departments) {
    const ach = d.lecturers.filter((r) => r.annualAchieved).length;
    const bel = d.lecturerCount - ach;
    const pct = d.annualNormTotal > 0 ? round1((d.annualTotalHours / d.annualNormTotal) * 100) : 0;
    summaryRows.push([
      safeSheetText(d.department),
      d.lecturerCount,
      ...d.monthlyBreakdown,
      d.annualTotalHours,
      d.annualNormTotal,
      round1(d.annualTotalHours - d.annualNormTotal),
      ach,
      bel,
      `${pct}%`,
    ]);
    d.monthlyBreakdown.forEach((v, i) => (totM[i] += v));
    totHrs += d.annualTotalHours;
    totNorm += d.annualNormTotal;
    totAch += ach;
    totBel += bel;
  }

  const grandPct = totNorm > 0 ? round1((totHrs / totNorm) * 100) : 0;
  summaryRows.push([]);
  summaryRows.push([
    'GRAND TOTAL',
    data.totals.lecturerCount,
    ...totM.map(round1),
    round1(totHrs),
    round1(totNorm),
    round1(totHrs - totNorm),
    totAch,
    totBel,
    `${grandPct}%`,
  ]);

  const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
  autoFitColumns(summaryWs, summaryRows);
  XLSX.utils.book_append_sheet(wb, summaryWs, 'Annual Summary');

  // Sheet 2: All Months (Dept Wise)
  XLSX.utils.book_append_sheet(
    wb,
    buildAnnualLecturerSheet(
      `Annual Internal Lecturer Utilization — All 12 Months (${data.year})`,
      `Internal Faculty Only | Basis: ${basisNote} | Grouped Department-Wise`,
      data.year,
      data.departments,
      null
    ),
    'All Months (Dept Wise)'
  );

  // Sheet 3: Norm Achieved (Annual)
  XLSX.utils.book_append_sheet(
    wb,
    buildAnnualLecturerSheet(
      `Annual Internal Lecturers — Norm Achieved (${data.year})`,
      `Internal Faculty Only | Annual Target = Monthly Norm × 12 | Basis: ${basisNote}`,
      data.year,
      data.departments,
      (r) => r.annualAchieved
    ),
    'Norm Achieved'
  );

  // Sheet 4: Below Norm (Annual)
  XLSX.utils.book_append_sheet(
    wb,
    buildAnnualLecturerSheet(
      `Annual Internal Lecturers — Below Norm (${data.year})`,
      `Internal Faculty Only | Annual Target = Monthly Norm × 12 | Basis: ${basisNote}`,
      data.year,
      data.departments,
      (r) => !r.annualAchieved
    ),
    'Below Norm'
  );

  XLSX.writeFile(wb, `BCAS-Internal-Annual-Utilization-${data.year}.xlsx`);
}

export function exportDeptSummaryExcel(data: UtilizationReportData): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildCurrVsPrevSummarySheet(data), 'Current vs Previous');

  const trendRows: Array<Array<string | number>> = [
    [`BCAS Campus Scheduler — Department Monthly Hours Trend (${data.year})`],
    ['Internal Lecturers Only | Department Total Hours Across All 12 Months'],
    [],
    ['Department', 'Staff Count', ...MONTH_SHORT.map((m) => `${m} ${data.year}`), 'Year Total (Hrs)'],
  ];

  for (const d of data.departments) {
    trendRows.push([
      safeSheetText(d.department),
      d.lecturerCount,
      ...d.monthlyBreakdown,
      d.annualTotalHours,
    ]);
  }
  trendRows.push([]);
  trendRows.push([
    'GRAND TOTAL',
    data.totals.lecturerCount,
    ...data.totals.monthlyTotals,
    round1(data.totals.monthlyTotals.reduce((s, v) => s + v, 0)),
  ]);

  const trendWs = XLSX.utils.aoa_to_sheet(trendRows);
  autoFitColumns(trendWs, trendRows);
  XLSX.utils.book_append_sheet(wb, trendWs, `Monthly Trend ${data.year}`);

  XLSX.writeFile(
    wb,
    `BCAS-Dept-Summary-${MONTH_SHORT[data.month - 1]}-vs-${MONTH_SHORT[data.prevMonth - 1]}-${data.year}.xlsx`
  );
}
