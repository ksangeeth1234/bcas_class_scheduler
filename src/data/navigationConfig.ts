import {
  Activity,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardList,
  DatabaseBackup,
  FileBarChart2,
  FileUp,
  History,
  LayoutDashboard,
  Map as MapIcon,
  Monitor,
  PieChart,
  Sparkles,
  UserCheck,
  Users,
  Wand2,
} from 'lucide-react';
import { AppView } from '../types';

export interface NavItemConfig {
  id: AppView;
  label: string;
  headerBreadcrumb: string;
  description: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  badge?: string;
}

export interface NavGroupConfig {
  id: string;
  label: string;
  subtitle: string;
  accentHex: string;
  items: NavItemConfig[];
}

export const NAV_GROUPS: NavGroupConfig[] = [
  {
    id: 'operations',
    label: 'Daily Operations',
    subtitle: 'Live campus status, ongoing classes, and lobby screens.',
    accentHex: '#0284c7',
    items: [
      {
        id: 'dashboard',
        label: 'Overview',
        headerBreadcrumb: 'Dashboard / Campus Overview',
        description: 'At-a-glance snapshot of today’s classes, active halls, workload progress, and quick shortcuts.',
        icon: LayoutDashboard,
      },
      {
        id: 'tracker',
        label: 'Class Tracker',
        headerBreadcrumb: 'Live Tracker / Ongoing, Completed & Hall Changes',
        description: 'Track ongoing classes, tick attendance/live status, and update seat counts inline.',
        icon: Activity,
      },
      {
        id: 'display',
        label: 'Floor Display',
        headerBreadcrumb: 'Ground Floor Display / Live Hall Matrix',
        description: 'Lobby-ready screen showing LIVE and LIVE & MARKED classes across all lecture halls.',
        icon: Monitor,
      },
    ],
  },
  {
    id: 'scheduling',
    label: 'Timetables & Scheduling',
    subtitle: 'Plan, browse, import, and manage single or recurring classes.',
    accentHex: '#4f46e5',
    items: [
      {
        id: 'timetable',
        label: 'Timetable',
        headerBreadcrumb: 'Timetable / Slot Explorer & Schedules',
        description: 'Visual daily and weekly timetable grid with quick slot booking and smart series deletion.',
        icon: CalendarDays,
      },
      {
        id: 'schedules',
        label: 'All Schedules',
        headerBreadcrumb: 'Schedules / All Scheduled Classes',
        description: 'Searchable list of all scheduled, completed, rescheduled, and cancelled classes.',
        icon: ClipboardList,
      },
      {
        id: 'auto-scheduler',
        label: 'Auto-Schedule',
        headerBreadcrumb: 'Scheduling / Automatic Conflict-Free Planner',
        description: 'Automatically assign conflict-free halls and slots for multiple batches at once.',
        icon: Wand2,
        adminOnly: true,
      },
      {
        id: 'import-timetable',
        label: 'Smart Import',
        headerBreadcrumb: 'ChronoBCAS / Smart Timetable PDF & Excel Import',
        description: 'Upload PDF, Excel, or image timetable sheets to extract and import classes fast.',
        icon: FileUp,
        adminOnly: true,
      },
      {
        id: 'reschedules',
        label: 'Reschedule History',
        headerBreadcrumb: 'Admin / Reschedule History & Conducted Tracker',
        description: 'Audit trail of moved classes, reasons, original slots, and conducted status.',
        icon: History,
        adminOnly: true,
      },
    ],
  },
  {
    id: 'spaces',
    label: 'Spaces & Availability',
    subtitle: 'Find free halls, forecast demand, and check lecturer rosters.',
    accentHex: '#059669',
    items: [
      {
        id: 'halls',
        label: 'Halls & Seats',
        headerBreadcrumb: 'Facilities / Lecture Halls & Seat Availability',
        description: 'Inspect hall capacities, maintenance flags, and live open slots by date.',
        icon: Building2,
      },
      {
        id: 'hall-forecast',
        label: 'Hall Forecast',
        headerBreadcrumb: 'Forecasting / Hall Occupancy Planner (3–12 Months)',
        description: 'Project which halls will be full or free 3–12 months ahead and query live timetable data.',
        icon: Sparkles,
      },
      {
        id: 'lecturer-finder',
        label: 'Lecturer Slots',
        headerBreadcrumb: 'Availability / Panda Lecturer Slot Finder',
        description: 'Find open teaching slots, daily shift hours, and official OFF days for each lecturer.',
        icon: UserCheck,
      },
    ],
  },
  {
    id: 'reports',
    label: 'Reports & Staff',
    subtitle: 'Directory exports, workload analytics, and system backups.',
    accentHex: '#d97706',
    items: [
      {
        id: 'staff',
        label: 'Staff Directory',
        headerBreadcrumb: 'Directory / Academic Staff Hierarchy',
        description: 'Browse all departments from HOD to Visiting faculty and export styled Excel directories.',
        icon: Users,
      },
      {
        id: 'reports',
        label: 'Reports & Audit',
        headerBreadcrumb: 'ChronoBCAS / Reports, PDF & Excel Exports',
        description: 'Generate PDF and Excel operational reports for schedules and class audits.',
        icon: FileBarChart2,
        adminOnly: true,
      },
      {
        id: 'utilization',
        label: 'Utilization',
        headerBreadcrumb: 'Analytics / Internal Lecturer Utilization & Norm Hours',
        description: 'Track internal lecturer monthly and annual norm hours with Excel breakdown exports.',
        icon: PieChart,
        adminOnly: true,
      },
      {
        id: 'backup',
        label: 'Backup & Restore',
        headerBreadcrumb: 'Admin / Database Backup & Restore',
        description: 'Download full JSON snapshots and safely merge or restore campus records.',
        icon: DatabaseBackup,
        adminOnly: true,
      },
    ],
  },
  {
    id: 'help',
    label: 'Help & Guide',
    subtitle: 'App map and interactive animated tips for every role.',
    accentHex: '#e11d48',
    items: [
      {
        id: 'user-manual',
        label: 'User Tips',
        headerBreadcrumb: 'Help / Interactive User Manual & Tips',
        description: 'iPhone-Tips-style animated walkthroughs for everyday users and campus admins.',
        icon: BookOpen,
        badge: 'Tips',
      },
      {
        id: 'sitemap',
        label: 'Sitemap',
        headerBreadcrumb: 'Help / Complete App Sitemap',
        description: 'Visual directory of every page, feature, access level, and common workflow.',
        icon: MapIcon,
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItemConfig[] = NAV_GROUPS.flatMap((g) => g.items);

export const VIEW_LABELS: Record<AppView, string> = ALL_NAV_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item.headerBreadcrumb;
    return acc;
  },
  {} as Record<AppView, string>
);

export function findGroupForView(viewId: AppView): string | null {
  for (const g of NAV_GROUPS) {
    if (g.items.some((i) => i.id === viewId)) return g.id;
  }
  return null;
}
