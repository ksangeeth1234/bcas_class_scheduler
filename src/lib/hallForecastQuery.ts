import {
  addMonthsToKey,
  buildHallForecast,
  ForecastDayScope,
  formatMonthKeyLong,
  HallForecastItem,
} from './hallForecastEngine';
import { addDays, formatDateDisplay, isActiveSchedule, parseLocalDate, todayISO } from './schedulerEngine';
import { Classroom, ScheduleDoc } from '../types';

export interface QueryResultRow {
  hallName: string;
  category: string;
  capacity: number;
  metricLabel: string;
  metricPct: number;
  subText: string;
  tone: 'rose' | 'amber' | 'emerald' | 'slate';
}

export interface QuerySeriesDetail {
  seriesId: string;
  label: string;
  hallName: string;
  lastDate: string;
  sessionsCount: number;
  status: 'Ending' | 'Continuing';
}

export interface ForecastQueryAnswer {
  question: string;
  understood: boolean;
  headline: string;
  answer: string;
  detectedFilters: string[];
  rows: QueryResultRow[];
  seriesDetails: QuerySeriesDetail[];
  targetMonthKey: string;
  targetMonthLabel: string;
  note?: string;
}

const MONTH_NAMES = [
  { key: 'january', short: 'jan', num: 1 },
  { key: 'february', short: 'feb', num: 2 },
  { key: 'march', short: 'mar', num: 3 },
  { key: 'april', short: 'apr', num: 4 },
  { key: 'may', short: 'may', num: 5 },
  { key: 'june', short: 'jun', num: 6 },
  { key: 'july', short: 'jul', num: 7 },
  { key: 'august', short: 'aug', num: 8 },
  { key: 'september', short: 'sep', num: 9 },
  { key: 'october', short: 'oct', num: 10 },
  { key: 'november', short: 'nov', num: 11 },
  { key: 'december', short: 'dec', num: 12 },
];

const WEEKDAYS = [
  { full: 'Monday', short: 'mon', dow: 1 },
  { full: 'Tuesday', short: 'tue', dow: 2 },
  { full: 'Wednesday', short: 'wed', dow: 3 },
  { full: 'Thursday', short: 'thu', dow: 4 },
  { full: 'Friday', short: 'fri', dow: 5 },
  { full: 'Saturday', short: 'sat', dow: 6 },
  { full: 'Sunday', short: 'sun', dow: 0 },
];

function normalizeHallKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function getPeriodFromStart(startTime: string): 'Morning' | 'Afternoon' | 'Evening' {
  const hour = Number((startTime || '09:00').split(':')[0]) || 9;
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Evening';
}

function getMonthBounds(monthKey: string): { start: string; end: string; days: number } {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
    days: lastDay,
  };
}

function parseTargetMonth(q: string, defaultMonthKey: string, today: string): { monthKey: string; detected?: string } {
  const lower = q.toLowerCase();
  const todayDt = parseLocalDate(today);

  if (/\bthis month\b/.test(lower)) {
    const mk = today.slice(0, 7);
    return { monthKey: mk, detected: formatMonthKeyLong(mk) };
  }
  if (/\bnext month\b/.test(lower)) {
    const mk = addMonthsToKey(today, 1);
    return { monthKey: mk, detected: formatMonthKeyLong(mk) };
  }
  if (/\bnext year\b|\b1 year\b|\bone year\b|\b12 months?\b/.test(lower)) {
    const mk = addMonthsToKey(today, 12);
    return { monthKey: mk, detected: `${formatMonthKeyLong(mk)} (+12 mo)` };
  }
  const yearsMatch = lower.match(/\b(\d+)\s*years?\b/);
  if (yearsMatch) {
    const yrs = Math.min(3, Math.max(1, Number(yearsMatch[1])));
    const mk = addMonthsToKey(today, yrs * 12);
    return { monthKey: mk, detected: `${formatMonthKeyLong(mk)} (+${yrs} yr)` };
  }
  const monthsMatch = lower.match(/\b(\d{1,2})\s*months?\b/);
  if (monthsMatch) {
    const n = Math.min(36, Math.max(0, Number(monthsMatch[1])));
    const mk = addMonthsToKey(today, n);
    return { monthKey: mk, detected: `${formatMonthKeyLong(mk)} (+${n} mo)` };
  }

  for (const m of MONTH_NAMES) {
    const re = new RegExp(`\\b(${m.key}|${m.short})(?:\\s+(20\\d{2}))?\\b`);
    const match = lower.match(re);
    if (match) {
      let year = match[2] ? Number(match[2]) : todayDt.getFullYear();
      if (!match[2] && m.num < todayDt.getMonth() + 1) {
        year += 1;
      }
      const mk = `${year}-${String(m.num).padStart(2, '0')}`;
      return { monthKey: mk, detected: formatMonthKeyLong(mk) };
    }
  }

  return { monthKey: defaultMonthKey };
}

function parseSeatRange(q: string, defaultMin: number): { min: number; max: number | null; detected?: string } {
  const lower = q.toLowerCase();

  const between = lower.match(/\bbetween\s+(\d{1,3})\s+(?:and|to|-)\s+(\d{1,3})\b/);
  if (between) {
    const a = Number(between[1]);
    const b = Number(between[2]);
    return { min: Math.min(a, b), max: Math.max(a, b), detected: `${Math.min(a, b)}–${Math.max(a, b)} seats` };
  }

  const under = lower.match(/\b(?:under|below|less than|max|maximum|up to)\s+(\d{1,3})\s*(?:seats?|students?|pax|people)?\b/);
  if (under) {
    const max = Number(under[1]);
    return { min: 0, max, detected: `Up to ${max} seats` };
  }

  const seatNum = lower.match(/\b(\d{1,3})\s*\+?\s*(?:-?\s*)?(?:seats?|seat|students?|pax|people|capacity)\b/);
  if (seatNum) {
    const n = Number(seatNum[1]);
    if (n >= 5 && n <= 500) {
      return { min: n, max: null, detected: `${n}+ seats` };
    }
  }

  const minOnly = lower.match(/\b(?:at least|min|minimum|for|over|above|more than)\s+(\d{1,3})\b/);
  if (minOnly) {
    const n = Number(minOnly[1]);
    if (n >= 5 && n <= 500) {
      return { min: n, max: null, detected: `${n}+ seats` };
    }
  }

  if (/\blarge\b|\bbig\b/.test(lower)) return { min: 40, max: null, detected: 'Large (40+ seats)' };
  if (/\bsmall\b/.test(lower)) return { min: 0, max: 25, detected: 'Small (≤25 seats)' };

  return { min: defaultMin, max: null };
}

function parseTopLimit(q: string): number {
  const m = q.toLowerCase().match(/\btop\s+(\d{1,2})\b/);
  if (m) return Math.min(20, Math.max(1, Number(m[1])));
  return 6;
}

function findMentionedHalls(q: string, physicalHalls: Classroom[]): Classroom[] {
  const lower = q.toLowerCase();
  const compactQ = lower.replace(/[^a-z0-9]/g, '');
  const matched: Classroom[] = [];
  for (const hall of physicalHalls) {
    const baseName = hall.name.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').trim();
    const baseLower = baseName.toLowerCase();
    const key = normalizeHallKey(hall.name);
    if (
      (baseLower.length >= 4 && lower.includes(baseLower)) ||
      (key.length >= 5 && compactQ.includes(key))
    ) {
      matched.push(hall);
    }
  }
  return matched;
}

function findCategoryOrWingFilter(q: string, physicalHalls: Classroom[]): { ids: Set<string>; label: string } | null {
  const lower = q.toLowerCase();
  const keywords: Array<{ regex: RegExp; match: (h: Classroom) => boolean; label: string }> = [
    {
      regex: /\bauditoriums?\b/,
      match: (h) => `${h.name} ${h.category}`.toLowerCase().includes('auditorium'),
      label: 'Auditorium',
    },
    {
      regex: /\b(?:computer|it|software|csd)\s+labs?\b/,
      match: (h) =>
        `${h.name} ${h.category}`.toLowerCase().includes('computer') ||
        `${h.name} ${h.category}`.toLowerCase().includes('it lab'),
      label: 'Computer Labs',
    },
    {
      regex: /\bcivil\s+labs?\b/,
      match: (h) => `${h.name} ${h.category}`.toLowerCase().includes('civil'),
      label: 'Civil Labs',
    },
    {
      regex: /\b(?:bio|biomedical|science)\s+labs?\b/,
      match: (h) => `${h.name} ${h.category}`.toLowerCase().includes('bio'),
      label: 'Bio/Science Labs',
    },
    {
      regex: /\b(?:kitchen|hospitality|hotel)\b/,
      match: (h) =>
        `${h.name} ${h.category}`.toLowerCase().includes('kitchen') ||
        `${h.name} ${h.category}`.toLowerCase().includes('hotel'),
      label: 'Hospitality / Kitchen',
    },
    {
      regex: /\blabs?\b/,
      match: (h) => `${h.name} ${h.category}`.toLowerCase().includes('lab'),
      label: 'Labs',
    },
    {
      regex: /\beast\s+(?:wing|block|building|halls?|rooms?)\b|\beast\b/,
      match: (h) => h.name.toLowerCase().startsWith('east'),
      label: 'East Block',
    },
    {
      regex: /\bwest\s+(?:wing|block|building|halls?|rooms?)\b|\bwest\b/,
      match: (h) => h.name.toLowerCase().startsWith('west'),
      label: 'West Block',
    },
    {
      regex: /\btech\s+(?:wing|block|building|halls?|rooms?)\b|\btech\b/,
      match: (h) => h.name.toLowerCase().startsWith('tech'),
      label: 'Tech Block',
    },
  ];

  for (const kw of keywords) {
    if (kw.regex.test(lower)) {
      const hits = physicalHalls.filter(kw.match);
      if (hits.length > 0) {
        return { ids: new Set(hits.map((h) => h.facilityId)), label: kw.label };
      }
    }
  }
  return null;
}

function rowTone(pct: number): QueryResultRow['tone'] {
  if (pct >= 70) return 'rose';
  if (pct >= 35) return 'amber';
  return 'emerald';
}

function formatHallRow(h: HallForecastItem, extraNote?: string): QueryResultRow {
  return {
    hallName: h.hallName,
    category: h.category,
    capacity: h.capacity,
    metricLabel: `${h.projectedOccupancyPct}% projected`,
    metricPct: h.projectedOccupancyPct,
    subText:
      extraNote ||
      `${h.confirmedOccupancyPct}% confirmed (${h.confirmedTargetSessions} cls) · ${h.baselineOccupancyPct}% baseline${
        h.peakDays.length > 0 ? ` · Peak ${h.peakDays.join('/')}` : ''
      }`,
    tone: h.status === 'Maintenance' ? 'slate' : rowTone(h.projectedOccupancyPct),
  };
}

/**
 * Answers any plain-English campus hall forecasting question directly from live Firestore data.
 * Parses months, days, time bands, seat ranges, wings/categories, specific halls, departments,
 * batches, lecturers, comparisons, counts, and recurring series end dates.
 */
export function answerHallForecastQuestion(params: {
  question: string;
  classrooms: Classroom[];
  schedules: ScheduleDoc[];
  defaultMonthKey: string;
  defaultDayScope: ForecastDayScope;
  defaultMinCapacity: number;
}): ForecastQueryAnswer {
  const rawQ = params.question.trim();
  const lower = rawQ.toLowerCase();
  const today = todayISO();

  const physicalHalls = params.classrooms
    .filter((c) => !c.isVirtual)
    .sort((a, b) => a.name.localeCompare(b.name));
  const activeSchedules = params.schedules.filter((s) => isActiveSchedule(s) && s.classroomId);

  const detectedFilters: string[] = [];

  // 1. Time horizon
  const parsedMonth = parseTargetMonth(rawQ, params.defaultMonthKey, today);
  const targetMonthKey = parsedMonth.monthKey;
  const targetMonthLabel = formatMonthKeyLong(targetMonthKey);
  if (parsedMonth.detected) detectedFilters.push(parsedMonth.detected);

  // 2. Day pattern or specific weekday
  const specificDay = WEEKDAYS.find((d) => new RegExp(`\\b(${d.full.toLowerCase()}|${d.short})s?\\b`).test(lower));
  let dayScope: ForecastDayScope = params.defaultDayScope;
  if (specificDay) {
    dayScope = specificDay.dow === 0 || specificDay.dow === 6 ? 'weekends' : 'weekdays';
    detectedFilters.push(`${specificDay.full}s`);
  } else if (/\bweekends?\b/.test(lower)) {
    dayScope = 'weekends';
    detectedFilters.push('Weekends');
  } else if (/\bweekdays?\b/.test(lower)) {
    dayScope = 'weekdays';
    detectedFilters.push('Weekdays');
  }

  // 3. Time-of-day band
  const periodMatch: 'Morning' | 'Afternoon' | 'Evening' | null =
    /\bmornings?\b/.test(lower)
      ? 'Morning'
      : /\bafternoons?\b/.test(lower)
        ? 'Afternoon'
        : /\bevenings?\b/.test(lower)
          ? 'Evening'
          : null;
  if (periodMatch) detectedFilters.push(periodMatch);

  // 4. Seat range
  const seatRange = parseSeatRange(rawQ, params.defaultMinCapacity);
  if (seatRange.detected) detectedFilters.push(seatRange.detected);

  // 5. Build forecast dataset using resolved month, dayScope, minCapacity
  const dataset = buildHallForecast({
    classrooms: params.classrooms,
    schedules: params.schedules,
    targetMonthKey,
    dayScope,
    minCapacity: 0, // filter precisely below so comparisons/specific halls are never dropped
  });

  // 6. Entity detection: specific halls, wing/category, department, batch, lecturer
  const mentionedHalls = findMentionedHalls(rawQ, physicalHalls);
  const categoryFilter = mentionedHalls.length === 0 ? findCategoryOrWingFilter(rawQ, physicalHalls) : null;
  if (categoryFilter) detectedFilters.push(categoryFilter.label);

  const uniqueDepts = Array.from(new Set(activeSchedules.map((s) => s.department).filter(Boolean)));
  const mentionedDept = uniqueDepts.find((d) => lower.includes(d.toLowerCase()));
  if (mentionedDept) detectedFilters.push(`Dept: ${mentionedDept}`);

  const uniqueLecturers = Array.from(new Set(activeSchedules.map((s) => s.lecturerName).filter(Boolean)));
  const mentionedLecturer = uniqueLecturers.find((n) => {
    const clean = n.toLowerCase().replace(/\b(dr|mr|mrs|ms|miss|prof|rev)\.?\s*/g, '').trim();
    return clean.length >= 4 && lower.includes(clean);
  });
  if (mentionedLecturer) detectedFilters.push(`Lecturer: ${mentionedLecturer}`);

  const uniqueBatches = Array.from(new Set(activeSchedules.map((s) => s.batchName).filter(Boolean)));
  const mentionedBatch = uniqueBatches.find((b) => b.length >= 4 && lower.includes(b.toLowerCase()));
  if (mentionedBatch) detectedFilters.push(`Batch: ${mentionedBatch}`);

  const limit = parseTopLimit(rawQ);
  const { start: targetStart, end: targetEnd } = getMonthBounds(targetMonthKey);
  const baseStart = addDays(today, -28);
  const baseEnd = addDays(today, 27);

  // Check if user asked a specific day-of-week or time-period slice
  const computeSliceMetrics = (hallId: string) => {
    const matchingTarget = activeSchedules.filter((s) => {
      if (s.classroomId !== hallId) return false;
      if (s.scheduleDate < targetStart || s.scheduleDate > targetEnd) return false;
      if (specificDay && parseLocalDate(s.scheduleDate).getDay() !== specificDay.dow) return false;
      if (periodMatch && getPeriodFromStart(s.startTime) !== periodMatch) return false;
      return true;
    });
    const matchingBase = activeSchedules.filter((s) => {
      if (s.classroomId !== hallId) return false;
      if (s.scheduleDate < baseStart || s.scheduleDate > baseEnd) return false;
      if (specificDay && parseLocalDate(s.scheduleDate).getDay() !== specificDay.dow) return false;
      if (periodMatch && getPeriodFromStart(s.startTime) !== periodMatch) return false;
      return true;
    });
    return {
      targetSessions: matchingTarget.length,
      targetHours: Math.round(matchingTarget.reduce((s, x) => s + (Number(x.totalHours) || 0), 0) * 10) / 10,
      baseSessions: matchingBase.length,
      baseHours: Math.round(matchingBase.reduce((s, x) => s + (Number(x.totalHours) || 0), 0) * 10) / 10,
      sampleBatches: Array.from(new Set([...matchingTarget, ...matchingBase].map((x) => x.batchName).filter(Boolean))).slice(0, 3),
    };
  };

  // Build recurring series ending/continuing detail list
  const collectSeries = (hallIds?: Set<string>): QuerySeriesDetail[] => {
    const bySeries = new Map<string, ScheduleDoc[]>();
    for (const s of activeSchedules) {
      if (!s.seriesId) continue;
      if (hallIds && !hallIds.has(s.classroomId)) continue;
      const arr = bySeries.get(s.seriesId) ?? [];
      arr.push(s);
      bySeries.set(s.seriesId, arr);
    }
    const details: QuerySeriesDetail[] = [];
    for (const [seriesId, list] of bySeries.entries()) {
      const sorted = [...list].sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate));
      const latest = sorted[sorted.length - 1];
      if (latest.scheduleDate < addDays(today, -14)) continue; // skip old finished history
      details.push({
        seriesId,
        label: [latest.batchName, latest.subjectLabel].filter(Boolean).join(' · ') || 'Recurring Class',
        hallName: latest.classroomName || 'Hall',
        lastDate: latest.scheduleDate,
        sessionsCount: sorted.length,
        status: latest.scheduleDate >= targetStart ? 'Continuing' : 'Ending',
      });
    }
    return details.sort((a, b) => a.lastDate.localeCompare(b.lastDate));
  };

  // =========================================================================
  // CASE A: Specific Hall(s) or Hall Comparison
  // =========================================================================
  if (mentionedHalls.length >= 1) {
    const items = mentionedHalls
      .map((mh) => dataset.halls.find((h) => h.facilityId === mh.facilityId))
      .filter((x): x is HallForecastItem => Boolean(x));
    const hallIdSet = new Set(items.map((i) => i.facilityId));
    const seriesDetails = collectSeries(hallIdSet).slice(0, 8);

    if (items.length >= 2) {
      const rows = items.map((h) => {
        if (specificDay || periodMatch) {
          const slice = computeSliceMetrics(h.facilityId);
          return formatHallRow(
            h,
            `${slice.targetSessions} confirmed (${slice.targetHours}h) · ${slice.baseSessions} recent classes`
          );
        }
        return formatHallRow(h);
      });
      const freest = [...items].sort((a, b) => a.projectedOccupancyPct - b.projectedOccupancyPct)[0];
      const busiest = [...items].sort((a, b) => b.projectedOccupancyPct - a.projectedOccupancyPct)[0];

      return {
        question: rawQ,
        understood: true,
        headline: `Comparison across ${items.length} halls for ${targetMonthLabel}`,
        answer: `${freest.hallName} has the most projected open capacity at ${freest.projectedOccupancyPct}% (${freest.capacity} seats, ${freest.confirmedTargetSessions} confirmed classes in ${targetMonthLabel}), while ${busiest.hallName} is tighter at ${busiest.projectedOccupancyPct}% (${busiest.capacity} seats, ${busiest.confirmedTargetSessions} confirmed classes).`,
        detectedFilters,
        rows,
        seriesDetails,
        targetMonthKey,
        targetMonthLabel,
      };
    }

    const h = items[0];
    const slice = computeSliceMetrics(h.facilityId);
    const sliceLabel = [specificDay ? `${specificDay.full}s` : '', periodMatch || ''].filter(Boolean).join(' ');
    const endingCount = seriesDetails.filter((s) => s.status === 'Ending').length;
    const continuingCount = seriesDetails.filter((s) => s.status === 'Continuing').length;

    const answer =
      sliceLabel
        ? `For ${sliceLabel} in ${targetMonthLabel}, ${h.hallName} (${h.capacity} seats) has ${slice.targetSessions} confirmed class${slice.targetSessions === 1 ? '' : 'es'} (${slice.targetHours}h) and ${slice.baseSessions} recent class${slice.baseSessions === 1 ? '' : 'es'} (${slice.baseHours}h) in the 8-week baseline${slice.sampleBatches.length > 0 ? ` — batches include ${slice.sampleBatches.join(', ')}` : ''}. Overall ${dayScope} projection for ${targetMonthLabel} is ${h.projectedOccupancyPct}%.`
        : `${h.hallName} (${h.capacity} seats, ${h.category}) is projected at ${h.projectedOccupancyPct}% occupancy in ${targetMonthLabel} — up/down from a ${h.baselineOccupancyPct}% baseline, with ${h.confirmedTargetSessions} confirmed class${h.confirmedTargetSessions === 1 ? '' : 'es'} (${h.confirmedTargetHours}h, ${h.confirmedOccupancyPct}%) already booked. Active recurring series: ${continuingCount} continuing into ${targetMonthLabel}, ${endingCount} ending before it.${h.peakDays.length > 0 ? ` Busiest window: ${h.peakDays.join(', ')} (${h.peakPeriod}).` : ''}`;

    return {
      question: rawQ,
      understood: true,
      headline: `${h.hallName} — ${targetMonthLabel} Forecast`,
      answer,
      detectedFilters,
      rows: [formatHallRow(h, sliceLabel ? `${slice.targetSessions} confirmed (${slice.targetHours}h) in ${sliceLabel}` : undefined)],
      seriesDetails,
      targetMonthKey,
      targetMonthLabel,
    };
  }

  // =========================================================================
  // CASE B: Department, Batch, or Lecturer Usage Query
  // =========================================================================
  if (mentionedDept || mentionedLecturer || mentionedBatch) {
    const matched = activeSchedules.filter((s) => {
      if (mentionedDept && s.department !== mentionedDept) return false;
      if (mentionedLecturer && s.lecturerName !== mentionedLecturer) return false;
      if (mentionedBatch && s.batchName !== mentionedBatch) return false;
      if (specificDay && parseLocalDate(s.scheduleDate).getDay() !== specificDay.dow) return false;
      if (periodMatch && getPeriodFromStart(s.startTime) !== periodMatch) return false;
      return true;
    });

    const targetMatches = matched.filter((s) => s.scheduleDate >= targetStart && s.scheduleDate <= targetEnd);
    const byHall = new Map<string, { hall: HallForecastItem; targetCls: number; allCls: number; hours: number }>();

    for (const s of matched) {
      const h = dataset.halls.find((x) => x.facilityId === s.classroomId);
      if (!h) continue;
      const entry = byHall.get(h.facilityId) ?? { hall: h, targetCls: 0, allCls: 0, hours: 0 };
      entry.allCls += 1;
      entry.hours += Number(s.totalHours) || 0;
      if (s.scheduleDate >= targetStart && s.scheduleDate <= targetEnd) entry.targetCls += 1;
      byHall.set(h.facilityId, entry);
    }

    const rows: QueryResultRow[] = Array.from(byHall.values())
      .sort((a, b) => b.targetCls - a.targetCls || b.allCls - a.allCls)
      .slice(0, limit)
      .map((item) => ({
        hallName: item.hall.hallName,
        category: item.hall.category,
        capacity: item.hall.capacity,
        metricLabel: `${item.targetCls} in ${targetMonthLabel.slice(0, 3)}`,
        metricPct: item.hall.projectedOccupancyPct,
        subText: `${item.allCls} total classes (${Math.round(item.hours * 10) / 10}h) · Hall projected ${item.hall.projectedOccupancyPct}%`,
        tone: rowTone(item.hall.projectedOccupancyPct),
      }));

    const subjectLabel = [mentionedDept, mentionedLecturer, mentionedBatch].filter(Boolean).join(' · ');
    return {
      question: rawQ,
      understood: true,
      headline: `Hall usage for ${subjectLabel}`,
      answer:
        matched.length === 0
          ? `No active physical hall bookings matched ${subjectLabel}${specificDay ? ` on ${specificDay.full}s` : ''}${periodMatch ? ` in the ${periodMatch.toLowerCase()}` : ''}.`
          : `Found ${matched.length} active class${matched.length === 1 ? '' : 'es'} for ${subjectLabel} across ${byHall.size} hall${byHall.size === 1 ? '' : 's'}, including ${targetMatches.length} already confirmed in ${targetMonthLabel}.`,
      detectedFilters,
      rows,
      seriesDetails: collectSeries(new Set(Array.from(byHall.keys()))).slice(0, 6),
      targetMonthKey,
      targetMonthLabel,
    };
  }

  // Filter candidate halls by wing/category & seat range
  const candidates = dataset.halls.filter((h) => {
    if (h.status === 'Maintenance') return false;
    if (categoryFilter && !categoryFilter.ids.has(h.facilityId)) return false;
    if (h.capacity < seatRange.min) return false;
    if (seatRange.max !== null && h.capacity > seatRange.max) return false;
    return true;
  });

  // =========================================================================
  // CASE C: Recurring Series Ending / Opening Up
  // =========================================================================
  if (/\b(?:ending|end|expire|expiring|finish|finishing|release|open up|opening|turnover|free up)\b/.test(lower)) {
    const scopeIds = new Set(candidates.map((c) => c.facilityId));
    const allSeries = collectSeries(scopeIds);
    const ending = allSeries.filter((s) => s.status === 'Ending');
    const continuing = allSeries.filter((s) => s.status === 'Continuing');
    const hallsWithEnding = Array.from(
      new Set(ending.map((s) => s.hallName))
    );
    const rows = candidates
      .filter((h) => h.endingBeforeTargetCount > 0)
      .sort((a, b) => b.endingBeforeTargetCount - a.endingBeforeTargetCount)
      .slice(0, limit)
      .map((h) =>
        formatHallRow(
          h,
          `${h.endingBeforeTargetCount} ending before ${targetMonthLabel.slice(0, 3)} · ${h.continuingSeriesCount} continuing`
        )
      );

    return {
      question: rawQ,
      understood: true,
      headline: `${ending.length} recurring series end before ${targetMonthLabel}`,
      answer:
        ending.length === 0
          ? `No active recurring series are scheduled to end before ${targetMonthLabel} among the ${candidates.length} matching halls (${continuing.length} continue into ${targetMonthLabel}).`
          : `${ending.length} recurring series finish before ${targetMonthLabel}, potentially freeing capacity in ${hallsWithEnding.slice(0, 4).join(', ')}${hallsWithEnding.length > 4 ? ` and ${hallsWithEnding.length - 4} more` : ''}. Meanwhile, ${continuing.length} series extend into ${targetMonthLabel}.`,
      detectedFilters,
      rows,
      seriesDetails: ending.slice(0, 8),
      targetMonthKey,
      targetMonthLabel,
    };
  }

  // =========================================================================
  // CASE D: Specific Day / Time-of-day availability scan
  // =========================================================================
  if (specificDay || periodMatch) {
    const label = [specificDay ? `${specificDay.full}s` : dayScope, periodMatch || ''].filter(Boolean).join(' ');
    const scored = candidates.map((h) => ({
      hall: h,
      slice: computeSliceMetrics(h.facilityId),
    }));
    const wantsBusy = /\b(?:full|busy|tight|risk|occupied|booked|most used|busiest|peak|crowded|heavy)\b/.test(lower);

    scored.sort((a, b) => {
      if (wantsBusy) {
        return b.slice.targetHours - a.slice.targetHours || b.slice.baseHours - a.slice.baseHours;
      }
      return a.slice.targetHours - b.slice.targetHours || a.slice.baseHours - b.slice.baseHours || a.hall.capacity - b.hall.capacity;
    });

    const freeNowCount = scored.filter((x) => x.slice.targetSessions === 0 && x.slice.baseSessions === 0).length;
    const rows: QueryResultRow[] = scored.slice(0, limit).map(({ hall, slice }) => ({
      hallName: hall.hallName,
      category: hall.category,
      capacity: hall.capacity,
      metricLabel: `${slice.targetSessions} booked`,
      metricPct: wantsBusy
        ? Math.min(100, Math.round((slice.targetHours + slice.baseHours) * 5))
        : Math.max(0, Math.min(100, hall.projectedOccupancyPct)),
      subText: `${slice.targetHours}h confirmed in ${targetMonthLabel.slice(0, 3)} · ${slice.baseSessions} recent classes (${slice.baseHours}h)${slice.sampleBatches.length > 0 ? ` · ${slice.sampleBatches[0]}` : ''}`,
      tone: slice.targetSessions === 0 && slice.baseSessions === 0 ? 'emerald' : slice.targetHours >= 12 ? 'rose' : 'amber',
    }));

    return {
      question: rawQ,
      understood: true,
      headline: wantsBusy
        ? `Busiest halls for ${label} — ${targetMonthLabel}`
        : `Most open halls for ${label} — ${targetMonthLabel}`,
      answer:
        candidates.length === 0
          ? 'No physical halls match that seat capacity or category filter.'
          : wantsBusy
            ? `Ranked ${candidates.length} matching halls by confirmed and baseline ${label} hours in ${targetMonthLabel}. Top load: ${scored[0].hall.hallName} (${scored[0].slice.targetSessions} confirmed, ${scored[0].slice.baseSessions} recent classes).`
            : `Out of ${candidates.length} matching halls for ${label} in ${targetMonthLabel}, ${freeNowCount} have zero confirmed and zero recent baseline classes in that window.`,
      detectedFilters,
      rows,
      seriesDetails: [],
      targetMonthKey,
      targetMonthLabel,
    };
  }

  // =========================================================================
  // CASE E: Count / Summary / Empty / Full / Free / Best-Fit Queries
  // =========================================================================
  const isUnusedQuery = /\b(?:empty|unused|zero|0%|idle|no classes|completely free)\b/.test(lower);
  const isCountQuery = /\b(?:how many|count|number of|total)\b/.test(lower);
  const isBusyQuery = /\b(?:full|fully|occupied|busy|tight|risk|bottleneck|busiest|highest|peak|crowded|heavy|overbooked)\b/.test(lower);
  const isFreeQuery = /\b(?:free|open|available|best|suggest|recommend|which hall|where|intake|batch|seat|least|lowest|quiet)\b/.test(lower);
  const isGeneralForecast = /\b(?:forecast|outlook|summary|overview|predict|projection|status|plan|report|occupancy|trend|capacity)\b/.test(lower);

  if (!isUnusedQuery && !isCountQuery && !isBusyQuery && !isFreeQuery && !isGeneralForecast && detectedFilters.length === 0) {
    return {
      question: rawQ,
      understood: false,
      headline: 'Unable to match that question to campus hall data',
      answer:
        'Try asking specifically about a hall name (e.g. WEST 101), a timeframe (in 6 months, April 2027, next year), a day (Saturdays, weekdays), a seat count (40 seats), a department/batch, or recurring series ending dates.',
      detectedFilters: [],
      rows: [],
      seriesDetails: [],
      targetMonthKey,
      targetMonthLabel,
    };
  }

  if (isUnusedQuery) {
    const unused = candidates.filter((h) => h.confirmedTargetSessions === 0 && h.baselineOccupancyPct === 0);
    return {
      question: rawQ,
      understood: true,
      headline: `${unused.length} completely unused hall${unused.length === 1 ? '' : 's'} in ${targetMonthLabel}`,
      answer:
        unused.length > 0
          ? `${unused.length} of ${candidates.length} matching halls have zero confirmed bookings in ${targetMonthLabel} and zero baseline activity in the past/next 4 weeks.`
          : `All ${candidates.length} matching halls have either confirmed ${targetMonthLabel} bookings or active baseline schedules.`,
      detectedFilters,
      rows: unused.slice(0, limit).map((h) => formatHallRow(h, 'No baseline or confirmed classes')),
      seriesDetails: [],
      targetMonthKey,
      targetMonthLabel,
    };
  }

  if (isCountQuery) {
    const fullCnt = candidates.filter((h) => h.forecastStatus === 'full-risk').length;
    const modCnt = candidates.filter((h) => h.forecastStatus === 'moderate').length;
    const freeCnt = candidates.filter((h) => h.forecastStatus === 'likely-free').length;
    const confirmedSum = candidates.reduce((s, h) => s + h.confirmedTargetSessions, 0);
    const ranked = isBusyQuery
      ? [...candidates].sort((a, b) => b.projectedOccupancyPct - a.projectedOccupancyPct)
      : [...candidates].sort((a, b) => a.projectedOccupancyPct - b.projectedOccupancyPct);

    return {
      question: rawQ,
      understood: true,
      headline: `Counts for ${targetMonthLabel} (${candidates.length} matching halls)`,
      answer: `Out of ${candidates.length} operational halls matching your criteria for ${targetMonthLabel}: ${fullCnt} are projected Full Risk (≥70%), ${modCnt} are Moderate (35–69%), and ${freeCnt} are Likely Free (<35%). Total confirmed classes locked in ${targetMonthLabel}: ${confirmedSum}.`,
      detectedFilters,
      rows: ranked.slice(0, limit).map((h) => formatHallRow(h)),
      seriesDetails: [],
      targetMonthKey,
      targetMonthLabel,
    };
  }

  if (isBusyQuery && !isFreeQuery) {
    const ranked = [...candidates].sort(
      (a, b) => b.projectedOccupancyPct - a.projectedOccupancyPct || b.confirmedOccupancyPct - a.confirmedOccupancyPct
    );
    const highRisk = ranked.filter((h) => h.forecastStatus === 'full-risk');
    return {
      question: rawQ,
      understood: true,
      headline: `Highest-load halls in ${targetMonthLabel}`,
      answer:
        candidates.length === 0
          ? 'No operational halls match your seat or category filters.'
          : highRisk.length > 0
            ? `${highRisk.length} hall${highRisk.length === 1 ? '' : 's'} reach the high-risk threshold (≥70%) in ${targetMonthLabel}. Highest projected load: ${ranked[0].hallName} (${ranked[0].projectedOccupancyPct}% projected, ${ranked[0].confirmedTargetSessions} confirmed classes).`
            : `No matching halls currently reach 70%+ occupancy in ${targetMonthLabel}. The busiest hall is ${ranked[0].hallName} at ${ranked[0].projectedOccupancyPct}% projected load.`,
      detectedFilters,
      rows: ranked.slice(0, limit).map((h) => formatHallRow(h)),
      seriesDetails: [],
      targetMonthKey,
      targetMonthLabel,
    };
  }

  // Default: Best free / right-sized recommendations or overview
  const rankedFree = [...candidates].sort((a, b) => {
    if (a.projectedOccupancyPct !== b.projectedOccupancyPct) {
      return a.projectedOccupancyPct - b.projectedOccupancyPct;
    }
    // Prefer closest adequate seat fit so we don't waste auditorium on small cohorts
    return seatRange.min > 0 ? a.capacity - b.capacity : b.capacity - a.capacity;
  });

  const avgProj =
    candidates.length > 0
      ? Math.round(candidates.reduce((s, h) => s + h.projectedOccupancyPct, 0) / candidates.length)
      : 0;
  const avgConf =
    candidates.length > 0
      ? Math.round(candidates.reduce((s, h) => s + h.confirmedOccupancyPct, 0) / candidates.length)
      : 0;

  return {
    question: rawQ,
    understood: true,
    headline: `${candidates.length} matching hall${candidates.length === 1 ? '' : 's'} for ${targetMonthLabel}`,
    answer:
      candidates.length === 0
        ? 'No operational halls match that seat count or category filter.'
        : `Across ${candidates.length} matching halls in ${targetMonthLabel}, average confirmed load is ${avgConf}% and projected load is ${avgProj}%. Best open options: ${rankedFree
            .slice(0, 3)
            .map((h) => `${h.hallName} (${h.capacity} seats, ${h.projectedOccupancyPct}%)`)
            .join(', ')}.`,
    detectedFilters,
    rows: rankedFree.slice(0, limit).map((h) => formatHallRow(h)),
    seriesDetails: [],
    targetMonthKey,
    targetMonthLabel,
    note: `Calculated directly from ${dataset.baselineTotalSchedules} baseline classes and ${dataset.summary.totalConfirmedTargetSessions} confirmed ${targetMonthLabel} bookings.`,
  };
}
