import { ReactNode, useState } from 'react';
import { User } from 'firebase/auth';
import {
  LayoutDashboard,
  Activity,
  CalendarDays,
  Building2,
  Wand2,
  Users,
  Plus,
  LogOut,
  Menu,
  X,
  RefreshCw,
  ShieldCheck,
  Eye,
  ClipboardList,
  FileBarChart2,
  Monitor,
  History,
  DatabaseBackup,
  FileUp,
  PieChart,
  UserCheck,
} from 'lucide-react';
import { AppView, UserRole } from '../types';
import { TopSyncBeam } from './SmartLoader';
import { PWAInstallButton } from './PWAInstallButton';
import { APP_VERSION } from '../lib/appVersion';

interface LayoutProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onNewSchedule: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  user: User;
  role: UserRole;
  canEdit: boolean;
  isOwnerAdmin: boolean;
  onOpenRoles: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'tracker', label: 'Class Tracker', icon: Activity },
  { id: 'timetable', label: 'Timetable', icon: CalendarDays },
  { id: 'schedules', label: 'All Schedules', icon: ClipboardList },
  { id: 'display', label: 'Floor Display', icon: Monitor },
  { id: 'halls', label: 'Halls & Seats', icon: Building2 },
  { id: 'lecturer-finder', label: 'Lecturer Slots', icon: UserCheck },
  { id: 'auto-scheduler', label: 'Auto-Schedule', icon: Wand2 },
  { id: 'import-timetable', label: 'Smart Import', icon: FileUp },
  { id: 'reschedules', label: 'Reschedule History', icon: History },
  { id: 'reports', label: 'Reports & Audit', icon: FileBarChart2 },
  { id: 'utilization', label: 'Utilization', icon: PieChart },
  { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup },
  { id: 'staff', label: 'Staff Directory', icon: Users },
];

const VIEW_LABELS: Record<AppView, string> = {
  dashboard: 'Dashboard / Campus Overview',
  tracker: 'Live Tracker / Ongoing, Completed & Hall Changes',
  timetable: 'Timetable / Slot Explorer & Schedules',
  schedules: 'Schedules / All Scheduled Classes',
  display: 'Ground Floor Display / Live Hall Matrix',
  halls: 'Facilities / Lecture Halls & Seat Availability',
  'lecturer-finder': 'Availability / Panda Lecturer Slot Finder',
  'auto-scheduler': 'Scheduling / Automatic Conflict-Free Planner',
  'import-timetable': 'ChronoBCAS / Smart Timetable PDF & Excel Import',
  reschedules: 'Admin / Reschedule History & Conducted Tracker',
  reports: 'ChronoBCAS / Reports, PDF & Excel Exports',
  utilization: 'Analytics / Internal Lecturer Utilization & Norm Hours',
  backup: 'Admin / Database Backup & Restore',
  staff: 'Directory / Academic Staff Hierarchy',
};

export function Layout({
  activeView,
  onNavigate,
  onNewSchedule,
  onRefresh,
  refreshing,
  user,
  role,
  canEdit,
  isOwnerAdmin,
  onOpenRoles,
  onSignOut,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNavItems = canEdit
    ? NAV_ITEMS
    : NAV_ITEMS.filter(
        (item) =>
          item.id !== 'auto-scheduler' &&
          item.id !== 'import-timetable' &&
          item.id !== 'reports' &&
          item.id !== 'utilization' &&
          item.id !== 'reschedules' &&
          item.id !== 'backup'
      );

  const handleNav = (id: AppView) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#112238] text-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 shrink-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <img
              src="/pwa-192x192.png"
              alt="BCAS Scheduler"
              className="w-8 h-8 rounded-lg object-cover shrink-0 ring-1 ring-white/20"
            />
            <div className="leading-tight">
              <div className="text-sm font-bold text-white tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
                BCAS Scheduler
              </div>
              <div className="text-[10px] font-mono text-sky-200/80">
                v{APP_VERSION}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNavItems.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNav(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/14 text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <PWAInstallButton variant="sidebar" />
          <div className="flex items-center gap-3 min-w-0 pt-1">
            <div className="w-8 h-8 rounded-full bg-white/15 text-white flex items-center justify-center text-xs font-bold shrink-0">
              {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">
                {user.displayName || (role === 'admin' ? 'Administrator' : 'Viewer')}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {canEdit ? 'Admin Access' : 'View Only'} · {user.email}
              </div>
            </div>
          </div>
          {isOwnerAdmin && (
            <button
              type="button"
              onClick={onOpenRoles}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-sky-200 hover:text-white bg-sky-500/10 hover:bg-sky-500/20 rounded-lg transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Access &amp; Roles</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Single-row Top Bar Contract */}
        <header className="relative sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-600 truncate">
              {VIEW_LABELS[activeView]}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              title="Refresh from Firebase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
            {canEdit ? (
              <button
                type="button"
                onClick={onNewSchedule}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add Schedule</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap shrink-0">
                <Eye className="w-3.5 h-3.5" />
                <span>View Only</span>
              </span>
            )}
          </div>
          <TopSyncBeam active={refreshing} />
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        <footer className="py-4 px-6 lg:px-8 pb-24 md:pb-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            BCAS City Campus Colombo · Resource &amp; Class Scheduling System ·{' '}
            <span className="font-mono font-semibold text-slate-700">v{APP_VERSION}</span>
          </span>
          <span>
            Developed by <strong className="font-semibold text-slate-700">Kavindu Sangeeth Silpage</strong> · © 2026
          </span>
        </footer>
      </div>
    </div>
  );
}
