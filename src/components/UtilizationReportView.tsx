import { Fragment, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Search,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getDepartmentTone } from '../data/bcasDirectory';
import {
  DepartmentUtilizationSummary,
  InternalLecturerUtilization,
  MONTH_FULL,
  MONTH_SHORT,
  UtilizationHoursBasis,
  UtilizationMode,
  computeUtilizationReport,
  exportAnnualUtilizationExcel,
  exportDeptSummaryExcel,
  exportMonthlyCumulativeExcel,
  getAvailableYears,
} from '../lib/utilizationEngine';
import { Lecturer, ScheduleDoc } from '../types';
import { ReportGenerationLoader } from './SmartLoader';

interface UtilizationReportViewProps {
  schedules: ScheduleDoc[];
  lecturers: Lecturer[];
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type TableTab = 'all' | 'achieved' | 'below' | 'summary' | 'annual';

const SHORT_DEPT_LABELS: Record<string, string> = {
  'Business Management': 'Business',
  Computing: 'Computing',
  'Construction & Built Environment': 'Construction',
  'Early Childhood Development': 'Early Child.',
  'Hotel Management': 'Hotel Mgmt',
  Languages: 'Languages',
  Law: 'Law',
  Nursing: 'Nursing',
  Psychology: 'Psychology',
  'Biomedical Science': 'Biomedical',
  'Foundation & Access': 'Foundation',
  Unassigned: 'Unassigned',
};

function shortDept(name: string): string {
  return SHORT_DEPT_LABELS[name] || (name.length > 13 ? `${name.slice(0, 12)}…` : name);
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

function ChartTooltipBox({
  active,
  payload,
  label,
  unit = 'hrs',
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
  unit?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-[#112238] text-white text-xs rounded-lg px-3 py-2 shadow-lg border border-white/10 space-y-1">
      {label && <div className="font-semibold text-slate-200 pb-1 border-b border-white/10">{label}</div>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color || '#38bdf8' }}
            />
            <span>{entry.name}</span>
          </span>
          <span className="font-mono font-bold tabular-nums">
            {Number(entry.value ?? 0).toFixed(1)} {unit}
          </span>
        </div>
      ))}
    </div>
  );
}

function PieTooltipBox({
  active,
  payload,
  unit = 'lecturers',
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; payload?: { pct?: number; color?: string } }>;
  unit?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="bg-[#112238] text-white text-xs rounded-lg px-3 py-2 shadow-lg border border-white/10">
      <div className="flex items-center gap-2 font-semibold">
        <span
          className="w-2.5 h-2.5 rounded-full"
          style={{ backgroundColor: item.payload?.color || '#38bdf8' }}
        />
        <span>{item.name}</span>
      </div>
      <div className="font-mono mt-1 tabular-nums text-slate-200">
        {Number(item.value ?? 0)} {unit}
        {item.payload?.pct !== undefined ? ` (${item.payload.pct.toFixed(1)}%)` : ''}
      </div>
    </div>
  );
}

export function UtilizationReportView({
  schedules,
  lecturers,
  onToast,
}: UtilizationReportViewProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [mode, setMode] = useState<UtilizationMode>('monthly');
  const [hoursBasis, setHoursBasis] = useState<UtilizationHoursBasis>('active');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<TableTab>('all');
  const [exportLoader, setExportLoader] = useState<{ open: boolean; title: string }>({
    open: false,
    title: '',
  });

  const years = useMemo(() => getAvailableYears(schedules), [schedules]);

  const internalDepartments = useMemo(() => {
    const depts = new Set<string>();
    for (const l of lecturers) {
      if (l.facultyType === 'Internal' && l.status !== 'Inactive') {
        depts.add(l.department || 'Unassigned');
      }
    }
    return Array.from(depts).sort((a, b) => {
      if (a === 'Unassigned') return 1;
      if (b === 'Unassigned') return -1;
      return a.localeCompare(b);
    });
  }, [lecturers]);

  const report = useMemo(
    () =>
      computeUtilizationReport({
        schedules,
        lecturers,
        year,
        month,
        mode,
        hoursBasis,
        departmentFilter,
      }),
    [schedules, lecturers, year, month, mode, hoursBasis, departmentFilter]
  );

  const currLabel = `${MONTH_SHORT[report.month - 1]} ${report.year}`;
  const prevLabel = `${MONTH_SHORT[report.prevMonth - 1]} ${report.prevYear}`;
  const periodTitle =
    mode === 'monthly'
      ? `${MONTH_FULL[report.month - 1]} ${report.year}`
      : mode === 'ytd'
        ? `Cumulative Jan–${MONTH_SHORT[report.month - 1]} ${report.year}`
        : `Annual ${report.year} (12 Months)`;

  // Filtered departments for search bar
  const filteredDepartments: DepartmentUtilizationSummary[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.departments
      .map((d) => {
        const matched = q
          ? d.lecturers.filter(
              (r) =>
                r.lecturer.name.toLowerCase().includes(q) ||
                r.lecturer.id.toLowerCase().includes(q) ||
                r.lecturer.designation.toLowerCase().includes(q) ||
                r.department.toLowerCase().includes(q)
            )
          : d.lecturers;
        return { ...d, lecturers: matched };
      })
      .filter((d) => d.lecturers.length > 0);
  }, [report.departments, searchQuery]);

  // Chart datasets
  const normPieData = useMemo(() => {
    const total = Math.max(1, report.totals.lecturerCount);
    return [
      {
        name: 'Norm Achieved',
        value: report.totals.achievedCount,
        pct: (report.totals.achievedCount / total) * 100,
        color: '#059669',
      },
      {
        name: 'Below Norm',
        value: report.totals.belowNormCount,
        pct: (report.totals.belowNormCount / total) * 100,
        color: '#e11d48',
      },
    ].filter((d) => d.value > 0);
  }, [report.totals]);

  const deptSharePieData = useMemo(() => {
    const activeDepts = report.departments.filter((d) => d.totalHours > 0);
    const totalHrs = activeDepts.reduce((s, d) => s + d.totalHours, 0);
    return activeDepts.map((d) => ({
      name: d.department,
      shortName: shortDept(d.department),
      value: d.totalHours,
      pct: totalHrs > 0 ? (d.totalHours / totalHrs) * 100 : 0,
      color: d.colorHex,
    }));
  }, [report.departments]);

  const deptCurrVsPrevData = useMemo(
    () =>
      report.departments.map((d) => ({
        dept: shortDept(d.department),
        fullDept: d.department,
        [prevLabel]: d.prevMonthHours,
        [currLabel]: d.currentMonthHours,
      })),
    [report.departments, prevLabel, currLabel]
  );

  const deptVsNormData = useMemo(
    () =>
      report.departments.map((d) => ({
        dept: shortDept(d.department),
        fullDept: d.department,
        Actual: d.totalHours,
        'Norm Target': d.targetNormTotal,
      })),
    [report.departments]
  );

  const monthlyTrendData = useMemo(() => {
    const monthlyNormTotal = report.lecturers.reduce((s, r) => s + r.monthlyNorm, 0);
    return MONTH_SHORT.map((m, i) => ({
      month: m,
      Hours: report.totals.monthlyTotals[i] ?? 0,
      Norm: Math.round(monthlyNormTotal * 10) / 10,
    }));
  }, [report.totals.monthlyTotals, report.lecturers]);

  const runExport = (title: string, fn: () => void, successMsg: string) => {
    setExportLoader({ open: true, title });
    window.setTimeout(() => {
      try {
        fn();
        onToast(successMsg, 'success');
      } catch (err) {
        onToast(
          err instanceof Error ? err.message : 'Unable to generate Excel report.',
          'error'
        );
      } finally {
        setExportLoader({ open: false, title: '' });
      }
    }, 300);
  };

  const renderLecturerTable = (filterMode: 'all' | 'achieved' | 'below') => {
    const groups = filteredDepartments
      .map((d) => ({
        ...d,
        list:
          filterMode === 'achieved'
            ? d.lecturers.filter((r) => r.achieved)
            : filterMode === 'below'
              ? d.lecturers.filter((r) => !r.achieved)
              : d.lecturers,
      }))
      .filter((d) => d.list.length > 0);

    if (groups.length === 0) {
      return (
        <div className="p-10 text-center text-sm text-slate-500">
          No internal lecturers match this filter for {periodTitle}.
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <th className="py-2.5 pl-4 pr-3 min-w-[210px]">Internal Lecturer</th>
              <th className="py-2.5 px-2 min-w-[140px]">Designation</th>
              <th className="py-2.5 px-2 text-right">Prev ({prevLabel})</th>
              <th className="py-2.5 px-2 text-right">Actual Hrs</th>
              <th className="py-2.5 px-2 text-right">Norm Target</th>
              <th className="py-2.5 px-2 text-right">Variance</th>
              <th className="py-2.5 px-3 min-w-[140px]">Progress</th>
              <th className="py-2.5 px-2 text-right">Util %</th>
              <th className="py-2.5 pl-2 pr-4 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {groups.map((dept) => {
              const tone = getDepartmentTone(dept.department);
              const subHours = Math.round(dept.list.reduce((s, r) => s + r.hours, 0) * 10) / 10;
              const subNorm = Math.round(dept.list.reduce((s, r) => s + r.targetNorm, 0) * 10) / 10;
              const subPct = subNorm > 0 ? Math.round((subHours / subNorm) * 1000) / 10 : 0;
              return (
                <Fragment key={dept.department}>
                  <tr className={`${tone.bg} border-y border-slate-200`}>
                    <td colSpan={9} className="py-2 px-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-bold text-slate-900">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tone.hex }} />
                          <span>Department of {dept.department}</span>
                          <span className="text-[11px] font-medium text-slate-600">
                            ({dept.list.length} internal)
                          </span>
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                          {subHours}h / {subNorm}h ({subPct}%)
                        </span>
                      </div>
                    </td>
                  </tr>
                  {dept.list.map((r: InternalLecturerUtilization) => {
                    const barPct = Math.min(100, Math.max(0, r.utilizationPct));
                    return (
                      <tr key={r.lecturer.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="font-semibold text-slate-900">{r.lecturer.name}</div>
                          <div className="text-[10.5px] font-mono text-slate-400">{r.lecturer.id}</div>
                        </td>
                        <td className="py-2.5 px-2 text-slate-600">{r.lecturer.designation}</td>
                        <td className="py-2.5 px-2 text-right font-mono text-slate-500 tabular-nums">
                          {r.prevMonthHours.toFixed(1)}h
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {r.hours.toFixed(1)}h
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-slate-600 tabular-nums">
                          {r.targetNorm.toFixed(1)}h
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums ${
                            r.variance >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {r.variance > 0 ? '+' : ''}
                          {r.variance.toFixed(1)}h
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                r.achieved ? 'bg-emerald-600' : 'bg-rose-500'
                              }`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-800">
                          {r.utilizationPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold border whitespace-nowrap ${
                              r.achieved
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-rose-50 border-rose-200 text-rose-800'
                            }`}
                          >
                            {r.achieved ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                Achieved
                              </>
                            ) : (
                              <>
                                <AlertTriangle className="w-3 h-3" />
                                Below Norm
                              </>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Internal Lecturer Utilization
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track norm hours achievement for <strong>Internal lecturers only</strong>, grouped department-wise with monthly cumulative, annual, and current-vs-previous summaries.
          </p>
        </div>

        {/* Excel Export Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              runExport(
                'Building Monthly Cumulative Utilization Workbook...',
                () => exportMonthlyCumulativeExcel(report),
                `Downloaded ${currLabel} cumulative utilization Excel (with separate Norm Achieved & Below Norm sheets).`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Monthly Cumulative Excel</span>
          </button>

          <button
            type="button"
            onClick={() =>
              runExport(
                `Building Annual ${year} 12-Month Report...`,
                () => exportAnnualUtilizationExcel(report),
                `Downloaded ${year} annual utilization Excel with all 12 months breakdown.`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#112238] hover:bg-[#1e3a5f] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Annual {year} Excel</span>
          </button>

          <button
            type="button"
            onClick={() =>
              runExport(
                'Building Department Summary Workbook...',
                () => exportDeptSummaryExcel(report),
                `Downloaded ${currLabel} vs ${prevLabel} department summary Excel.`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-[#1e3a5f] border border-slate-300 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Summary Excel</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        {/* Mode Switcher */}
        <div className="inline-flex bg-slate-100 rounded-lg p-1 border border-slate-200">
          {(
            [
              ['monthly', 'Monthly'],
              ['ytd', 'Cumulative YTD'],
              ['annual', 'Annual (12M)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === id
                  ? 'bg-[#112238] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="Select year"
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-semibold text-slate-800"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          {mode !== 'annual' && (
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              aria-label="Select month"
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-semibold text-slate-800"
            >
              {MONTH_FULL.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
          )}

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter department"
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-medium text-slate-700"
          >
            <option value="All">All Departments</option>
            {internalDepartments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={hoursBasis}
            onChange={(e) => setHoursBasis(e.target.value as UtilizationHoursBasis)}
            aria-label="Hours calculation basis"
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-medium text-slate-700"
          >
            <option value="active">All Active Hours (Scheduled + Completed)</option>
            <option value="completed">Completed Hours Only</option>
          </select>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Internal Lecturers</span>
            <Users className="w-4 h-4 text-[#1e3a5f]" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {report.totals.lecturerCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {report.departments.length} department{report.departments.length === 1 ? '' : 's'} · Visiting excluded
          </div>
        </div>

        <div className="bg-white border border-emerald-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-800">
            <span>Norm Hours Achieved</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-bold text-emerald-700 mt-1.5 tabular-nums">
            {report.totals.achievedCount}
          </div>
          <div className="text-[11px] text-emerald-700/80 mt-1 font-medium tabular-nums">
            {report.totals.achievedPct.toFixed(1)}% of internal faculty met target
          </div>
        </div>

        <div className="bg-white border border-rose-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-rose-800">
            <span>Below Norm Target</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-3xl font-bold text-rose-700 mt-1.5 tabular-nums">
            {report.totals.belowNormCount}
          </div>
          <div className="text-[11px] text-rose-700/80 mt-1 font-medium tabular-nums">
            {(100 - report.totals.achievedPct).toFixed(1)}% still need hours ({periodTitle})
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Hours ({mode === 'monthly' ? currLabel : mode === 'ytd' ? 'YTD' : year})</span>
            <Clock className="w-4 h-4 text-[#1e3a5f]" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {report.totals.totalHours.toFixed(1)}
            <span className="text-sm font-medium text-slate-400 ml-1">hrs</span>
          </div>
          <div className="text-[11px] mt-1 flex items-center gap-1.5 font-medium tabular-nums">
            {mode === 'monthly' ? (
              <>
                <span
                  className={`inline-flex items-center gap-0.5 ${
                    report.totals.momDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {report.totals.momDelta >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {report.totals.momDelta > 0 ? '+' : ''}
                  {report.totals.momDelta.toFixed(1)}h
                </span>
                <span className="text-slate-500">
                  vs {prevLabel} ({report.totals.prevMonthHours.toFixed(1)}h)
                </span>
              </>
            ) : (
              <span className="text-slate-600">
                Target: {report.totals.targetNormTotal.toFixed(1)}h ({report.totals.utilizationPct.toFixed(1)}%)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Analytics Charts Grid (2 Pie/Donut + 2 Bar Charts) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Donut 1: Norm Achievement Split */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-slate-900">Norm Achievement Split</h2>
            <p className="text-xs text-slate-500">{periodTitle} · Internal lecturers achieved vs below norm</p>
          </div>
          {normPieData.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex items-center justify-center text-xs text-slate-400">
              No internal lecturers in this filter.
            </div>
          ) : (
            <div className="relative h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={normPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={64}
                    outerRadius={96}
                    paddingAngle={3}
                  >
                    {normPieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip content={<PieTooltipBox unit="lecturers" />} />
                  <Legend
                    verticalAlign="bottom"
                    iconType="circle"
                    wrapperStyle={{ fontSize: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
                <div className="text-2xl font-bold text-slate-900 tabular-nums">
                  {report.totals.achievedPct.toFixed(0)}%
                </div>
                <div className="text-[10.5px] font-medium text-slate-500">Achieved</div>
              </div>
            </div>
          )}
        </div>

        {/* Donut 2: Department Share of Hours */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-slate-900">Department Share of Working Hours</h2>
            <p className="text-xs text-slate-500">{periodTitle} · Total internal teaching hours distributed by department</p>
          </div>
          {deptSharePieData.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex items-center justify-center text-xs text-slate-400">
              No scheduled hours recorded for {periodTitle}.
            </div>
          ) : (
            <div className="h-[260px] w-full flex flex-col sm:flex-row items-center gap-3">
              <div className="w-full sm:w-[58%] h-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={deptSharePieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={94}
                      paddingAngle={2}
                    >
                      {deptSharePieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltipBox unit="hrs" />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full sm:w-[42%] max-h-[230px] overflow-y-auto space-y-1.5 pr-1 text-xs">
                {deptSharePieData.map((d) => (
                  <div key={d.name} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                      <span className="text-slate-700 truncate" title={d.name}>
                        {d.shortName}
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                      {d.value.toFixed(1)}h
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bar Chart 1: Current Month vs Previous Month by Department */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Current vs Previous Month by Department
              </h2>
              <p className="text-xs text-slate-500">
                {currLabel} compared against {prevLabel} total internal hours
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-[#1e3a5f] shrink-0" />
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={deptCurrVsPrevData}
                margin={{ top: 8, right: 12, left: -12, bottom: 26 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="dept"
                  tick={{ fontSize: 10.5, fill: '#475569' }}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={48}
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip content={<ChartTooltipBox unit="hrs" />} />
                <Legend verticalAlign="top" wrapperStyle={{ fontSize: '12px', paddingBottom: '8px' }} />
                <Bar dataKey={prevLabel} fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={26} />
                <Bar dataKey={currLabel} fill="#1e3a5f" radius={[4, 4, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Bar Chart 2: Actual vs Norm Target OR Annual 12-Month Trend */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-3">
            <h2 className="text-sm font-bold text-slate-900">
              {mode === 'annual'
                ? `12-Month Campus Hours Trend (${year})`
                : `Actual Hours vs Norm Target (${periodTitle})`}
            </h2>
            <p className="text-xs text-slate-500">
              {mode === 'annual'
                ? 'Monthly total internal hours across Jan–Dec against monthly norm benchmark'
                : 'Department actual teaching hours compared to combined internal norm target'}
            </p>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {mode === 'annual' ? (
                <BarChart
                  data={monthlyTrendData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip content={<ChartTooltipBox unit="hrs" />} />
                  <ReferenceLine
                    y={monthlyTrendData[0]?.Norm ?? 0}
                    stroke="#e11d48"
                    strokeDasharray="4 4"
                    label={{ value: 'Monthly Norm', position: 'insideTopRight', fontSize: 10, fill: '#e11d48' }}
                  />
                  <Bar dataKey="Hours" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              ) : (
                <BarChart
                  data={deptVsNormData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 26 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="dept"
                    tick={{ fontSize: 10.5, fill: '#475569' }}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip content={<ChartTooltipBox unit="hrs" />} />
                  <Legend verticalAlign="top" wrapperStyle={{ fontSize: '12px', paddingBottom: '8px' }} />
                  <Bar dataKey="Norm Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="Actual" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={26} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Detailed Tabbed Tables */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All Internal (${report.totals.lecturerCount})`],
                ['achieved', `Norm Achieved (${report.totals.achievedCount})`],
                ['below', `Below Norm (${report.totals.belowNormCount})`],
                ['summary', 'Curr vs Prev Summary'],
                ['annual', `Annual 12-Month (${year})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === id
                    ? id === 'achieved'
                      ? 'bg-emerald-700 text-white'
                      : id === 'below'
                        ? 'bg-rose-700 text-white'
                        : 'bg-[#112238] text-white'
                    : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab !== 'summary' && (
            <div className="relative w-full lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search lecturer or ID..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
          )}
        </div>

        {activeTab === 'all' && renderLecturerTable('all')}
        {activeTab === 'achieved' && renderLecturerTable('achieved')}
        {activeTab === 'below' && renderLecturerTable('below')}

        {activeTab === 'summary' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 pl-4 pr-3 min-w-[210px]">Department</th>
                  <th className="py-2.5 px-2 text-right">Internal Staff</th>
                  <th className="py-2.5 px-2 text-right">Prev ({prevLabel})</th>
                  <th className="py-2.5 px-2 text-right">Curr ({currLabel})</th>
                  <th className="py-2.5 px-2 text-right">MoM Change</th>
                  <th className="py-2.5 px-2 text-right">Achieved</th>
                  <th className="py-2.5 px-2 text-right">Below Norm</th>
                  <th className="py-2.5 pl-2 pr-4 text-right">Month Util %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.departments.map((d) => {
                  const mNorm = d.lecturers.reduce((s, r) => s + r.monthlyNorm, 0);
                  const mAch = d.lecturers.filter((r) => r.currentMonthHours >= r.monthlyNorm).length;
                  const mBelow = d.lecturerCount - mAch;
                  const mUtil = mNorm > 0 ? (d.currentMonthHours / mNorm) * 100 : 0;
                  return (
                    <tr key={d.department} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-4 pr-3 font-semibold text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.colorHex }} />
                          <span>{d.department}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">{d.lecturerCount}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-500 tabular-nums">
                        {d.prevMonthHours.toFixed(1)}h
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {d.currentMonthHours.toFixed(1)}h
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums ${
                          d.momDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {d.momDelta > 0 ? '+' : ''}
                        {d.momDelta.toFixed(1)}h
                        {d.momPctChange !== null ? ` (${d.momPctChange > 0 ? '+' : ''}${d.momPctChange}%)` : ''}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-700 font-semibold tabular-nums">
                        {mAch}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-rose-700 font-semibold tabular-nums">
                        {mBelow}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-mono font-semibold tabular-nums">
                        {mUtil.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-[#112238] text-white font-bold">
                  <td className="py-2.5 pl-4 pr-3">GRAND TOTAL</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{report.totals.lecturerCount}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {report.totals.prevMonthHours.toFixed(1)}h
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {report.totals.currentMonthHours.toFixed(1)}h
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {report.totals.momDelta > 0 ? '+' : ''}
                    {report.totals.momDelta.toFixed(1)}h
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {report.lecturers.filter((r) => r.currentMonthHours >= r.monthlyNorm).length}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                    {report.lecturers.filter((r) => r.currentMonthHours < r.monthlyNorm).length}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-right font-mono tabular-nums">
                    {(() => {
                      const gn = report.lecturers.reduce((s, r) => s + r.monthlyNorm, 0);
                      return gn > 0 ? ((report.totals.currentMonthHours / gn) * 100).toFixed(1) : '0.0';
                    })()}
                    %
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'annual' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 pl-4 pr-2 sticky left-0 bg-slate-50 min-w-[180px] z-10">
                    Internal Lecturer
                  </th>
                  {MONTH_SHORT.map((m) => (
                    <th key={m} className="py-2.5 px-2 text-right whitespace-nowrap">
                      {m}
                    </th>
                  ))}
                  <th className="py-2.5 px-2 text-right whitespace-nowrap bg-slate-100">Total</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap bg-slate-100">Norm (12M)</th>
                  <th className="py-2.5 pl-2 pr-4 text-center whitespace-nowrap bg-slate-100">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDepartments.map((dept) => {
                  const tone = getDepartmentTone(dept.department);
                  return (
                    <Fragment key={dept.department}>
                      <tr className={`${tone.bg} border-y border-slate-200`}>
                        <td
                          colSpan={16}
                          className="py-1.5 px-4 font-bold text-slate-900"
                        >
                          <span className="inline-flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tone.hex }} />
                            <span>Department of {dept.department}</span>
                          </span>
                        </td>
                      </tr>
                      {dept.lecturers.map((r) => (
                        <tr key={r.lecturer.id} className="hover:bg-slate-50/70">
                          <td className="py-2 pl-4 pr-2 sticky left-0 bg-white font-semibold text-slate-900 whitespace-nowrap z-10">
                            {r.lecturer.name}
                          </td>
                          {r.monthlyBreakdown.map((v, idx) => (
                            <td
                              key={idx}
                              className={`py-2 px-2 text-right font-mono tabular-nums ${
                                v === 0
                                  ? 'text-slate-300'
                                  : v >= r.monthlyNorm
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-slate-700'
                              }`}
                            >
                              {v > 0 ? v.toFixed(1) : '–'}
                            </td>
                          ))}
                          <td className="py-2 px-2 text-right font-mono font-bold text-slate-900 bg-slate-50 tabular-nums">
                            {r.annualHours.toFixed(1)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-slate-500 bg-slate-50 tabular-nums">
                            {r.annualNorm.toFixed(1)}
                          </td>
                          <td className="py-2 pl-2 pr-4 text-center bg-slate-50">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${
                                r.annualAchieved
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {r.annualAchieved ? 'Achieved' : 'Below Norm'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ReportGenerationLoader
        open={exportLoader.open}
        reportTitle={exportLoader.title}
        format="xlsx"
      />
    </div>
  );
}
