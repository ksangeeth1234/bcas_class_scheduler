import { ReactNode, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Plus,
  LogOut,
  Menu,
  X,
  RefreshCw,
  ShieldCheck,
  Eye,
  ChevronDown,
} from 'lucide-react';
import { AppView, UserRole } from '../types';
import { NAV_GROUPS, VIEW_LABELS, findGroupForView } from '../data/navigationConfig';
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

const SIDEBAR_GROUPS_KEY = 'bcas_sidebar_collapsed_v1';

function loadCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_GROUPS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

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
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() =>
    loadCollapsedGroups()
  );

  // Auto-expand the group containing the active view so users always see where they are
  useEffect(() => {
    const activeGroup = findGroupForView(activeView);
    if (!activeGroup) return;
    setCollapsedGroups((prev) => {
      if (!prev[activeGroup]) return prev;
      const next = { ...prev, [activeGroup]: false };
      try {
        window.localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [activeView]);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        window.localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: canEdit ? group.items : group.items.filter((item) => !item.adminOnly),
  })).filter((group) => group.items.length > 0);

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
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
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

        <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3">
          {visibleGroups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.id]);
            const hasActiveItem = group.items.some((i) => i.id === activeView);
            return (
              <div key={group.id} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!isCollapsed}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.11em] text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: hasActiveItem ? group.accentHex : 'rgba(148,163,184,0.45)' }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{group.label}</span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                      isCollapsed ? '-rotate-90' : 'rotate-0'
                    }`}
                  />
                </button>

                {!isCollapsed && (
                  <div className="space-y-0.5 pt-0.5">
                    {group.items.map(({ id, label, icon: Icon, badge }) => {
                      const active = activeView === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleNav(id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-white/14 text-white shadow-xs'
                              : 'text-slate-300 hover:bg-white/8 hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                            <span className="truncate">{label}</span>
                          </span>
                          {badge && (
                            <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-200 shrink-0">
                              {badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5 shrink-0">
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
