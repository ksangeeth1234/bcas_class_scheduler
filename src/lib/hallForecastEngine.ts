import { getSlotsForDate } from '../data/bcasDirectory';
import { addDays, isActiveSchedule, parseLocalDate, todayISO } from './schedulerEngine';
import { Classroom, ScheduleDoc } from '../types';

export type ForecastDayScope = 'all' | 'weekdays' | 'weekends';
export type ForecastStatus = 'full-risk' | 'moderate' | 'likely-free' | 'maintenance';

export interface HallForecastItem {
  facilityId: string;
  hallName: string;
  category: string;
  capacity: number;
  status: Classroom['status'];
  forecastStatus: ForecastStatus;
  baselineWeeklyHours: number;
  baselineOccupancyPct: number;
  confirmedTargetHours: number;
  confirmedTargetSessions: number;
  confirmedOccupancyPct: number;
  projectedWeeklyHours: number;
  projectedOccupancyPct: number;
  monthlyCapacityHours: number;
  recurringSeriesCount: number;
  continuingSeriesCount: number; // active series whose latest date reaches target month
  endingBeforeTargetCount: number; // active series ending before target month
  trendDeltaPct: number; // projected - baseline
  peakDays: string[];
  peakPeriod: 'Morning' | 'Afternoon' | 'Evening' | 'Balanced';
  insightTag: string;
  uniqueBatchesBaseline: number;
}

export interface MonthlyTrajectoryPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "Apr 27"
  monthsAhead: number;
  confirmedAvgPct: number;
  projectedAvgPct: number;
  confirmedSessions: number;
  confirmedHours: number;
  totalCapacityHours: number;
}

export interface ForecastDataset {
  generatedAt: string;
  today: string;
  targetMonthKey: string; // YYYY-MM
  targetMonthLabel: string; // e.g. "April 2027"
  monthsAhead: number;
  dayScope: ForecastDayScope;
  minCapacity: number;
  confidence: 'High' | 'Medium' | 'Low';
  confidenceReason: string;
  baselineWeeksAnalyzed: number;
  baselineTotalSchedules: number;
  totalFutureConfirmedSchedules: number;
  halls: HallForecastItem[];
  trajectory: MonthlyTrajectoryPoint[];
  summary: {
    totalHalls: number;
    fullRiskCount: number;
    moderateCount: number;
    likelyFreeCount: number;
    maintenanceCount: number;
    avgBaselinePct: number;
    avgConfirmedPct: number;
    avgProjectedPct: number;
    totalConfirmedTargetHours: number;
    totalConfirmedTargetSessions: number;
  };
}

export function addMonthsToKey(baseDateISO: string, offsetMonths: number): string {
  const dt = parseLocalDate(baseDateISO);
  const target = new Date(dt.getFullYear(), dt.getMonth() + offsetMonths, 1);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function monthsBetweenKeys(fromKey: string, toKey: string): number {
  const [fy, fm] = fromKey.split('-').map(Number);
  const [ty, tm] = toKey.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

export function formatMonthKeyLong(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatMonthKeyShort(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-GB', {
    month: 'short',
    year: '2-digit',
  });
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

function matchesDayScope(dateISO: string, scope: ForecastDayScope): boolean {
  if (scope === 'all') return true;
  const dow = parseLocalDate(dateISO).getDay(); // 0=Sun, 6=Sat
  const isWeekend = dow === 0 || dow === 6;
  return scope === 'weekends' ? isWeekend : !isWeekend;
}

function getPeriodFromStart(startTime: string): 'Morning' | 'Afternoon' | 'Evening' {
  const hour = Number((startTime || '09:00').split(':')[0]) || 9;
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Evening';
}

function computeDailySlotHours(dateISO: string): number {
  const slots = getSlotsForDate(dateISO);
  return slots.reduce((sum, s) => sum + s.durationHrs, 0) || 9;
}

function computeMonthCapacityHours(monthKey: string, scope: ForecastDayScope): number {
  const { start, days } = getMonthBounds(monthKey);
  let total = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    if (matchesDayScope(d, scope)) {
      total += computeDailySlotHours(d);
    }
  }
  return Math.max(1, Math.round(total * 10) / 10);
}

function computeBaselineCapacityHours(
  startISO: string,
  endISO: string,
  scope: ForecastDayScope
): number {
  let total = 0;
  let curr = startISO;
  while (curr <= endISO) {
    if (matchesDayScope(curr, scope)) {
      total += computeDailySlotHours(curr);
    }
    curr = addDays(curr, 1);
  }
  return Math.max(1, Math.round(total * 10) / 10);
}

/**
 * Seasonal intake intensity multiplier for Sri Lankan higher-ed campus cycles.
 * Modest adjustment (+/-8%) reflecting typical Jan/Feb, May/Jun, Sep/Oct intakes
 * and Dec year-end break dips.
 */
function getIntakeSeasonalityFactor(monthKey: string): number {
  const month = Number(monthKey.split('-')[1]) || 1;
  switch (month) {
    case 1:
    case 2:
    case 9:
    case 10:
      return 1.07; // Major intake months
    case 5:
    case 6:
      return 1.04; // Mid-year intake
    case 12:
      return 0.88; // Year-end exams & break
    case 4:
      return 0.92; // April New Year break
    default:
      return 1.0;
  }
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function buildHallForecast(params: {
  classrooms: Classroom[];
  schedules: ScheduleDoc[];
  targetMonthKey: string;
  dayScope: ForecastDayScope;
  minCapacity: number;
}): ForecastDataset {
  const { classrooms, schedules, targetMonthKey, dayScope, minCapacity } = params;
  const today = todayISO();
  const currentMonthKey = today.slice(0, 7);
  const monthsAhead = Math.max(0, monthsBetweenKeys(currentMonthKey, targetMonthKey));

  const physicalHalls = classrooms
    .filter((c) => !c.isVirtual && c.capacity >= minCapacity)
    .sort((a, b) => a.name.localeCompare(b.name));

  const activeSchedules = schedules.filter((s) => isActiveSchedule(s) && s.classroomId);

  // Baseline window: past 4 weeks + next 4 weeks (8 weeks around today) for strongest run-rate signal
  const baselineStart = addDays(today, -28);
  const baselineEnd = addDays(today, 27);
  const baselineCapHours = computeBaselineCapacityHours(baselineStart, baselineEnd, dayScope);
  const baselineWeeksAnalyzed = 8;

  // Also capture a recent-only fallback if schedule data is clustered outside ±28 days
  const allDates = activeSchedules.map((s) => s.scheduleDate).filter(Boolean).sort();
  const hasNearbyData = activeSchedules.some(
    (s) => s.scheduleDate >= baselineStart && s.scheduleDate <= baselineEnd
  );

  // Effective baseline window
  let effBaseStart = baselineStart;
  let effBaseEnd = baselineEnd;
  let effBaseCap = baselineCapHours;
  let effWeeks = baselineWeeksAnalyzed;

  if (!hasNearbyData && allDates.length > 0) {
    // Use the span containing actual schedule history (capped at 12 weeks ending at latest record)
    const latestDate = allDates[allDates.length - 1];
    effBaseEnd = latestDate;
    effBaseStart = addDays(latestDate, -55);
    effBaseCap = computeBaselineCapacityHours(effBaseStart, effBaseEnd, dayScope);
    effWeeks = 8;
  }

  const baselineSchedules = activeSchedules.filter(
    (s) =>
      s.scheduleDate >= effBaseStart &&
      s.scheduleDate <= effBaseEnd &&
      matchesDayScope(s.scheduleDate, dayScope)
  );

  const { start: targetStart, end: targetEnd } = getMonthBounds(targetMonthKey);
  const targetMonthCapHours = computeMonthCapacityHours(targetMonthKey, dayScope);
  const seasonality = getIntakeSeasonalityFactor(targetMonthKey);

  // Group all active recurring series latest dates
  const seriesLatestDate = new Map<string, string>();
  const seriesHall = new Map<string, string>();
  for (const s of activeSchedules) {
    if (!s.seriesId) continue;
    const prev = seriesLatestDate.get(s.seriesId);
    if (!prev || s.scheduleDate > prev) {
      seriesLatestDate.set(s.seriesId, s.scheduleDate);
      seriesHall.set(s.seriesId, s.classroomId);
    }
  }

  const totalFutureConfirmedSchedules = activeSchedules.filter(
    (s) => s.scheduleDate >= today
  ).length;

  // Compute each hall's forecast
  const hallItems: HallForecastItem[] = physicalHalls.map((hall) => {
    const hallBase = baselineSchedules.filter((s) => s.classroomId === hall.facilityId);
    const hallTarget = activeSchedules.filter(
      (s) =>
        s.classroomId === hall.facilityId &&
        s.scheduleDate >= targetStart &&
        s.scheduleDate <= targetEnd &&
        matchesDayScope(s.scheduleDate, dayScope)
    );

    const baseHours = hallBase.reduce((sum, s) => sum + (Number(s.totalHours) || 0), 0);
    const baselineWeeklyHours = Math.round((baseHours / effWeeks) * 10) / 10;
    const baselineOccupancyPct = clampPct((baseHours / effBaseCap) * 100);

    const confirmedTargetHours =
      Math.round(hallTarget.reduce((sum, s) => sum + (Number(s.totalHours) || 0), 0) * 10) / 10;
    const confirmedTargetSessions = hallTarget.length;
    const confirmedOccupancyPct = clampPct((confirmedTargetHours / targetMonthCapHours) * 100);

    // Distinct active series using this hall during baseline
    const hallSeriesIds = Array.from(
      new Set(hallBase.map((s) => s.seriesId).filter(Boolean))
    );
    const continuingSeriesCount = hallSeriesIds.filter((sid) => {
      const latest = seriesLatestDate.get(sid);
      return latest ? latest >= targetStart : false;
    }).length;
    const endingBeforeTargetCount = hallSeriesIds.length - continuingSeriesCount;

    // Peak days & period from baseline
    const dayHours = new Map<string, number>();
    const periodHours: Record<'Morning' | 'Afternoon' | 'Evening', number> = {
      Morning: 0,
      Afternoon: 0,
      Evening: 0,
    };
    const batches = new Set<string>();
    for (const s of hallBase) {
      const d = (s.dayName || '').slice(0, 3);
      if (d) dayHours.set(d, (dayHours.get(d) ?? 0) + (Number(s.totalHours) || 0));
      periodHours[getPeriodFromStart(s.startTime)] += Number(s.totalHours) || 0;
      if (s.batchName) batches.add(s.batchName);
    }
    const peakDays = Array.from(dayHours.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([d]) => d);

    const maxPeriodVal = Math.max(periodHours.Morning, periodHours.Afternoon, periodHours.Evening);
    let peakPeriod: HallForecastItem['peakPeriod'] = 'Balanced';
    if (maxPeriodVal > 0 && baseHours > 0) {
      if (periodHours.Morning === maxPeriodVal && periodHours.Morning / baseHours >= 0.45) {
        peakPeriod = 'Morning';
      } else if (periodHours.Afternoon === maxPeriodVal && periodHours.Afternoon / baseHours >= 0.45) {
        peakPeriod = 'Afternoon';
      } else if (periodHours.Evening === maxPeriodVal && periodHours.Evening / baseHours >= 0.45) {
        peakPeriod = 'Evening';
      }
    }

    // Projection model:
    // Blend confirmed bookings with baseline run-rate adjusted for continuing vs ending series + seasonality.
    // Further horizons rely more on typical recurring campus utilization + intake seasonality.
    const seriesTurnoverAdjustment =
      hallSeriesIds.length > 0 && monthsAhead >= 2
        ? Math.max(0.75, 1 - (endingBeforeTargetCount / hallSeriesIds.length) * 0.14)
        : 1.0;

    // Slight growth/decay factor depending on distance ahead
    const horizonConfidenceWeight =
      monthsAhead === 0 ? 1.0 : monthsAhead <= 2 ? 0.96 : monthsAhead <= 6 ? 0.92 : 0.88;

    const trendProjectedPct =
      baselineOccupancyPct * seasonality * seriesTurnoverAdjustment * horizonConfidenceWeight;

    // Always at least as high as already-confirmed bookings
    const rawProjectedPct =
      monthsAhead === 0
        ? Math.max(confirmedOccupancyPct, baselineOccupancyPct)
        : Math.max(
            confirmedOccupancyPct,
            confirmedOccupancyPct > 0
              ? confirmedOccupancyPct * 0.45 + trendProjectedPct * 0.55
              : trendProjectedPct
          );

    const projectedOccupancyPct =
      hall.status === 'Maintenance' ? 0 : clampPct(rawProjectedPct);
    const projectedWeeklyHours =
      hall.status === 'Maintenance'
        ? 0
        : Math.round(((projectedOccupancyPct / 100) * targetMonthCapHours / 4.33) * 10) / 10;

    let forecastStatus: ForecastStatus = 'likely-free';
    if (hall.status === 'Maintenance') {
      forecastStatus = 'maintenance';
    } else if (projectedOccupancyPct >= 70 || confirmedOccupancyPct >= 70) {
      forecastStatus = 'full-risk';
    } else if (projectedOccupancyPct >= 35 || confirmedOccupancyPct >= 35) {
      forecastStatus = 'moderate';
    }

    let insightTag = 'Open Capacity';
    if (hall.status === 'Maintenance') {
      insightTag = 'Under Maintenance';
    } else if (confirmedOccupancyPct >= 65) {
      insightTag = 'Heavily Booked';
    } else if (projectedOccupancyPct >= 70) {
      insightTag = 'High Demand Expected';
    } else if (endingBeforeTargetCount > 0 && continuingSeriesCount === 0 && baseHours > 0) {
      insightTag = 'Current Series Ending';
    } else if (baseHours === 0 && confirmedTargetHours === 0) {
      insightTag = 'Unused / Ready';
    } else if (projectedOccupancyPct >= 35) {
      insightTag = 'Steady Usage';
    }

    return {
      facilityId: hall.facilityId,
      hallName: hall.name,
      category: hall.category,
      capacity: hall.capacity,
      status: hall.status,
      forecastStatus,
      baselineWeeklyHours,
      baselineOccupancyPct,
      confirmedTargetHours,
      confirmedTargetSessions,
      confirmedOccupancyPct,
      projectedWeeklyHours,
      projectedOccupancyPct,
      monthlyCapacityHours: targetMonthCapHours,
      recurringSeriesCount: hallSeriesIds.length,
      continuingSeriesCount,
      endingBeforeTargetCount,
      trendDeltaPct: projectedOccupancyPct - baselineOccupancyPct,
      peakDays,
      peakPeriod,
      insightTag,
      uniqueBatchesBaseline: batches.size,
    };
  });

  // Monthly trajectory curve (Month 0 .. target monthsAhead, capped to 12 points for clarity)
  const trajectorySpan = Math.min(12, Math.max(3, monthsAhead));
  const activeOperationalHalls = hallItems.filter((h) => h.status !== 'Maintenance');
  const hallCountForAvg = Math.max(1, activeOperationalHalls.length);

  const trajectory: MonthlyTrajectoryPoint[] = [];
  for (let i = 0; i <= trajectorySpan; i++) {
    const mKey = addMonthsToKey(today, i);
    const { start, end } = getMonthBounds(mKey);
    const mCapPerHall = computeMonthCapacityHours(mKey, dayScope);
    const mSeason = getIntakeSeasonalityFactor(mKey);

    const hallIds = new Set(activeOperationalHalls.map((h) => h.facilityId));
    const mSchedules = activeSchedules.filter(
      (s) =>
        hallIds.has(s.classroomId) &&
        s.scheduleDate >= start &&
        s.scheduleDate <= end &&
        matchesDayScope(s.scheduleDate, dayScope)
    );
    const mConfirmedHours = Math.round(
      mSchedules.reduce((sum, s) => sum + (Number(s.totalHours) || 0), 0) * 10
    ) / 10;
    const totalCap = mCapPerHall * hallCountForAvg;
    const confirmedAvgPct = clampPct((mConfirmedHours / Math.max(1, totalCap)) * 100);

    const avgBase =
      activeOperationalHalls.reduce((s, h) => s + h.baselineOccupancyPct, 0) / hallCountForAvg;
    const hWeight = i === 0 ? 1.0 : i <= 2 ? 0.97 : i <= 6 ? 0.93 : 0.9;
    const projectedAvgPct = clampPct(
      Math.max(confirmedAvgPct, avgBase * mSeason * hWeight)
    );

    trajectory.push({
      monthKey: mKey,
      label: formatMonthKeyShort(mKey),
      monthsAhead: i,
      confirmedAvgPct,
      projectedAvgPct,
      confirmedSessions: mSchedules.length,
      confirmedHours: mConfirmedHours,
      totalCapacityHours: Math.round(totalCap),
    });
  }

  // Honest data confidence assessment
  let confidence: ForecastDataset['confidence'] = 'Low';
  let confidenceReason = 'Very few scheduled classes found; projections are indicative only.';
  if (baselineSchedules.length >= 60 && monthsAhead <= 4) {
    confidence = 'High';
    confidenceReason = `Strong recent timetable history (${baselineSchedules.length} classes in baseline) for a near-term ${monthsAhead}-month window.`;
  } else if (baselineSchedules.length >= 25 && monthsAhead <= 6) {
    confidence = 'Medium';
    confidenceReason = `Good baseline activity (${baselineSchedules.length} classes), though future intake timetables beyond current bookings are projected from trends.`;
  } else if (baselineSchedules.length >= 15) {
    confidence = 'Medium';
    confidenceReason = `Based on ${baselineSchedules.length} recent classes. Long-range (${monthsAhead}-month) forecasts reflect seasonal intake trends plus any locked-in future bookings.`;
  }

  const fullRiskCount = hallItems.filter((h) => h.forecastStatus === 'full-risk').length;
  const moderateCount = hallItems.filter((h) => h.forecastStatus === 'moderate').length;
  const likelyFreeCount = hallItems.filter((h) => h.forecastStatus === 'likely-free').length;
  const maintenanceCount = hallItems.filter((h) => h.forecastStatus === 'maintenance').length;

  const avgBaselinePct = clampPct(
    activeOperationalHalls.reduce((s, h) => s + h.baselineOccupancyPct, 0) / hallCountForAvg
  );
  const avgConfirmedPct = clampPct(
    activeOperationalHalls.reduce((s, h) => s + h.confirmedOccupancyPct, 0) / hallCountForAvg
  );
  const avgProjectedPct = clampPct(
    activeOperationalHalls.reduce((s, h) => s + h.projectedOccupancyPct, 0) / hallCountForAvg
  );
  const totalConfirmedTargetHours =
    Math.round(hallItems.reduce((s, h) => s + h.confirmedTargetHours, 0) * 10) / 10;
  const totalConfirmedTargetSessions = hallItems.reduce(
    (s, h) => s + h.confirmedTargetSessions,
    0
  );

  return {
    generatedAt: new Date().toISOString(),
    today,
    targetMonthKey,
    targetMonthLabel: formatMonthKeyLong(targetMonthKey),
    monthsAhead,
    dayScope,
    minCapacity,
    confidence,
    confidenceReason,
    baselineWeeksAnalyzed: effWeeks,
    baselineTotalSchedules: baselineSchedules.length,
    totalFutureConfirmedSchedules,
    halls: hallItems,
    trajectory,
    summary: {
      totalHalls: hallItems.length,
      fullRiskCount,
      moderateCount,
      likelyFreeCount,
      maintenanceCount,
      avgBaselinePct,
      avgConfirmedPct,
      avgProjectedPct,
      totalConfirmedTargetHours,
      totalConfirmedTargetSessions,
    },
  };
}
