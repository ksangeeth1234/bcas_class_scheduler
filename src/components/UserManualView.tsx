import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileUp,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { AppView } from '../types';

interface UserManualViewProps {
  canEdit: boolean;
  onNavigate: (view: AppView) => void;
}

type TipCategory = 'getting-started' | 'all-users' | 'admin';

interface ManualTip {
  id: string;
  category: TipCategory;
  audience: 'All Users' | 'Admin Only';
  title: string;
  tagline: string;
  summary: string;
  steps: string[];
  proTip: string;
  targetView?: AppView;
  accentFrom: string;
  accentTo: string;
  visual: string;
}

const STORAGE_KEY = 'bcas_user_manual_read_v1';

const MANUAL_TIPS: ManualTip[] = [
  {
    id: 'nav-groups',
    category: 'getting-started',
    audience: 'All Users',
    title: 'Find Any Feature Fast with Grouped Menus',
    tagline: 'Clean collapsible sidebar + visual sitemap.',
    summary:
      'Every screen is now organized into five clear groups: Daily Operations, Timetables & Scheduling, Spaces & Availability, Reports & Staff, and Help & Guide.',
    steps: [
      'Click any group title in the sidebar to expand or collapse its pages.',
      'Your currently open page’s group automatically opens so you never lose your place.',
      'Not sure where a tool lives? Open Sitemap under Help & Guide to see every page and workflow.',
    ],
    proTip: 'On phones, tap the top-left menu icon to open the scrollable drawer.',
    targetView: 'sitemap',
    accentFrom: '#112238',
    accentTo: '#1e3a5f',
    visual: 'nav-groups',
  },
  {
    id: 'install-pwa',
    category: 'getting-started',
    audience: 'All Users',
    title: 'Install BCAS Scheduler as an App',
    tagline: 'One-tap desktop & phone app access.',
    summary:
      'Add BCAS Campus Scheduler to your phone home screen or desktop taskbar so it opens fullscreen like a native app and works smoothly on mobile.',
    steps: [
      'On Android or Desktop Chrome/Edge, tap the Install App button in the header, sidebar, or bottom banner.',
      'On iPhone/iPad Safari, tap Share → Add to Home Screen.',
      'Launch the BCAS Scheduler icon anytime with automatic updates.',
    ],
    proTip: 'The current app version is always shown in the sidebar header and footer.',
    accentFrom: '#0c4a6e',
    accentTo: '#0284c7',
    visual: 'install-pwa',
  },
  {
    id: 'floor-display',
    category: 'all-users',
    audience: 'All Users',
    title: 'Read LIVE vs LIVE & MARKED Status',
    tagline: 'Know instantly which ongoing classes are confirmed.',
    summary:
      'The Ground Floor Display refreshes every 30 seconds and distinguishes ongoing classes that are simply scheduled from those actively marked in Class Tracker.',
    steps: [
      'A pulsing sky-blue LIVE badge means the class is inside its scheduled time window right now.',
      'A pulsing emerald LIVE & MARKED badge means an admin has confirmed and marked the class live.',
      'On mobile phones, switch between Cards and Grid views or filter by live status.',
    ],
    proTip: 'Use the sticky hall column in Grid view when scrolling horizontally on smaller screens.',
    targetView: 'display',
    accentFrom: '#064e3b',
    accentTo: '#059669',
    visual: 'floor-display',
  },
  {
    id: 'lecturer-off',
    category: 'all-users',
    audience: 'All Users',
    title: 'Check Lecturer Free Slots & OFF Days',
    tagline: 'Official rosters and split shifts built in.',
    summary:
      'Lecturer Slots checks real bookings against each lecturer’s official working days and shift hours—including split schedules—so you never book someone on an OFF day.',
    steps: [
      'Pick a lecturer and target date, then tap Find Available Slots.',
      'OFF days appear in rose as Not working, and slots outside daily hours are marked Outside Shift.',
      'Use the 7-Day Quick Glance strip to spot the next free working day in one tap.',
    ],
    proTip: 'If a lecturer is off on your selected date, click Jump to next free date to skip right ahead.',
    targetView: 'lecturer-finder',
    accentFrom: '#881337',
    accentTo: '#e11d48',
    visual: 'lecturer-off',
  },
  {
    id: 'hall-forecast',
    category: 'all-users',
    audience: 'All Users',
    title: 'Forecast Halls 3–12 Months Ahead',
    tagline: 'Plan future intakes before halls fill up.',
    summary:
      'Hall Forecast blends already-confirmed future bookings, recurring batch end dates, and intake seasonality to project which halls will be tight or free up to one year out.',
    steps: [
      'Choose a horizon (+3 Months, +4 Months, +6 Months, +1 Year) and filter by weekdays, weekends, or seat size.',
      'Review the month-by-month chart comparing confirmed bookings vs projected demand.',
      'Ask specific questions in plain English about months, days, halls, capacities, or batches.',
    ],
    proTip: 'Check the Data Confidence badge—far-future horizons rely more on trend estimates than locked bookings.',
    targetView: 'hall-forecast',
    accentFrom: '#1e1b4b',
    accentTo: '#4f46e5',
    visual: 'hall-forecast',
  },
  {
    id: 'staff-excel',
    category: 'all-users',
    audience: 'All Users',
    title: 'Export a Styled Staff Directory to Excel',
    tagline: 'Four formatted, print-ready sheets in one click.',
    summary:
      'From Staff Directory, download a cleanly designed Excel workbook featuring an Executive Summary, department-colored Directory, filterable Master List, and Monday–Sunday Roster Matrix.',
    steps: [
      'Filter by department, faculty type, or workload month—or leave unfiltered for everyone.',
      'Click Export Excel in the top-right corner of the Staff Directory.',
      'When filters are active, use the small dropdown arrow to choose Current View or All Staff.',
    ],
    proTip: 'The Weekly Roster Matrix highlights every lecturer’s OFF days in soft rose for instant scanning.',
    targetView: 'staff',
    accentFrom: '#14532d',
    accentTo: '#16a34a',
    visual: 'staff-excel',
  },
  {
    id: 'tracker-seats',
    category: 'admin',
    audience: 'Admin Only',
    title: 'Mark Classes & Allocate Seats Inline',
    tagline: 'Live attendance and seat occupancy in seconds.',
    summary:
      'Admins can mark ongoing classes straight from Class Tracker and adjust how many seats are allocated—for a single class or across future dates in the same series.',
    steps: [
      'Open Class Tracker and locate the active session card.',
      'Check the mark box to upgrade its Ground Floor Display badge from LIVE to LIVE & MARKED.',
      'Tap Seats to adjust occupancy with − / + steppers or 50%, 75%, and Full quick presets.',
    ],
    proTip: 'Tick the future-series option when saving seat counts to update upcoming weeks together.',
    targetView: 'tracker',
    accentFrom: '#0f172a',
    accentTo: '#0284c7',
    visual: 'tracker-seats',
  },
  {
    id: 'series-delete',
    category: 'admin',
    audience: 'Admin Only',
    title: 'Delete One Date or an Entire Recurring Series',
    tagline: 'Safe, smart control over multi-week classes.',
    summary:
      'When removing a scheduled lecture that repeats across weeks, the smart delete dialog shows the full date span and lets you choose the exact scope before deleting.',
    steps: [
      'Click Delete on any class in Timetable or All Schedules.',
      'Review the total session count, start/end dates, and expandable date list.',
      'Choose Selected date only, This date & all future dates, or Entire series—then confirm.',
    ],
    proTip: 'Use This date & all future dates when a batch finishes early without losing past history.',
    targetView: 'schedules',
    accentFrom: '#7f1d1d',
    accentTo: '#dc2626',
    visual: 'series-delete',
  },
  {
    id: 'auto-scheduler',
    category: 'admin',
    audience: 'Admin Only',
    title: 'Auto-Schedule Without Conflicts',
    tagline: 'Place batches across halls and lecturers automatically.',
    summary:
      'Instead of checking every hall manually, feed multiple class requests into Auto-Schedule and let the engine find conflict-free slots matching capacity, category, and preferred days.',
    steps: [
      'Add one or more class requests with student count, duration, and preferred days.',
      'Run the planner to generate conflict-free placements automatically.',
      'Inspect the proposed table and save all placements straight to Firebase.',
    ],
    proTip: 'Any request that cannot be placed will clearly list the exact clash or capacity reason.',
    targetView: 'auto-scheduler',
    accentFrom: '#312e81',
    accentTo: '#6366f1',
    visual: 'auto-scheduler',
  },
  {
    id: 'smart-import',
    category: 'admin',
    audience: 'Admin Only',
    title: 'Import PDF, Excel & Image Timetables',
    tagline: 'Turn matrix timetable sheets into live schedules.',
    summary:
      'Upload weekly BCAS timetable documents directly in Smart Import. Digital PDFs and Excel sheets parse locally, and scanned images extract cleanly through the server parser.',
    steps: [
      'Drop your PDF, Excel, or timetable photo into Smart Import.',
      'Preview detected halls, batches, lecturers, and excluded exams or crossed-out entries.',
      'Fix any highlighted mismatches and commit the clean schedule batch.',
    ],
    proTip: 'Struck-through classes, exams, and rescheduled notices are flagged automatically so you don’t import noise.',
    targetView: 'import-timetable',
    accentFrom: '#78350f',
    accentTo: '#d97706',
    visual: 'smart-import',
  },
  {
    id: 'reports-util',
    category: 'admin',
    audience: 'Admin Only',
    title: 'Track Norm Hours & Audit Reports',
    tagline: 'Monthly & annual utilization exports ready for leadership.',
    summary:
      'Utilization monitors internal lecturer monthly norm progress across every department, while Reports & Audit generates clean PDF and Excel summaries for reviews.',
    steps: [
      'Open Utilization to compare current vs previous month and spot Norm Achieved vs Below Norm.',
      'Export multi-sheet Excel workbooks for monthly cumulative or annual reports.',
      'Check Reschedule History whenever a class moves to preserve a full reason audit trail.',
    ],
    proTip: 'Toggle between Active and Completed hours to match your campus reporting policy.',
    targetView: 'utilization',
    accentFrom: '#065f46',
    accentTo: '#10b981',
    visual: 'reports-util',
  },
  {
    id: 'backup-roles',
    category: 'admin',
    audience: 'Admin Only',
    title: 'Manage Access Roles & Safe Backups',
    tagline: 'Control who edits and keep snapshots protected.',
    summary:
      'The owner admin can assign Admin or View-Only roles from the sidebar’s Access & Roles panel, and Backup & Restore lets you download or restore verified JSON snapshots.',
    steps: [
      'Click Access & Roles in the sidebar (owner admin only) to invite or change user permissions.',
      'Before major bulk imports or edits, open Backup & Restore and download a full JSON snapshot.',
      'When restoring later, preview the diff carefully and choose Merge or Replace.',
    ],
    proTip: 'Backups include a checksum so you can confirm the file hasn’t been accidentally altered.',
    targetView: 'backup',
    accentFrom: '#1e293b',
    accentTo: '#475569',
    visual: 'backup-roles',
  },
];

function loadReadIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveReadIds(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Lightweight, animated iPhone-Tips-style UI vignettes rendered inside each tip card & modal stage.
 */
function TipVisualStage({ visual, compact = false }: { visual: string; compact?: boolean }) {
  const scaleClass = compact ? 'scale-[0.82]' : 'scale-100';

  return (
    <div className={`relative w-full h-full flex items-center justify-center ${scaleClass} select-none`}>
      {visual === 'nav-groups' && (
        <div className="w-56 bg-white/12 backdrop-blur-md border border-white/20 rounded-2xl p-3 space-y-2 shadow-xl bcas-tip-float">
          <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-sky-200 font-bold">
            <span>Daily Operations</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          </div>
          <div className="space-y-1">
            <div className="h-5 rounded-md bg-white/22 px-2 flex items-center gap-1.5 text-[9.5px] text-white font-semibold">
              <span className="w-2 h-2 rounded-sm bg-sky-300" /> Overview
            </div>
            <div className="h-5 rounded-md bg-white/8 px-2 flex items-center gap-1.5 text-[9.5px] text-white/80">
              <span className="w-2 h-2 rounded-sm bg-emerald-300/80" /> Floor Display
            </div>
          </div>
          <div className="pt-1 border-t border-white/15 flex items-center justify-between text-[9px] uppercase tracking-wider text-indigo-200 font-bold">
            <span>Spaces &amp; AI</span>
            <span className="px-1 py-0.5 rounded bg-emerald-400/25 text-emerald-200 text-[8px]">NEW</span>
          </div>
          <div className="h-5 rounded-md bg-white/12 px-2 flex items-center gap-1.5 text-[9.5px] text-white font-medium bcas-tip-pop">
            <Sparkles className="w-2.5 h-2.5 text-emerald-300" /> Hall Forecast
          </div>
        </div>
      )}

      {visual === 'install-pwa' && (
        <div className="relative w-36 h-40 rounded-[24px] border-2 border-white/30 bg-white/10 backdrop-blur-md p-2.5 flex flex-col justify-between shadow-xl overflow-hidden">
          <div className="w-10 h-1 rounded-full bg-white/30 mx-auto" />
          <div className="w-11 h-11 rounded-2xl bg-white/95 mx-auto flex items-center justify-center shadow-md bcas-tip-float">
            <img src="/pwa-192x192.png" alt="" className="w-9 h-9 rounded-xl object-cover" />
          </div>
          <div className="rounded-xl bg-white text-[#112238] px-2.5 py-1.5 flex items-center gap-1.5 shadow-lg bcas-tip-slide-up">
            <Download className="w-3 h-3 text-emerald-600 shrink-0" />
            <span className="text-[9px] font-bold whitespace-nowrap">Install App</span>
          </div>
        </div>
      )}

      {visual === 'floor-display' && (
        <div className="w-60 space-y-2.5">
          <div className="rounded-xl bg-white/95 px-3 py-2.5 shadow-lg flex items-center justify-between bcas-tip-float">
            <div>
              <div className="text-[10px] font-bold text-slate-900">WEST 101 · HND CSD</div>
              <div className="text-[9px] text-slate-500">09:00 – 12:00</div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[9px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-ping" />
              LIVE
            </span>
          </div>
          <div className="rounded-xl bg-white/95 px-3 py-2.5 shadow-lg flex items-center justify-between border-2 border-emerald-400 bcas-tip-pop">
            <div>
              <div className="text-[10px] font-bold text-slate-900">TECH 001 · DHM B21</div>
              <div className="text-[9px] text-slate-500">09:00 – 12:00 · Checked</div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold">
              <CheckCircle2 className="w-2.5 h-2.5" />
              MARKED
            </span>
          </div>
        </div>
      )}

      {visual === 'lecturer-off' && (
        <div className="w-60 bg-white/95 rounded-2xl p-3 shadow-xl space-y-2.5 bcas-tip-float">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-900">Weekly Shift Glance</span>
            <CalendarOff className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="grid grid-cols-5 gap-1.5 text-center">
            {[
              { d: 'Mon', off: false },
              { d: 'Tue', off: false },
              { d: 'Wed', off: false },
              { d: 'Sat', off: true },
              { d: 'Sun', off: true },
            ].map((item) => (
              <div
                key={item.d}
                className={`rounded-lg py-2 px-1 text-[9px] font-bold ${
                  item.off
                    ? 'bg-rose-100 text-rose-700 border border-rose-200 bcas-tip-pop'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                }`}
              >
                <div>{item.d}</div>
                <div className="mt-0.5 text-[8px]">{item.off ? 'OFF' : 'FREE'}</div>
              </div>
            ))}
          </div>
          <div className="text-[9px] text-slate-500 text-center font-medium">
            Official rosters &amp; split shifts synced
          </div>
        </div>
      )}

      {visual === 'hall-forecast' && (
        <div className="w-60 bg-white/12 backdrop-blur-md border border-white/20 rounded-2xl p-3.5 shadow-xl space-y-3">
          <div className="flex items-center justify-between text-white">
            <span className="text-[10px] font-bold">3 – 12 Month Outlook</span>
            <Sparkles className="w-3.5 h-3.5 text-emerald-300 bcas-tip-pop" />
          </div>
          <div className="flex items-end justify-between gap-2.5 h-20 px-2">
            <div className="flex-1 bg-sky-300/85 rounded-t-md h-[48%] bcas-tip-bar-1" />
            <div className="flex-1 bg-amber-300/90 rounded-t-md h-[72%] bcas-tip-bar-2" />
            <div className="flex-1 bg-rose-400/90 rounded-t-md h-[92%] bcas-tip-bar-3" />
            <div className="flex-1 bg-emerald-400/90 rounded-t-md h-[38%] bcas-tip-bar-4" />
          </div>
          <div className="flex justify-between text-[8.5px] font-mono text-white/80 px-1">
            <span>+3m</span>
            <span>+4m</span>
            <span>+6m</span>
            <span>+1yr</span>
          </div>
        </div>
      )}

      {visual === 'staff-excel' && (
        <div className="relative w-52 h-32 flex items-center justify-center">
          <div className="absolute w-40 h-24 rounded-xl bg-white/20 border border-white/30 rotate-[-6deg] translate-y-2" />
          <div className="absolute w-40 h-24 rounded-xl bg-white/35 border border-white/40 rotate-[4deg] translate-y-1" />
          <div className="relative w-44 rounded-xl bg-white p-3 shadow-xl space-y-2 bcas-tip-float">
            <div className="flex items-center gap-1.5 text-emerald-800">
              <FileSpreadsheet className="w-4 h-4" />
              <span className="text-[10px] font-bold">Staff Directory.xlsx</span>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[8px] font-semibold">
              <span className="px-1.5 py-1 rounded bg-slate-100 text-slate-700">Summary</span>
              <span className="px-1.5 py-1 rounded bg-sky-50 text-sky-800">Depts</span>
              <span className="px-1.5 py-1 rounded bg-emerald-50 text-emerald-800">Master List</span>
              <span className="px-1.5 py-1 rounded bg-rose-50 text-rose-700">OFF Matrix</span>
            </div>
          </div>
        </div>
      )}

      {visual === 'tracker-seats' && (
        <div className="w-60 bg-white/95 rounded-2xl p-3.5 shadow-xl space-y-2.5 bcas-tip-float">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-900">Seat Allocation</span>
            <span className="inline-flex items-center gap-1 text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              <Check className="w-2.5 h-2.5" /> Live &amp; Marked
            </span>
          </div>
          <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full bg-emerald-600 rounded-full bcas-tip-fill" />
          </div>
          <div className="flex justify-between text-[9px] font-semibold text-slate-500">
            <span className="px-2 py-0.5 rounded bg-slate-100">50%</span>
            <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800">75%</span>
            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Full</span>
          </div>
        </div>
      )}

      {visual === 'series-delete' && (
        <div className="w-60 bg-white/95 rounded-2xl p-3.5 shadow-xl space-y-2 bcas-tip-float">
          <div className="flex items-center gap-1.5 text-rose-700 text-[10px] font-bold">
            <Trash2 className="w-3.5 h-3.5" /> Delete Recurring Class
          </div>
          <div className="space-y-1.5 text-[9.5px]">
            <div className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600">
              ○ Selected date only
            </div>
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-amber-900 font-semibold">
              ● This &amp; future dates
            </div>
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-rose-800 font-semibold bcas-tip-pop">
              ○ Entire series (8 weeks)
            </div>
          </div>
        </div>
      )}

      {visual === 'auto-scheduler' && (
        <div className="w-60 bg-white/12 backdrop-blur-md border border-white/20 rounded-2xl p-3 shadow-xl space-y-2">
          <div className="flex items-center justify-between text-[10px] text-white font-bold">
            <span>Auto-Assigning Halls</span>
            <Wand2 className="w-3.5 h-3.5 text-indigo-200 bcas-tip-pop" />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {['W-101', 'E-306', 'T-001', 'AUD', 'W-202', 'LAB-2'].map((h, i) => (
              <div
                key={h}
                className={`rounded-lg py-2 text-center text-[9px] font-bold ${
                  i % 2 === 0
                    ? 'bg-emerald-400/90 text-[#112238] bcas-tip-pop'
                    : 'bg-white/20 text-white'
                }`}
              >
                {h}
              </div>
            ))}
          </div>
        </div>
      )}

      {visual === 'smart-import' && (
        <div className="relative w-44 h-36 bg-white/95 rounded-2xl p-3 shadow-xl overflow-hidden flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-amber-800 text-[10px] font-bold">
            <FileUp className="w-3.5 h-3.5" /> Timetable.pdf
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 rounded bg-slate-200 w-full" />
            <div className="h-2.5 rounded bg-slate-200 w-5/6" />
            <div className="h-2.5 rounded bg-emerald-200 w-4/5" />
            <div className="h-2.5 rounded bg-amber-200 w-3/4" />
          </div>
          <div className="text-[8.5px] font-semibold text-emerald-700">✓ Exams flagged safely</div>
          <div className="absolute left-0 right-0 top-0 h-1 bg-amber-500/80 shadow-md bcas-panda-scan" />
        </div>
      )}

      {visual === 'reports-util' && (
        <div className="w-60 bg-white/95 rounded-2xl p-3.5 shadow-xl space-y-2.5 bcas-tip-float">
          <div className="text-[10px] font-bold text-slate-900">Internal Norm Progress</div>
          {[
            { name: 'Computing', pct: '100%', color: 'bg-emerald-600' },
            { name: 'Business', pct: '82%', color: 'bg-amber-500' },
          ].map((d) => (
            <div key={d.name} className="space-y-1">
              <div className="flex justify-between text-[9px] font-semibold text-slate-600">
                <span>{d.name}</span>
                <span>{d.pct}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div className={`h-full rounded-full ${d.color} bcas-tip-fill`} />
              </div>
            </div>
          ))}
        </div>
      )}

      {visual === 'backup-roles' && (
        <div className="relative flex items-center justify-center">
          <div className="absolute w-24 h-24 rounded-full border-2 border-sky-300/60 bcas-tip-tap-ring" />
          <div className="w-20 h-20 rounded-2xl bg-white/95 shadow-xl flex flex-col items-center justify-center gap-1 bcas-tip-float">
            <ShieldCheck className="w-8 h-8 text-[#112238]" />
            <span className="text-[8.5px] font-bold text-slate-700">Verified</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function UserManualView({ canEdit, onNavigate }: UserManualViewProps) {
  const [filter, setFilter] = useState<'all' | TipCategory>('all');
  const [search, setSearch] = useState('');
  const [readIds, setReadIds] = useState<string[]>(() => loadReadIds());
  const [activeTipId, setActiveTipId] = useState<string | null>(null);
  const [slideDir, setSlideDir] = useState<'next' | 'prev'>('next');
  const touchStartX = useRef<number | null>(null);

  const visibleTips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MANUAL_TIPS.filter((t) => {
      if (filter !== 'all' && t.category !== filter) return false;
      if (!q) return true;
      const hay = `${t.title} ${t.tagline} ${t.summary} ${t.steps.join(' ')} ${t.audience}`.toLowerCase();
      return hay.includes(q);
    });
  }, [filter, search]);

  const deckTips = useMemo(() => (visibleTips.length > 0 ? visibleTips : MANUAL_TIPS), [visibleTips]);
  const activeIndex = useMemo(
    () => (activeTipId ? deckTips.findIndex((t) => t.id === activeTipId) : -1),
    [deckTips, activeTipId]
  );
  const activeTip = activeIndex >= 0 ? deckTips[activeIndex] : null;

  const markRead = useCallback((id: string) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveReadIds(next);
      return next;
    });
  }, []);

  const openTip = useCallback(
    (id: string) => {
      setSlideDir('next');
      setActiveTipId(id);
      markRead(id);
    },
    [markRead]
  );

  const goStep = useCallback(
    (delta: 1 | -1) => {
      if (activeIndex < 0) return;
      const nextIdx = (activeIndex + delta + deckTips.length) % deckTips.length;
      const nextTip = deckTips[nextIdx];
      setSlideDir(delta === 1 ? 'next' : 'prev');
      setActiveTipId(nextTip.id);
      markRead(nextTip.id);
    },
    [activeIndex, deckTips, markRead]
  );

  useEffect(() => {
    if (!activeTip) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveTipId(null);
      else if (e.key === 'ArrowRight') goStep(1);
      else if (e.key === 'ArrowLeft') goStep(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTip, goStep]);

  const learnedCount = readIds.filter((id) => MANUAL_TIPS.some((t) => t.id === id)).length;
  const progressPct = Math.round((learnedCount / MANUAL_TIPS.length) * 100);

  const resetProgress = () => {
    setReadIds([]);
    saveReadIds([]);
  };

  return (
    <div className="space-y-6">
      {/* iPhone Tips–Style Hero Showcase */}
      <section className="rounded-3xl bg-[#112238] text-white overflow-hidden relative p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div
          className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-sky-500/20 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative space-y-3 max-w-xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Interactive Tips &amp; User Manual</span>
          </div>
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Master BCAS Scheduler in quick, animated tips.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Swipe through bite-sized guides tailored for both <strong className="text-white">All Users</strong> and{' '}
            <strong className="text-white">Campus Admins</strong>—just like iPhone Tips. Tap any card to launch the interactive walkthrough.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => openTip(deckTips[0].id)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#112238] hover:bg-sky-50 text-xs font-bold transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Guided Tour</span>
            </button>
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <div className="w-24 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="tabular-nums font-medium">
                {learnedCount}/{MANUAL_TIPS.length} learned
              </span>
              {learnedCount > 0 && (
                <button
                  type="button"
                  onClick={resetProgress}
                  className="p-1 text-slate-400 hover:text-white transition-colors"
                  title="Reset tip progress"
                  aria-label="Reset tip progress"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mini Floating Spotlight Preview */}
        <div className="relative shrink-0 hidden sm:flex items-center justify-center w-64 h-44">
          <div className="w-full h-full rounded-2xl bg-gradient-to-br from-sky-500/20 to-emerald-500/20 border border-white/15 p-3 flex items-center justify-center">
            <TipVisualStage visual="hall-forecast" compact />
          </div>
        </div>
      </section>

      {/* Collection Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ['all', `All Tips (${MANUAL_TIPS.length})`],
              ['getting-started', 'Getting Started'],
              ['all-users', 'All Users'],
              ['admin', 'Admin Guide'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3.5 py-2 rounded-xl font-semibold transition-colors whitespace-nowrap ${
                filter === id
                  ? 'bg-[#112238] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tips..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
          />
        </div>
      </div>

      {/* Tips Card Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleTips.map((tip, idx) => {
          const isRead = readIds.includes(tip.id);
          const isAdminTip = tip.audience === 'Admin Only';
          return (
            <button
              key={tip.id}
              type="button"
              onClick={() => openTip(tip.id)}
              className="group text-left bg-white border border-slate-200 hover:border-[#1e3a5f] rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col"
            >
              {/* Animated Visual Header */}
              <div
                className="relative h-40 w-full flex items-center justify-center overflow-hidden p-3"
                style={{
                  background: `linear-gradient(135deg, ${tip.accentFrom}, ${tip.accentTo})`,
                }}
              >
                <TipVisualStage visual={tip.visual} compact />
                <div className="absolute top-3 left-3 flex items-center gap-1.5">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-sm text-white border border-white/25">
                    Tip {String(idx + 1).padStart(2, '0')}
                  </span>
                  {isAdminTip ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-900/50 backdrop-blur-sm text-white">
                      <ShieldCheck className="w-2.5 h-2.5" /> Admin
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/35 backdrop-blur-sm text-white">
                      <Users className="w-2.5 h-2.5" /> Everyone
                    </span>
                  )}
                </div>
                {isRead && (
                  <span className="absolute top-3 right-3 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>

              {/* Card Body */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 group-hover:text-[#1e3a5f] transition-colors leading-snug">
                    {tip.title}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{tip.tagline}</p>
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#1e3a5f] pt-2 border-t border-slate-100">
                  <span>{isRead ? 'Review tip' : 'Read tip'}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {visibleTips.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          No tips match your search.
        </div>
      )}

      {/* Mobile Hint Footer */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600">
        <Smartphone className="w-4 h-4 text-[#1e3a5f] shrink-0" />
        <span>
          <strong>Quick gesture:</strong> When a tip card is open, swipe left or right on your phone—or use your keyboard arrow keys—to smoothly browse all tips.
        </span>
      </div>

      {/* Interactive iPhone-Tips Slide Deck Modal */}
      {activeTip && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setActiveTipId(null)}
        >
          <div
            className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const diff = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(diff) > 48) {
                goStep(diff < 0 ? 1 : -1);
              }
            }}
          >
            {/* Top Bar Controls */}
            <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTipId(null)}
                aria-label="Close tip viewer"
                className="w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              key={activeTip.id}
              className={`flex flex-col flex-1 min-h-0 ${
                slideDir === 'next' ? 'bcas-tip-enter-next' : 'bcas-tip-enter-prev'
              }`}
            >
              {/* Animated Hero Stage */}
              <div
                className="relative h-52 sm:h-60 shrink-0 flex items-center justify-center p-5 overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${activeTip.accentFrom}, ${activeTip.accentTo})`,
                }}
              >
                <TipVisualStage visual={activeTip.visual} />
                <div className="absolute top-4 left-4 flex items-center gap-2">
                  <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-white/20 text-white border border-white/25 backdrop-blur-sm">
                    {activeIndex + 1} / {deckTips.length}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full backdrop-blur-sm ${
                      activeTip.audience === 'Admin Only'
                        ? 'bg-slate-900/50 text-white'
                        : 'bg-emerald-500/35 text-white'
                    }`}
                  >
                    {activeTip.audience === 'Admin Only' ? (
                      <ShieldCheck className="w-3 h-3" />
                    ) : (
                      <Users className="w-3 h-3" />
                    )}
                    {activeTip.audience}
                  </span>
                </div>
              </div>

              {/* Scrollable Tip Content */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
                <div>
                  <h2
                    className="text-xl font-bold text-slate-900 tracking-tight"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {activeTip.title}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    {activeTip.summary}
                  </p>
                </div>

                {/* Numbered Steps */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    How it works
                  </div>
                  {activeTip.steps.map((step, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5"
                    >
                      <span className="w-5 h-5 rounded-full bg-[#112238] text-white text-[10.5px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <span className="text-xs text-slate-700 leading-relaxed">{step}</span>
                    </div>
                  ))}
                </div>

                {/* Pro Tip Callout */}
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Tip:</strong> {activeTip.proTip}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Carousel Controls (iPhone Tips Style) */}
            <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex flex-col gap-3 shrink-0">
              {/* Dots */}
              <div className="flex items-center justify-center gap-1.5">
                {deckTips.map((t, i) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-label={`Go to tip ${i + 1}`}
                    onClick={() => {
                      setSlideDir(i >= activeIndex ? 'next' : 'prev');
                      setActiveTipId(t.id);
                      markRead(t.id);
                    }}
                    className={`h-1.5 rounded-full transition-all ${
                      i === activeIndex
                        ? 'w-6 bg-[#112238]'
                        : readIds.includes(t.id)
                          ? 'w-1.5 bg-emerald-500'
                          : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => goStep(-1)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                {activeTip.targetView && (
                  activeTip.audience === 'Admin Only' && !canEdit ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Admin Feature</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const dest = activeTip.targetView!;
                        setActiveTipId(null);
                        onNavigate(dest);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
                    >
                      <span>Try It Now</span>
                      <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => goStep(1)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#112238] hover:bg-[#1e3a5f] text-white text-xs font-semibold transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
