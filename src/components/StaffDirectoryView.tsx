import { useMemo, useState } from 'react';
import { Search, CalendarPlus, Building2 } from 'lucide-react';
import {
  ALL_DEPARTMENTS,
  getDepartmentTone,
  getGroupedLecturers,
} from '../data/bcasDirectory';
import { Lecturer, ScheduleDoc } from '../types';
import { calculateLecturerMonthlyWorkload, todayISO } from '../lib/schedulerEngine';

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

  const totalVisible = filteredGroups.reduce((s, g) => s + g.lecturers.length, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
          Academic Staff Directory
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          All {lecturers.length} BCAS lecturers grouped by department and ranked from HOD to Visiting Faculty with live monthly norm tracking.
        </p>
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
