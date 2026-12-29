import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Lock,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ALL_NAV_ITEMS, NAV_GROUPS } from '../data/navigationConfig';
import { AppView } from '../types';

interface SitemapViewProps {
  canEdit: boolean;
  onNavigate: (view: AppView) => void;
}

const QUICK_WORKFLOWS: Array<{
  title: string;
  subtitle: string;
  target: AppView;
  adminOnly?: boolean;
}> = [
  {
    title: 'Check what classes are LIVE now',
    subtitle: 'Open the Ground Floor lobby matrix',
    target: 'display',
  },
  {
    title: 'Check lecturer free slots & OFF days',
    subtitle: 'Official working-day rosters included',
    target: 'lecturer-finder',
  },
  {
    title: 'Forecast halls 3–12 months ahead',
    subtitle: 'Analyze future occupancy and ask live data questions',
    target: 'hall-forecast',
  },
  {
    title: 'Export Staff Directory to Excel',
    subtitle: 'Download styled 4-sheet workbook',
    target: 'staff',
  },
  {
    title: 'Mark attendance & allocate seats',
    subtitle: 'Updates Floor Display to LIVE & MARKED',
    target: 'tracker',
  },
  {
    title: 'Auto-assign conflict-free classes',
    subtitle: 'Bulk schedule across halls & slots',
    target: 'auto-scheduler',
    adminOnly: true,
  },
];

export function SitemapView({ canEdit, onNavigate }: SitemapViewProps) {
  const [search, setSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState<'all' | 'everyone' | 'admin'>('all');

  const totalPages = ALL_NAV_ITEMS.length;
  const adminOnlyCount = ALL_NAV_ITEMS.filter((i) => i.adminOnly).length;
  const everyoneCount = totalPages - adminOnlyCount;

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        if (accessFilter === 'everyone' && item.adminOnly) return false;
        if (accessFilter === 'admin' && !item.adminOnly) return false;
        if (!q) return true;
        const hay = `${item.label} ${item.description} ${g.label} ${item.headerBreadcrumb}`.toLowerCase();
        return hay.includes(q);
      }),
    })).filter((g) => g.items.length > 0);
  }, [search, accessFilter]);

  const visibleWorkflows = QUICK_WORKFLOWS.filter((w) => canEdit || !w.adminOnly);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            App Sitemap
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Every section of BCAS Campus Scheduler mapped out cleanly. Click any page to jump right there.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('user-manual')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#112238] hover:bg-[#1e3a5f] text-white text-xs font-semibold transition-colors shrink-0"
        >
          <BookOpen className="w-4 h-4 text-sky-300" />
          <span>Open User Tips &amp; Manual</span>
        </button>
      </div>

      {/* Role & Stats Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#112238] flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {totalPages} Pages · {NAV_GROUPS.length} Groups
            </div>
            <div className="text-[11px] text-slate-500">Full campus scheduling platform</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-emerald-800 tabular-nums">
              {everyoneCount} Open Pages
            </div>
            <div className="text-[11px] text-slate-500">Accessible to all signed-in staff</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-indigo-900 tabular-nums">
              {adminOnlyCount} Admin Tools
            </div>
            <div className="text-[11px] text-slate-500">
              {canEdit ? 'Unlocked on your Admin account' : 'Requires Admin role to open'}
            </div>
          </div>
        </div>
      </div>

      {/* Common Workflows */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
          What do you want to do?
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {visibleWorkflows.map((wf) => (
            <button
              key={wf.title}
              type="button"
              onClick={() => onNavigate(wf.target)}
              className="group text-left rounded-xl border border-slate-200 hover:border-[#1e3a5f] hover:bg-slate-50 px-3.5 py-3 transition-colors flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{wf.title}</div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">{wf.subtitle}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1e3a5f] group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          ))}
        </div>
      </section>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pages, tools, or tasks..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-xs self-start sm:self-auto">
          {(
            [
              ['all', 'All Pages'],
              ['everyone', 'All Users'],
              ['admin', 'Admin Only'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAccessFilter(id)}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                accessFilter === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Visual Tree Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filteredGroups.map((group, gIdx) => (
          <section
            key={group.id}
            className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
          >
            <div
              className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3"
              style={{ borderTop: `3px solid ${group.accentHex}` }}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="text-[10.5px] font-mono font-bold text-white px-1.5 py-0.5 rounded"
                    style={{ backgroundColor: group.accentHex }}
                  >
                    0{gIdx + 1}
                  </span>
                  <h2 className="text-sm font-bold text-slate-900">{group.label}</h2>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">{group.subtitle}</p>
              </div>
              <span className="text-[11px] font-medium text-slate-500 shrink-0 tabular-nums">
                {group.items.length} page{group.items.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="p-4 flex-1">
              <ul className="relative pl-4 space-y-2.5 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const locked = Boolean(item.adminOnly && !canEdit);
                  return (
                    <li key={item.id} className="relative">
                      <span
                        className="absolute -left-[15px] top-4 w-2.5 h-px bg-slate-300"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => onNavigate(item.id)}
                        className={`w-full text-left rounded-xl border px-3.5 py-3 transition-all flex items-start justify-between gap-3 ${
                          locked
                            ? 'bg-slate-50/70 border-slate-200 opacity-75 cursor-not-allowed'
                            : 'bg-white border-slate-200 hover:border-[#1e3a5f] hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                            style={{
                              backgroundColor: locked ? '#f1f5f9' : `${group.accentHex}15`,
                              color: locked ? '#64748b' : group.accentHex,
                            }}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900">{item.label}</span>
                              {item.badge && (
                                <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  {item.badge}
                                </span>
                              )}
                              {item.adminOnly ? (
                                <span className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                  <ShieldCheck className="w-2.5 h-2.5" />
                                  Admin
                                </span>
                              ) : (
                                <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                  All Users
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 mt-1">
                          {locked ? (
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <ArrowRight className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ))}

        {filteredGroups.length === 0 && (
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            No pages match your search.
          </div>
        )}
      </div>
    </div>
  );
}
