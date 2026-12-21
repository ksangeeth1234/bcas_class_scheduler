import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  RefreshCw,
  Play,
  Pause,
  ArrowRightLeft,
  Calendar,
  Monitor,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Classroom, ScheduleDoc } from '../types';
import {
  getDayScheduleType,
  getDepartmentTone,
  getSlotsForDate,
} from '../data/bcasDirectory';
import {
  currentTimeHHMM,
  findCurrentTimeSlot,
  formatDateDisplay,
  formatTime12h,
  getLiveClassState,
  timesOverlap,
  todayISO,
} from '../lib/schedulerEngine';

interface LobbyDisplayViewProps {
  schedules: ScheduleDoc[];
  classrooms: Classroom[];
  onRefresh: () => Promise<void>;
  refreshing: boolean;
}

type LayoutDensity = 'fit' | 'paged';

const PAGE_INTERVAL_MS = 10000;

export function LobbyDisplayView({
  schedules,
  classrooms,
  onRefresh,
  refreshing,
}: LobbyDisplayViewProps) {
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [tvMode, setTvMode] = useState(false);
  const [activeOnly, setActiveOnly] = useState(false);
  const [density, setDensity] = useState<LayoutDensity>('paged');
  const [autoCycle, setAutoCycle] = useState(true);
  const [pageIdx, setPageIdx] = useState(0);
  const [nowTick, setNowTick] = useState(() => new Date());
  const [mobileSlotId, setMobileSlotId] = useState<string>('');
  const [boardSize, setBoardSize] = useState({ width: 1280, height: 600 });

  const rootRef = useRef<HTMLDivElement | null>(null);
  const boardContainerRef = useRef<HTMLDivElement | null>(null);

  // Measure available board dimensions dynamically for ANY screen size (720p, 1080p, 4K, tablet)
  useEffect(() => {
    const el = boardContainerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoardSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [tvMode]);

  // Live clock tick (every second)
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-refresh schedules from Firebase every 60 seconds
  useEffect(() => {
    const id = window.setInterval(() => {
      void onRefresh();
    }, 60000);
    return () => window.clearInterval(id);
  }, [onRefresh]);

  // Keep today's date synced after midnight while in TV fullscreen mode
  useEffect(() => {
    const latestToday = todayISO();
    if (tvMode && selectedDate !== latestToday) {
      setSelectedDate(latestToday);
    }
  }, [nowTick, tvMode, selectedDate]);

  // Escape exits TV overlay cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && tvMode) {
        setTvMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tvMode]);

  const toggleTvMode = async () => {
    if (!tvMode) {
      setSelectedDate(todayISO());
      setTvMode(true);
      try {
        if (rootRef.current?.requestFullscreen) {
          await rootRef.current.requestFullscreen();
        }
      } catch {
        // Fallback: fixed inset-0 full-screen overlay works seamlessly inside iframes
      }
    } else {
      setTvMode(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  };

  const today = todayISO();
  const isToday = selectedDate === today;
  const nowHHMM = currentTimeHHMM();
  const dayType = useMemo(() => getDayScheduleType(selectedDate), [selectedDate]);
  const slots = useMemo(() => getSlotsForDate(selectedDate), [selectedDate]);
  const currentSlot = useMemo(
    () => (isToday ? findCurrentTimeSlot(selectedDate, nowHHMM) : null),
    [isToday, selectedDate, nowHHMM]
  );

  useEffect(() => {
    if (!slots.some((s) => s.id === mobileSlotId)) {
      setMobileSlotId(currentSlot?.id ?? slots[0]?.id ?? '');
    }
  }, [slots, mobileSlotId, currentSlot]);

  const daySchedules = useMemo(
    () => schedules.filter((s) => s.scheduleDate === selectedDate),
    [schedules, selectedDate]
  );

  const onlineSessions = useMemo(
    () => daySchedules.filter((s) => s.classType === 'Online' || !s.classroomId),
    [daySchedules]
  );

  const allDisplayRows = useMemo(() => {
    const physical = classrooms
      .filter((c) => !c.isVirtual)
      .map((room) => ({
        key: room.facilityId,
        name: room.name,
        meta: `${room.facilityId} · ${room.capacity} seats`,
        isVirtual: false,
        isMaintenance: room.status === 'Maintenance',
        facilityId: room.facilityId,
        hasClass: daySchedules.some((s) => s.classroomId === room.facilityId),
      }));

    if (onlineSessions.length > 0) {
      physical.push({
        key: '__ONLINE__',
        name: 'Online / Virtual',
        meta: 'Remote Sessions',
        isVirtual: true,
        isMaintenance: false,
        facilityId: '',
        hasClass: true,
      });
    }
    return physical;
  }, [classrooms, daySchedules, onlineSessions.length]);

  const visibleRows = useMemo(() => {
    if (!activeOnly) return allDisplayRows;
    const onlyWithClasses = allDisplayRows.filter((r) => r.hasClass);
    return onlyWithClasses.length > 0 ? onlyWithClasses : allDisplayRows;
  }, [activeOnly, allDisplayRows]);

  // Compute exact rows per page based on live measured container height (NO vertical scroll!)
  const headerRowHeight = 46;
  const availableBodyH = Math.max(180, boardSize.height - headerRowHeight);

  const { pages, rowsPerPage, computedRowH, ultraCompact } = useMemo(() => {
    const total = visibleRows.length;
    if (total === 0) {
      return { pages: [[]], rowsPerPage: 1, computedRowH: 60, ultraCompact: false };
    }

    if (density === 'fit') {
      const exactH = Math.max(24, availableBodyH / total);
      return {
        pages: [visibleRows],
        rowsPerPage: total,
        computedRowH: exactH,
        ultraCompact: exactH < 44,
      };
    }

    // Paged mode: pick comfortable readable row height based on screen height (TV vs laptop)
    const minReadableRowH = boardSize.height >= 760 ? 64 : boardSize.height >= 540 ? 58 : 50;
    const perPage = Math.max(1, Math.floor(availableBodyH / minReadableRowH));
    const chunked: Array<typeof visibleRows> = [];
    for (let i = 0; i < total; i += perPage) {
      chunked.push(visibleRows.slice(i, i + perPage));
    }
    const lastOrFullCount = perPage;
    const rowH = availableBodyH / Math.min(total, lastOrFullCount);
    return {
      pages: chunked,
      rowsPerPage: perPage,
      computedRowH: rowH,
      ultraCompact: rowH < 48,
    };
  }, [visibleRows, density, availableBodyH, boardSize.height]);

  // Keep pageIdx within bounds whenever screen resizes or filter changes
  useEffect(() => {
    setPageIdx((prev) => (prev >= pages.length ? 0 : prev));
  }, [pages.length]);

  // Auto-cycle pages in paged mode when there are multiple pages
  useEffect(() => {
    if (density !== 'paged' || !autoCycle || pages.length <= 1) return;
    const timer = window.setInterval(() => {
      setPageIdx((prev) => (prev + 1) % pages.length);
    }, PAGE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [density, autoCycle, pages.length]);

  const currentPageRows = pages[pageIdx] ?? [];

  const activeDepartments = useMemo(() => {
    const set = new Set<string>();
    daySchedules.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set).sort();
  }, [daySchedules]);

  const counts = useMemo(() => {
    let ongoing = 0;
    let completed = 0;
    let cancelled = 0;
    for (const s of daySchedules) {
      const live = getLiveClassState(s, today, nowHHMM);
      if (live === 'ongoing') ongoing++;
      else if (live === 'completed') completed++;
      else if (live === 'cancelled') cancelled++;
    }
    return {
      total: daySchedules.length,
      ongoing,
      completed,
      cancelled,
      activeHalls: allDisplayRows.filter((r) => r.hasClass).length,
    };
  }, [daySchedules, today, nowHHMM, allDisplayRows]);

  const liveClockStr = nowTick.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const isNarrowScreen = boardSize.width < 760;

  const renderCell = (matching: ScheduleDoc[], isMaint: boolean) => {
    if (isMaint) {
      return (
        <div className="h-full w-full flex items-center justify-center rounded bg-slate-200/80 text-slate-500 text-[9px] font-medium italic">
          Maint.
        </div>
      );
    }

    if (matching.length === 0) {
      return (
        <div className="h-full w-full flex items-center justify-center text-slate-300 text-[10px] select-none">
          —
        </div>
      );
    }

    const sorted = [...matching].sort((a, b) => {
      const aRank = a.status === 'Cancelled' || a.status === 'Rescheduled' ? 1 : 0;
      const bRank = b.status === 'Cancelled' || b.status === 'Rescheduled' ? 1 : 0;
      return aRank - bRank;
    });
    const s = sorted[0];
    const extraCount = sorted.length - 1;
    const tone = getDepartmentTone(s.department);
    const live = getLiveClassState(s, today, nowHHMM);
    const isCancelled = s.status === 'Cancelled';
    const isCompleted = s.status === 'Completed';
    const isRelocated = Boolean(s.roomChangeType && s.originalClassroomName);

    const cardStyle = isCancelled
      ? 'bg-red-50 border-red-300 text-red-900'
      : isCompleted
        ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
        : `${tone.bg} ${tone.border} ${tone.text}`;

    if (ultraCompact) {
      return (
        <div
          className={`h-full w-full rounded border px-1 py-0.5 flex flex-col justify-center overflow-hidden leading-none ${cardStyle}`}
          style={{ borderLeftWidth: '3px', borderLeftColor: isCancelled ? '#dc2626' : isCompleted ? '#059669' : tone.hex }}
          title={`${s.subjectLabel} · ${s.batchName} · ${s.lecturerName} · ${s.enrolledStudents}/${s.hallCapacity} seats`}
        >
          <div className="text-[8.5px] font-bold truncate">{s.subjectLabel || 'Untitled'}</div>
          <div className="text-[7.5px] opacity-80 truncate mt-0.5">{s.lecturerName}</div>
        </div>
      );
    }

    return (
      <div
        className={`h-full w-full rounded-md border px-1.5 py-1 flex flex-col justify-between overflow-hidden leading-tight ${cardStyle}`}
        style={{
          borderTopWidth: '3px',
          borderTopColor: isCancelled ? '#dc2626' : isCompleted ? '#059669' : tone.hex,
        }}
        title={`${s.subjectLabel} (${s.batchName}) — ${s.lecturerName} · ${s.enrolledStudents}/${s.hallCapacity} seats`}
      >
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-1">
            <div
              className={`font-bold text-[clamp(8.5px,0.72vw,11px)] line-clamp-1 ${
                isCancelled ? 'line-through opacity-75' : ''
              }`}
            >
              {s.subjectLabel || 'Untitled'}
            </div>
            {live === 'ongoing' && (
              <span className="shrink-0 px-1 py-0.2 rounded bg-sky-700 text-white text-[7.5px] font-bold uppercase tracking-wide">
                Live
              </span>
            )}
            {isCompleted && <CheckCircle2 className="w-2.5 h-2.5 shrink-0 text-emerald-700" />}
            {isCancelled && <XCircle className="w-2.5 h-2.5 shrink-0 text-red-700" />}
          </div>

          {computedRowH >= 52 && (
            <div className="text-[clamp(7.5px,0.62vw,9.5px)] opacity-85 truncate mt-0.5">
              {s.lecturerName}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-1 text-[clamp(7px,0.58vw,9px)] opacity-75 mt-0.5">
          <span className="truncate font-medium">
            {s.batchName ? `${s.batchName} · ` : ''}
            {s.classType === 'Online' ? 'Virtual' : `${s.enrolledStudents}/${s.hallCapacity}`}
          </span>
          <span className="shrink-0 inline-flex items-center gap-0.5">
            {isRelocated && <ArrowRightLeft className="w-2.5 h-2.5 text-amber-800" />}
            {extraCount > 0 && <strong className="text-[8px]">+{extraCount}</strong>}
          </span>
        </div>
      </div>
    );
  };

  // Mobile/small-screen slot-agenda items
  const activeMobileSlot = slots.find((s) => s.id === mobileSlotId) ?? slots[0];
  const mobileSlotSchedules = useMemo(() => {
    if (!activeMobileSlot) return [];
    return daySchedules
      .filter((s) =>
        timesOverlap(s.startTime, s.endTime, activeMobileSlot.startTime, activeMobileSlot.endTime)
      )
      .sort((a, b) => a.classroomName.localeCompare(b.classroomName));
  }, [daySchedules, activeMobileSlot]);

  return (
    <div
      ref={rootRef}
      className={
        tvMode
          ? 'fixed inset-0 z-[80] bg-slate-100 h-screen w-screen overflow-hidden flex flex-col'
          : 'flex flex-col h-[calc(100vh-148px)] min-h-[520px] max-h-[100vh] overflow-hidden gap-2.5'
      }
    >
      {/* Compact Header Banner */}
      <div
        className={`bg-[#112238] text-white shrink-0 ${
          tvMode ? 'px-4 py-2.5' : 'rounded-xl px-4 py-2.5'
        } flex flex-wrap items-center justify-between gap-2.5`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
            <Monitor className="w-4 h-4 text-sky-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1
                className="text-sm sm:text-base font-bold tracking-tight truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                BCAS Ground Floor Display
              </h1>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/12 text-sky-200 text-[9.5px] font-semibold uppercase tracking-wide">
                {dayType}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-2">
              <span>{formatDateDisplay(selectedDate)}</span>
              <span>· {counts.total} classes</span>
              {isToday && <span className="text-sky-300 font-medium">· {counts.ongoing} live</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 font-mono text-xs font-bold tracking-wider tabular-nums text-white">
            {liveClockStr}
          </div>

          {!tvMode && (
            <div className="hidden sm:inline-flex items-center gap-1 bg-white/10 border border-white/15 rounded-lg px-2 py-1">
              <Calendar className="w-3 h-3 text-sky-300" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Display date"
                className="bg-transparent text-[11px] text-white focus:outline-none [color-scheme:dark]"
              />
            </div>
          )}

          {/* Active Halls vs All Halls */}
          <button
            type="button"
            onClick={() => {
              setActiveOnly((prev) => !prev);
              setPageIdx(0);
            }}
            className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeOnly
                ? 'bg-sky-600 text-white hover:bg-sky-500'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
            title="Show only lecture halls that have classes today"
          >
            {activeOnly ? `Active (${counts.activeHalls})` : `All Halls (${allDisplayRows.length})`}
          </button>

          {/* Auto-Paged vs Fit All on One Screen */}
          <button
            type="button"
            onClick={() => {
              setDensity((d) => (d === 'paged' ? 'fit' : 'paged'));
              setPageIdx(0);
            }}
            className={`hidden md:inline-flex px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
              density === 'fit'
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
            title="Switch between readable auto-pages and squeezing all halls onto one screen"
          >
            {density === 'fit' ? 'Fit All (1 Screen)' : 'Auto-Pages'}
          </button>

          {density === 'paged' && pages.length > 1 && !isNarrowScreen && (
            <button
              type="button"
              onClick={() => setAutoCycle((c) => !c)}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-white/10 text-slate-200 hover:bg-white/20 rounded-lg transition-colors"
              title="Pause or resume automatic page rotation"
            >
              {autoCycle ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span className="hidden xl:inline">{autoCycle ? 'Pause' : 'Play'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={refreshing}
            className="p-1.5 text-slate-200 bg-white/10 hover:bg-white/20 rounded-lg transition-colors disabled:opacity-50"
            title="Refresh live schedules"
            aria-label="Refresh live schedules"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void toggleTvMode()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-[#112238] bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            {tvMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{tvMode ? 'Exit TV' : 'Fullscreen TV'}</span>
          </button>
        </div>
      </div>

      {/* Department Legend + Page Indicator Strip */}
      <div
        className={`bg-white border border-slate-200 shrink-0 ${
          tvMode ? 'px-4 py-1.5 border-x-0 border-t-0' : 'rounded-xl px-3.5 py-1.5'
        } flex flex-wrap items-center justify-between gap-2 text-[10.5px]`}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          {activeDepartments.length === 0 ? (
            <span className="text-slate-400">No classes scheduled for {formatDateDisplay(selectedDate)}</span>
          ) : (
            activeDepartments.map((dept) => {
              const tone = getDepartmentTone(dept);
              return (
                <span key={dept} className="inline-flex items-center gap-1 text-slate-700 font-medium whitespace-nowrap">
                  <span className={`w-2 h-2 rounded-xs ${tone.bar}`} />
                  <span>{dept}</span>
                </span>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden lg:flex items-center gap-2.5 text-[9.5px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-emerald-100 border border-emerald-400" />
              Done
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-red-100 border border-red-400" />
              Cancel
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-slate-200 border border-slate-400" />
              Maint.
            </span>
          </div>

          {!isNarrowScreen && density === 'paged' && pages.length > 1 && (
            <div className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg px-1 py-0.5">
              <button
                type="button"
                onClick={() => setPageIdx((p) => (p - 1 + pages.length) % pages.length)}
                className="p-0.5 text-slate-600 hover:text-slate-900"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[10px] font-bold text-slate-800 tabular-nums">
                Page {pageIdx + 1} / {pages.length}
              </span>
              <button
                type="button"
                onClick={() => setPageIdx((p) => (p + 1) % pages.length)}
                className="p-0.5 text-slate-600 hover:text-slate-900"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Responsive Zero-Scroll Matrix Container */}
      <div
        ref={boardContainerRef}
        className={`flex-1 min-h-0 bg-white border border-slate-200 overflow-hidden ${
          tvMode ? 'border-0' : 'rounded-xl'
        }`}
      >
        {isNarrowScreen ? (
          /* Mobile / Small Tablet Responsive Slot Agenda */
          <div className="h-full flex flex-col overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex gap-1.5 overflow-x-auto shrink-0">
              {slots.map((slot) => {
                const active = activeMobileSlot?.id === slot.id;
                const isNow = currentSlot?.id === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setMobileSlotId(slot.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-semibold whitespace-nowrap border transition-colors ${
                      active
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                        : isNow
                          ? 'bg-sky-50 text-sky-800 border-sky-300'
                          : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {formatTime12h(slot.startTime)}
                    {isNow ? ' • NOW' : ''}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              {mobileSlotSchedules.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No classes scheduled for this slot.
                </div>
              ) : (
                mobileSlotSchedules.map((s) => {
                  const tone = getDepartmentTone(s.department);
                  return (
                    <div
                      key={s.id}
                      className={`rounded-lg border p-3 ${tone.bg} ${tone.border} ${tone.text}`}
                      style={{ borderLeftWidth: '4px', borderLeftColor: tone.hex }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold">{s.subjectLabel || 'Untitled'}</div>
                        <span className="text-[10px] font-semibold shrink-0">{s.status}</span>
                      </div>
                      <div className="text-[11px] opacity-90 mt-1">
                        {s.classroomName || 'Online'} · {s.lecturerName}
                      </div>
                      <div className="text-[10px] opacity-75 mt-0.5">
                        {s.department} · {s.batchName || s.classType} ·{' '}
                        {s.classType === 'Online'
                          ? 'Virtual'
                          : `${s.enrolledStudents}/${s.hallCapacity} seats`}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          /* Desktop / TV / Wide Screen Zero-Scroll Exact-Fit Matrix */
          <table className="w-full h-full border-collapse table-fixed">
            <colgroup>
              <col style={{ width: boardSize.width < 1100 ? '13%' : '12.5%' }} />
              {slots.map((slot) => (
                <col
                  key={`col_${slot.id}`}
                  style={{
                    width: `${(boardSize.width < 1100 ? 87 : 87.5) / Math.max(1, slots.length)}%`,
                  }}
                />
              ))}
            </colgroup>

            <thead>
              <tr style={{ height: `${headerRowHeight}px` }}>
                <th className="bg-[#112238] text-white text-left px-2.5 border-r border-b border-slate-700 align-middle">
                  <div className="text-[clamp(8.5px,0.72vw,11px)] font-bold uppercase tracking-wide truncate">
                    Lecture Hall
                  </div>
                  <div className="text-[clamp(7.5px,0.58vw,9.5px)] text-sky-200 font-normal truncate">
                    {visibleRows.length} rows · {slots.length} slots
                  </div>
                </th>
                {slots.map((slot) => {
                  const isNow = currentSlot?.id === slot.id;
                  return (
                    <th
                      key={slot.id}
                      className={`px-1 text-center border-r border-b align-middle ${
                        isNow
                          ? 'bg-sky-700 text-white border-sky-600'
                          : 'bg-[#1e3a5f] text-white border-slate-700'
                      }`}
                    >
                      <div className="text-[clamp(8px,0.68vw,10.5px)] font-bold leading-tight tabular-nums truncate">
                        {formatTime12h(slot.startTime)}
                      </div>
                      <div className="text-[clamp(7.5px,0.58vw,9px)] text-sky-100 leading-tight tabular-nums truncate">
                        – {formatTime12h(slot.endTime)}
                      </div>
                      {isNow && (
                        <div className="mt-0.5 inline-block px-1 py-0.2 rounded bg-white text-sky-800 text-[7.5px] font-bold uppercase leading-tight">
                          Now
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {currentPageRows.map((row, rIdx) => {
                const rowBg = row.isMaintenance
                  ? 'bg-slate-100/90'
                  : row.isVirtual
                    ? 'bg-sky-50/35'
                    : rIdx % 2 === 0
                      ? 'bg-white'
                      : 'bg-slate-50/45';

                return (
                  <tr
                    key={row.key}
                    className={rowBg}
                    style={{ height: `${100 / Math.max(1, rowsPerPage)}%` }}
                  >
                    <td
                      className={`px-2 border-r border-b border-slate-200 align-middle overflow-hidden ${
                        row.isMaintenance
                          ? 'bg-slate-200/80'
                          : row.isVirtual
                            ? 'bg-sky-100/60'
                            : 'bg-slate-50'
                      }`}
                    >
                      <div
                        className={`font-bold text-slate-900 truncate leading-tight ${
                          ultraCompact
                            ? 'text-[clamp(8px,0.62vw,9.5px)]'
                            : 'text-[clamp(9px,0.72vw,11px)]'
                        }`}
                      >
                        {row.name}
                      </div>
                      {computedRowH >= 38 && (
                        <div className="text-[clamp(7px,0.56vw,9px)] text-slate-500 font-mono truncate leading-tight mt-0.5">
                          {row.meta}
                        </div>
                      )}
                    </td>

                    {slots.map((slot) => {
                      const isNow = currentSlot?.id === slot.id;
                      const matches = row.isVirtual
                        ? onlineSessions.filter((s) =>
                            timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime)
                          )
                        : daySchedules.filter(
                            (s) =>
                              s.classroomId === row.facilityId &&
                              timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime)
                          );

                      return (
                        <td
                          key={`${row.key}_${slot.id}`}
                          className={`p-1 border-r border-b border-slate-200 align-middle overflow-hidden ${
                            isNow ? 'bg-sky-50/55' : ''
                          }`}
                        >
                          {renderCell(matches, row.isMaintenance)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}

              {/* Keep exact row proportions when last page has fewer rows */}
              {density === 'paged' &&
                currentPageRows.length < rowsPerPage &&
                Array.from({ length: rowsPerPage - currentPageRows.length }).map((_, fillerIdx) => (
                  <tr
                    key={`filler_${fillerIdx}`}
                    style={{ height: `${100 / Math.max(1, rowsPerPage)}%` }}
                    className="bg-slate-50/20"
                  >
                    <td
                      colSpan={slots.length + 1}
                      className="border-b border-slate-100"
                    />
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer Strip in TV Fullscreen Mode */}
      {tvMode && (
        <div className="bg-[#112238] text-slate-300 px-4 py-1.5 flex items-center justify-between text-[10.5px] shrink-0">
          <span>
            BCAS City Campus Colombo · Live Floor Board (Auto-refresh 60s
            {density === 'paged' && pages.length > 1 && autoCycle
              ? ` · Slides rotate every ${PAGE_INTERVAL_MS / 1000}s`
              : ''}
            )
          </span>
          <span>
            Developed by <strong className="text-white font-semibold">Kavindu Sangeeth Silpage</strong> · © 2026
          </span>
        </div>
      )}
    </div>
  );
}
