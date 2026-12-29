import { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Info,
  Repeat,
  Search,
  Send,
  TrendingDown,
  TrendingUp,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  addMonthsToKey,
  buildHallForecast,
  ForecastDayScope,
  ForecastStatus,
} from '../lib/hallForecastEngine';
import { answerHallForecastQuestion, ForecastQueryAnswer } from '../lib/hallForecastQuery';
import { formatDateDisplay, todayISO } from '../lib/schedulerEngine';
import { Classroom, ScheduleDoc } from '../types';

interface HallForecastViewProps {
  classrooms: Classroom[];
  schedules: ScheduleDoc[];
}

const HORIZON_PRESETS = [
  { label: '+3 Months', months: 3 },
  { label: '+4 Months', months: 4 },
  { label: '+6 Months', months: 6 },
  { label: '+1 Year', months: 12 },
];

const STATUS_BADGE: Record<ForecastStatus, { label: string; className: string }> = {
  'full-risk': {
    label: 'Full Risk',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  moderate: {
    label: 'Moderate',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  'likely-free': {
    label: 'Likely Free',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  maintenance: {
    label: 'Maintenance',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export function HallForecastView({ classrooms, schedules }: HallForecastViewProps) {
  const today = todayISO();
  const minMonthKey = today.slice(0, 7);

  const [targetMonthKey, setTargetMonthKey] = useState(() => addMonthsToKey(today, 3));
  const [dayScope, setDayScope] = useState<ForecastDayScope>('all');
  const [minCapacity, setMinCapacity] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'all' | ForecastStatus>('all');
  const [sortBy, setSortBy] = useState<'proj-desc' | 'proj-asc' | 'cap-desc' | 'name'>('proj-desc');

  // Live English query analyzer state (runs locally over Firestore data)
  const [question, setQuestion] = useState('');
  const [askedQuestion, setAskedQuestion] = useState('');

  const forecast = useMemo(
    () =>
      buildHallForecast({
        classrooms,
        schedules,
        targetMonthKey,
        dayScope,
        minCapacity,
      }),
    [classrooms, schedules, targetMonthKey, dayScope, minCapacity]
  );

  const queryResult: ForecastQueryAnswer | null = useMemo(() => {
    if (!askedQuestion.trim()) return null;
    return answerHallForecastQuestion({
      question: askedQuestion,
      classrooms,
      schedules,
      defaultMonthKey: targetMonthKey,
      defaultDayScope: dayScope,
      defaultMinCapacity: minCapacity,
    });
  }, [askedQuestion, classrooms, schedules, targetMonthKey, dayScope, minCapacity]);

  const filteredHalls = useMemo(() => {
    const list =
      statusFilter === 'all'
        ? forecast.halls
        : forecast.halls.filter((h) => h.forecastStatus === statusFilter);
    return [...list].sort((a, b) => {
      if (sortBy === 'proj-desc') return b.projectedOccupancyPct - a.projectedOccupancyPct;
      if (sortBy === 'proj-asc') return a.projectedOccupancyPct - b.projectedOccupancyPct;
      if (sortBy === 'cap-desc') return b.capacity - a.capacity;
      return a.hallName.localeCompare(b.hallName);
    });
  }, [forecast.halls, statusFilter, sortBy]);

  const handleAsk = () => {
    const trimmed = question.trim();
    if (!trimmed) return;
    setAskedQuestion(trimmed);
  };

  const handleClear = () => {
    setQuestion('');
    setAskedQuestion('');
  };

  const confidenceColor =
    forecast.confidence === 'High'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
      : forecast.confidence === 'Medium'
        ? 'bg-amber-50 border-amber-200 text-amber-800'
        : 'bg-slate-100 border-slate-200 text-slate-700';

  const deltaFromNow = forecast.summary.avgProjectedPct - forecast.summary.avgBaselinePct;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Hall Occupancy Forecast
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Project which lecture halls will be fully occupied or free 3–12 months ahead using live bookings and recurring series turnover.
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shrink-0 ${confidenceColor}`}
          title={forecast.confidenceReason}
        >
          <CalendarClock className="w-3.5 h-3.5" />
          <span>Data Confidence: {forecast.confidence}</span>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Horizon Quick Presets */}
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Forecast Horizon
            </label>
            <div className="flex flex-wrap gap-1.5">
              {HORIZON_PRESETS.map((preset) => {
                const key = addMonthsToKey(today, preset.months);
                const active = targetMonthKey === key;
                return (
                  <button
                    key={preset.months}
                    type="button"
                    onClick={() => setTargetMonthKey(key)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#112238] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Month */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Target Month
            </label>
            <input
              type="month"
              value={targetMonthKey}
              min={minMonthKey}
              onChange={(e) => {
                if (e.target.value) setTargetMonthKey(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 tabular-nums"
            />
          </div>

          {/* Day Scope */}
          <div className="lg:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Day Pattern
            </label>
            <div className="grid grid-cols-3 bg-slate-100 p-0.5 rounded-lg text-xs">
              {(
                [
                  ['all', 'All Week'],
                  ['weekdays', 'Weekdays'],
                  ['weekends', 'Weekends'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDayScope(id)}
                  className={`py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    dayScope === id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Min Seats */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Minimum Seats
            </label>
            <select
              value={minCapacity}
              onChange={(e) => setMinCapacity(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value={0}>Any capacity</option>
              <option value={20}>20+ seats</option>
              <option value={30}>30+ seats</option>
              <option value={40}>40+ seats</option>
              <option value={60}>60+ seats</option>
            </select>
          </div>
        </div>
        <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <span>
            Forecasting <strong className="text-slate-700">{forecast.targetMonthLabel}</strong> ({forecast.monthsAhead}{' '}
            month{forecast.monthsAhead === 1 ? '' : 's'} ahead) · {forecast.confidenceReason}
          </span>
          <span className="font-mono text-slate-600 tabular-nums">
            {forecast.baselineTotalSchedules} baseline classes analyzed
          </span>
        </div>
      </div>

      {/* KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Projected Avg Load
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-[#112238] tabular-nums">
              {forecast.summary.avgProjectedPct}%
            </span>
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
                deltaFromNow > 0
                  ? 'text-rose-700'
                  : deltaFromNow < 0
                    ? 'text-emerald-700'
                    : 'text-slate-500'
              }`}
            >
              {deltaFromNow > 0 ? (
                <TrendingUp className="w-3 h-3" />
              ) : deltaFromNow < 0 ? (
                <TrendingDown className="w-3 h-3" />
              ) : null}
              {deltaFromNow > 0 ? `+${deltaFromNow}%` : `${deltaFromNow}%`} vs now
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Baseline now: {forecast.summary.avgBaselinePct}%
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Already Confirmed
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-sky-900 tabular-nums">
              {forecast.summary.avgConfirmedPct}%
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {forecast.summary.totalConfirmedTargetSessions} classes
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {forecast.summary.totalConfirmedTargetHours.toFixed(1)}h locked in {forecast.targetMonthLabel}
          </div>
        </div>

        <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-rose-800 uppercase tracking-wide">
            Full Risk / Tight
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-700 tabular-nums">
              {forecast.summary.fullRiskCount}
            </span>
            <span className="text-[11px] text-rose-700/80">
              of {forecast.summary.totalHalls} halls
            </span>
          </div>
          <div className="text-[11px] text-rose-800/80 mt-0.5">
            Projected ≥ 70% occupied
          </div>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">
            Likely Free Halls
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-700 tabular-nums">
              {forecast.summary.likelyFreeCount}
            </span>
            <span className="text-[11px] text-emerald-700/80">
              ready for intakes
            </span>
          </div>
          <div className="text-[11px] text-emerald-800/80 mt-0.5">
            Projected &lt; 35% occupied
          </div>
        </div>
      </div>

      {/* Main Split: Ask Your Data + Monthly Trajectory Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Live Data Query Panel */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="bg-[#112238] px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Search className="w-4.5 h-4.5 text-sky-200" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white leading-tight">
                  Ask Your Data
                </h2>
                <p className="text-[11px] text-sky-200/80">
                  Query live BCAS classrooms and schedules in plain English
                </p>
              </div>
            </div>

            {askedQuestion && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="p-5 flex-1 flex flex-col gap-4">
            {/* English Question Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAsk();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask any question about halls, months, days, times, seats, departments, or batches..."
                className="flex-1 px-3.5 py-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/25"
              />
              <button
                type="submit"
                disabled={!question.trim() || forecast.halls.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#112238] text-white text-xs font-semibold transition-colors disabled:opacity-50 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Ask</span>
              </button>
            </form>

            {!queryResult && (
              <div className="flex-1 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-8 text-center flex flex-col items-center justify-center">
                <Search className="w-6 h-6 text-[#1e3a5f]/60 mb-2" />
                <div className="text-sm font-bold text-slate-800">
                  Direct query over live timetable data
                </div>
                <p className="text-xs text-slate-500 mt-1 max-w-md leading-relaxed">
                  Type a question mentioning any month or horizon, day of week, time band (morning, afternoon, evening), seat count, hall name, department, lecturer, batch, or recurring series end dates. Answers are calculated directly from the current database.
                </p>
              </div>
            )}

            {queryResult && !queryResult.understood && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 space-y-2">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-amber-950">{queryResult.headline}</div>
                    <p className="text-xs text-amber-900 leading-relaxed">{queryResult.answer}</p>
                  </div>
                </div>
                <div className="text-[11px] text-amber-800/80 pt-1">
                  Question: &ldquo;{queryResult.question}&rdquo;
                </div>
              </div>
            )}

            {queryResult && queryResult.understood && (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      Question: <strong className="text-slate-700">&ldquo;{queryResult.question}&rdquo;</strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleClear}
                      className="text-[11px] text-[#1e3a5f] font-semibold hover:underline shrink-0"
                    >
                      Clear
                    </button>
                  </div>

                  {queryResult.detectedFilters.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {queryResult.detectedFilters.map((f) => (
                        <span
                          key={f}
                          className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10.5px] font-semibold text-slate-700"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-sm font-bold text-slate-900 pt-0.5">
                    {queryResult.headline}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{queryResult.answer}</p>
                </div>

                {queryResult.rows.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                      Matching Halls ({queryResult.rows.length})
                    </div>
                    <div className="grid grid-cols-1 gap-2 max-h-[340px] overflow-y-auto pr-1">
                      {queryResult.rows.map((row, idx) => {
                        const barClass =
                          row.tone === 'rose'
                            ? 'bg-rose-600'
                            : row.tone === 'amber'
                              ? 'bg-amber-500'
                              : row.tone === 'emerald'
                                ? 'bg-emerald-600'
                                : 'bg-slate-400';
                        const badgeClass =
                          row.tone === 'rose'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : row.tone === 'amber'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : row.tone === 'emerald'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200';
                        return (
                          <div
                            key={`${row.hallName}-${idx}`}
                            className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Building2 className="w-3.5 h-3.5 text-[#1e3a5f] shrink-0" />
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {row.hallName}
                                </span>
                                <span className="text-[10.5px] text-slate-500 truncate hidden sm:inline">
                                  {row.category}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 tabular-nums">
                                  <Users className="w-3 h-3" />
                                  {row.capacity}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10.5px] font-bold tabular-nums ${badgeClass}`}
                                >
                                  {row.metricLabel}
                                </span>
                              </div>
                            </div>
                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barClass}`}
                                style={{ width: `${Math.max(0, Math.min(100, row.metricPct))}%` }}
                              />
                            </div>
                            <div className="text-[11px] text-slate-600">{row.subText}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {queryResult.seriesDetails.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide flex items-center gap-1.5">
                      <Repeat className="w-3.5 h-3.5" />
                      <span>Recurring Series ({queryResult.seriesDetails.length})</span>
                    </div>
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden max-h-[240px] overflow-y-auto">
                      {queryResult.seriesDetails.map((s) => (
                        <div
                          key={s.seriesId}
                          className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{s.label}</div>
                            <div className="text-[11px] text-slate-500">
                              {s.hallName} · {s.sessionsCount} session{s.sessionsCount === 1 ? '' : 's'} · Last: {formatDateDisplay(s.lastDate)}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10.5px] font-bold shrink-0 ${
                              s.status === 'Ending'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-sky-50 text-sky-800 border-sky-200'
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {queryResult.note && (
                  <div className="text-[11px] text-slate-500 italic px-1">{queryResult.note}</div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Occupancy Trajectory Chart */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-bold text-slate-900">
              Month-by-Month Occupancy Outlook
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Solid bars show already-confirmed bookings; the trend line estimates expected load including intake seasonality.
            </p>
          </div>
          <div className="h-[290px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={forecast.trajectory}
                margin={{ top: 10, right: 12, left: -16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10.5, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 10.5, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '10px',
                    borderColor: '#cbd5e1',
                  }}
                  formatter={(value: unknown, name: unknown) => {
                    const num = typeof value === 'number' ? value : Number(value) || 0;
                    const label = name === 'confirmedAvgPct' ? 'Confirmed Booked' : 'Projected Load';
                    return [`${num}%`, label];
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                  formatter={(val) =>
                    val === 'confirmedAvgPct' ? 'Confirmed Booked %' : 'Projected Trend %'
                  }
                />
                <Bar
                  dataKey="confirmedAvgPct"
                  fill="#112238"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
                <Line
                  type="monotone"
                  dataKey="projectedAvgPct"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#059669', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between gap-2">
            <span>Physical halls analyzed: {forecast.summary.totalHalls}</span>
            <span className="tabular-nums">
              {forecast.totalFutureConfirmedSchedules} future classes in DB
            </span>
          </div>
        </section>
      </div>

      {/* Hall-by-Hall Forecast Matrix */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['all', `All (${forecast.halls.length})`],
                ['full-risk', `Full Risk (${forecast.summary.fullRiskCount})`],
                ['moderate', `Moderate (${forecast.summary.moderateCount})`],
                ['likely-free', `Likely Free (${forecast.summary.likelyFreeCount})`],
                ...(forecast.summary.maintenanceCount > 0
                  ? [['maintenance', `Maint. (${forecast.summary.maintenanceCount})`] as const]
                  : []),
              ] as Array<[typeof statusFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === id
                    ? id === 'full-risk'
                      ? 'bg-rose-700 text-white'
                      : id === 'moderate'
                        ? 'bg-amber-600 text-white'
                        : id === 'likely-free'
                          ? 'bg-emerald-700 text-white'
                          : 'bg-[#112238] text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="text-[11px] font-medium text-slate-500">Sort:</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="proj-desc">Highest Projected Load</option>
              <option value="proj-asc">Most Free First</option>
              <option value="cap-desc">Largest Capacity</option>
              <option value="name">Hall Name (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Hall</th>
                <th className="py-3 px-3 text-center">Seats</th>
                <th className="py-3 px-3 text-right">Now (Base)</th>
                <th className="py-3 px-3 text-right">Confirmed ({forecast.targetMonthLabel.slice(0, 3)})</th>
                <th className="py-3 px-4 w-52">Projected ({forecast.targetMonthLabel.slice(0, 3)})</th>
                <th className="py-3 px-3 text-center">Outlook</th>
                <th className="py-3 px-3">Series Signal</th>
                <th className="py-3 px-4">Peak Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredHalls.map((h) => {
                const badge = STATUS_BADGE[h.forecastStatus];
                const barColor =
                  h.forecastStatus === 'full-risk'
                    ? 'bg-rose-600'
                    : h.forecastStatus === 'moderate'
                      ? 'bg-amber-500'
                      : h.forecastStatus === 'maintenance'
                        ? 'bg-slate-400'
                        : 'bg-emerald-600';

                return (
                  <tr key={h.facilityId} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {h.status === 'Maintenance' ? (
                          <Wrench className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <Building2 className="w-3.5 h-3.5 text-[#1e3a5f] shrink-0" />
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">{h.hallName}</div>
                          <div className="text-[11px] text-slate-500">{h.category}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-slate-400" />
                        {h.capacity}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {h.baselineOccupancyPct}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-sky-900">{h.confirmedOccupancyPct}%</div>
                      {h.confirmedTargetSessions > 0 && (
                        <div className="text-[10px] text-slate-500">
                          {h.confirmedTargetSessions} cls
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {h.status === 'Maintenance' ? (
                        <span className="text-[11px] text-slate-500 italic">Offline</span>
                      ) : (
                        <>
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="font-bold text-slate-900">{h.projectedOccupancyPct}%</span>
                            <span className="text-slate-500">~{h.projectedWeeklyHours}h/wk</span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden relative">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.min(100, h.projectedOccupancyPct)}%` }}
                            />
                          </div>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[10.5px] font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-700">{h.insightTag}</div>
                      {h.recurringSeriesCount > 0 && (
                        <div className="text-[10.5px] text-slate-500 tabular-nums">
                          {h.continuingSeriesCount > 0 ? `${h.continuingSeriesCount} continuing` : ''}
                          {h.continuingSeriesCount > 0 && h.endingBeforeTargetCount > 0 ? ' · ' : ''}
                          {h.endingBeforeTargetCount > 0 ? `${h.endingBeforeTargetCount} ending` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-600 whitespace-nowrap">
                      {h.peakDays.length > 0 ? (
                        <span>
                          <strong className="text-slate-800">{h.peakDays.join(', ')}</strong> ·{' '}
                          {h.peakPeriod}
                        </span>
                      ) : (
                        <span className="text-slate-400">No recent peak</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredHalls.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No lecture halls match the selected filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
