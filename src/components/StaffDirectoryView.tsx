import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarPlus,
  Check,
  ChevronDown,
  FileSpreadsheet,
  Loader2,
  Search,
} from 'lucide-react';
import {
  ALL_DEPARTMENTS,
  getDepartmentTone,
  getGroupedLecturers,
} from '../data/bcasDirectory';
import { Lecturer, ScheduleDoc } from '../types';
import { calculateLecturerMonthlyWorkload, todayISO } from '../lib/schedulerEngine';
import { exportStaffDirectoryExcel } from '../lib/staffDirectoryExcel';

interface StaffDirectoryViewProps {
  lecturers: Lecturer[];
  schedules: ScheduleDoc[];
  canEdit: boolean;
  onScheduleForLecturer: (lecturerId: string) => void;
}

const RANK_LABELS: Record<number, string> = {
  1: 'HOD',
  2: 'Deputy HOD',
  3: 'Professor',
  4: 'Senior Lecturer Cum Coordinator',
  5: 'Lecturer Cum Coordinator',
  6: 'Asst. Lecturer Cum Coordinator',
  7: 'Internal Lecturer',
  8: 'Internal Assistant Lecturer',
  9: 'Visiting Lecturer',
};

export function StaffDirectoryView({ lecturers, schedules, canEdit, onScheduleForLecturer }: StaffDirectoryViewProps) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Internal' | 'Visiting'>('All');
  const [monthRef, setMonthRef] = useState(todayISO().slice(0, 7));
  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const grouped = useMemo(() => getGroupedLecturers(lecturers), [lecturers]);
  const dateForWorkload = `${monthRef}-01`;

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grouped
      .filter((g) => deptFilter === 'All' || g.department === deptFilter)
      .map((g) => ({
        department: g.department,
        lecturers: g.lecturers.filter((l) => {
          if (typeFilter !== 'All' && l.facultyType !== typeFilter) return false;
          if (q) {
            const hay = `${l.id} ${l.name} ${l.designation} ${l.department} ${l.email}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        }),
      }))
      .filter((g) => g.lecturers.length > 0);
  }, [grouped, deptFilter, typeFilter, search]);

  const filteredLecturers = useMemo(
    () => filteredGroups.flatMap((g) => g.lecturers),
    [filteredGroups]
  );
  const totalVisible = filteredLecturers.length;
  const hasFilters = Boolean(search.trim()) || deptFilter !== 'All' || typeFilter !== 'All';

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (deptFilter !== 'All') parts.push(deptFilter);
    if (typeFilter !== 'All') parts.push(`${typeFilter} Faculty`);
    if (search.trim()) parts.push(`Search "${search.trim()}"`);
    return parts.join(' · ');
  }, [deptFilter, typeFilter, search]);

  const handleExport = async (mode: 'filtered' | 'all') => {
    setMenuOpen(false);
    setExportError(null);
    setExportSuccess(null);
    const list = mode === 'all' ? lecturers : filteredLecturers;
    if (list.length === 0) {
      setExportError('No staff members to export with the current filter.');
      return;
    }
    setExporting(true);
    try {
      const filename = await exportStaffDirectoryExcel({
        lecturers: list,
        allLecturers: lecturers,
        schedules,
        monthRef,
        filterLabel: mode === 'filtered' && hasFilters ? filterSummary : undefined,
      });
      setExportSuccess(filename);
      window.setTimeout(() => setExportSuccess(null), 3500);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to generate Excel file.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Academic Staff Directory
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            All {lecturers.length} BCAS lecturers grouped by department and ranked from HOD to Visiting Faculty with live monthly norm tracking.
          </p>
        </div>

        {/* Excel Export Control */}
        <div className="relative shrink-0" ref={menuRef}>
          <div className="inline-flex rounded-lg shadow-xs overflow-hidden border border-emerald-800/20">
            <button
              type="button"
              disabled={exporting || (hasFilters ? totalVisible === 0 : lecturers.length === 0)}
              onClick={() => handleExport(hasFilters ? 'filtered' : 'all')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : exportSuccess ? (
                <Check className="w-4 h-4" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span>
                {exporting
                  ? 'Building Excel...'
                  : exportSuccess
                    ? 'Excel Downloaded'
                    : hasFilters
                      ? `Export Excel (${totalVisible})`
                      : 'Export Excel'}
              </span>
            </button>
            {hasFilters && (
              <button
                type="button"
                disabled={exporting}
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Choose Excel export scope"
                aria-expanded={menuOpen}
                className="inline-flex items-center px-2 bg-emerald-800 hover:bg-emerald-900 text-white border-l border-emerald-600/60 transition-colors disabled:opacity-50"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {menuOpen && (
            <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30 text-xs">
              <button
                type="button"
                disabled={totalVisible === 0}
                onClick={() => handleExport('filtered')}
                className="w-full text-left px-3.5 py-2 hover:bg-emerald-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="font-semibold text-slate-900">
                  Export Current View ({totalVisible})
                </div>
                <div className="text-[11px] text-slate-500 truncate">{filterSummary}</div>
              </button>
              <button
                type="button"
                onClick={() => handleExport('all')}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 border-t border-slate-100"
              >
                <div className="font-semibold text-slate-900">
                  Export All Staff ({lecturers.length})
                </div>
                <div className="text-[11px] text-slate-500">Full campus directory &amp; rosters</div>
              </button>
            </div>
          )}

          {exportError && (
            <p className="mt-1.5 text-[11px] text-rose-700 font-medium sm:text-right">{exportError}</p>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Search Staff</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, LEC code, designation, email..."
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
            <option value="All">All Departments (11)</option>
            {ALL_DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Faculty Type</label>
          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
            {(['All', 'Internal', 'Visiting'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Workload Month</label>
          <input
            type="month"
            value={monthRef}
            onChange={(e) => setMonthRef(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 tabular-nums"
          />
        </div>
        <div className="text-xs text-slate-500 pb-2 tabular-nums">
          {totalVisible} staff shown
        </div>
      </div>

      {/* Department Groups */}
      <div className="space-y-6">
        {filteredGroups.map((group) => {
          const tone = getDepartmentTone(group.department);
          return (
          <section
            key={group.department}
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className={`px-5 py-3.5 border-b flex items-center justify-between ${tone.bg} ${tone.border}`}>
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: tone.hex }}
                  aria-hidden="true"
                />
                <Building2 className={`w-4 h-4 ${tone.text}`} />
                <h2 className={`text-sm font-bold ${tone.text}`}>
                  {group.department === 'Unassigned'
                    ? 'Unassigned / No Department'
                    : `Department of ${group.department}`}
                </h2>
              </div>
              <span className={`text-xs tabular-nums ${tone.text}`}>
                {group.lecturers.length} member{group.lecturers.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-4">Lecturer</th>
                    <th className="py-2.5 px-4">Hierarchy Role</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4 text-right">Monthly Norm</th>
                    <th className="py-2.5 px-4 w-44">Scheduled Hours</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {group.lecturers.map((lec) => {
                    const wl = calculateLecturerMonthlyWorkload(lec.id, dateForWorkload, schedules, undefined, lecturers);
                    const isInternal = lec.facultyType === 'Internal';
                    const barColor = wl.percentage >= 100 ? 'bg-emerald-600' : tone.bar;
                    return (
                      <tr key={lec.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                          {lec.id}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {lec.name}
                            {lec.isCustom && (
                              <span className="ml-2 text-[11px] font-medium text-sky-700">· Added</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">{lec.email}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                          {lec.designation || RANK_LABELS[lec.rank] || 'Lecturer'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={isInternal ? 'text-[#1e3a5f] font-medium' : 'text-slate-600'}>
                            {lec.facultyType}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {isInternal ? `${lec.normHours.toFixed(0)}h/mo` : 'Flexible'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="font-semibold text-slate-800">{wl.totalHours.toFixed(1)}h</span>
                            <span className="text-slate-500">
                              {isInternal ? `${wl.percentage}%` : `${wl.sessionCount} cls`}
                            </span>
                          </div>
                          {isInternal && (
                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.min(100, wl.percentage)}%` }}
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => onScheduleForLecturer(lec.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1e3a5f] border border-slate-200 rounded-md hover:bg-slate-100"
                            >
                              <CalendarPlus className="w-3 h-3" />
                              Schedule
                            </button>
                          ) : (
                            <span className="text-slate-400">Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          );
        })}
        {filteredGroups.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No academic staff members match your search.
          </div>
        )}
      </div>
    </div>
  );
}
