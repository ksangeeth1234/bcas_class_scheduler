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
  Clock,
  LayoutGrid,
  List,
  Users,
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
  getDisplayLiveStatus,
  DisplayLiveStatus,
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
type MobileFilter = 'all' | 'live' | 'live-marked' | 'completed' | 'cancelled';
type MobileViewMode = 'cards' | 'grid';

const PAGE_INTERVAL_MS = 10000;
const AUTO_REFRESH_MS = 30000;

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
  const [mobileFilter, setMobileFilter] = useState<MobileFilter>('all');
  const [mobileViewMode, setMobileViewMode] = useState<MobileViewMode>('cards');
  const [boardSize, setBoardSize] = useState({ width: 1280, height: 640 });
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth < 768 : false)
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const boardContainerRef = useRef<HTMLDivElement | null>(null);

  // Track viewport width for reliable phone responsiveness
  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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
  }, [tvMode, isMobileViewport, mobileViewMode]);

  // Live clock tick (every second)
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-refresh schedules from Firebase every 30s while tab is visible
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) {
        void onRefresh();
      }
    }, AUTO_REFRESH_MS);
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

  // Larger header & comfortable readable row heights for lobby monitors / desktop
  const headerRowHeight = 60;
  const availableBodyH = Math.max(240, boardSize.height - headerRowHeight);

  const { pages, rowsPerPage, computedRowH, ultraCompact } = useMemo(() => {
    const total = visibleRows.length;
    if (total === 0) {
      return { pages: [[]], rowsPerPage: 1, computedRowH: 88, ultraCompact: false };
    }

    if (density === 'fit') {
      const exactH = Math.max(30, availableBodyH / total);
      return {
        pages: [visibleRows],
        rowsPerPage: total,
        computedRowH: exactH,
        ultraCompact: exactH < 48,
      };
    }

    // Bigger paged rows so hall names, subject, lecturer, seats, and LIVE badge read clearly from afar
    const minReadableRowH = boardSize.height >= 760 ? 96 : boardSize.height >= 540 ? 86 : 76;
    const perPage = Math.max(1, Math.floor(availableBodyH / minReadableRowH));
    const chunked: Array<typeof visibleRows> = [];
    for (let i = 0; i < total; i += perPage) {
      chunked.push(visibleRows.slice(i, i + perPage));
    }
    const rowH = availableBodyH / Math.min(total, perPage);
    return {
      pages: chunked,
      rowsPerPage: perPage,
      computedRowH: rowH,
      ultraCompact: rowH < 52,
    };
  }, [visibleRows, density, availableBodyH, boardSize.height]);

  useEffect(() => {
    setPageIdx((prev) => (prev >= pages.length ? 0 : prev));
  }, [pages.length]);

  useEffect(() => {
    if (isMobileViewport || density !== 'paged' || !autoCycle || pages.length <= 1) return;
    const timer = window.setInterval(() => {
      setPageIdx((prev) => (prev + 1) % pages.length);
    }, PAGE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isMobileViewport, density, autoCycle, pages.length]);

  const currentPageRows = pages[pageIdx] ?? [];

  const activeDepartments = useMemo(() => {
    const set = new Set<string>();
    daySchedules.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set).sort();
  }, [daySchedules]);

  const counts = useMemo(() => {
    let liveUnmarked = 0;
    let liveMarked = 0;
    let completed = 0;
    let cancelled = 0;
    for (const s of daySchedules) {
      const st = getDisplayLiveStatus(s, today, nowHHMM);
      if (st === 'live') liveUnmarked++;
      else if (st === 'live-marked') {
        liveMarked++;
        completed++;
      } else if (st === 'completed') completed++;
      else if (st === 'cancelled') cancelled++;
    }
    return {
      total: daySchedules.length,
      liveTotal: liveUnmarked + liveMarked,
      liveUnmarked,
      liveMarked,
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

  const useMobileCards = isMobileViewport && mobileViewMode === 'cards';
  const showScrollableGridOnMobile = isMobileViewport && mobileViewMode === 'grid';

  const getTrackerBadge = (status: DisplayLiveStatus, compact = false) => {
    switch (status) {
      case 'live-marked':
        return (
          <span
            className={`shrink-0 inline-flex items-center gap-1 rounded bg-emerald-600 text-white font-extrabold uppercase tracking-wider shadow-xs ${
              compact ? 'px-1.5 py-0.5 text-[8.5px]' : 'px-2 py-0.5 text-[10.5px]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <CheckCircle2 className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
            <span>{compact ? 'Live · ✓' : 'Live & Marked'}</span>
          </span>
        );
      case 'live':
        return (
          <span
            className={`shrink-0 inline-flex items-center gap-1 rounded bg-sky-600 text-white font-extrabold uppercase tracking-wider shadow-xs ${
              compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[11px]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
        );
      case 'completed':
        return (
          <span
            className={`shrink-0 inline-flex items-center gap-1 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold uppercase tracking-wide ${
              compact ? 'px-1.5 py-0.5 text-[8.5px]' : 'px-2 py-0.5 text-[10.5px]'
            }`}
          >
            <CheckCircle2 className={compact ? 'w-2.5 h-2.5 text-emerald-700' : 'w-3.5 h-3.5 text-emerald-700'} />
            Done
          </span>
        );
      case 'cancelled':
        return (
          <span
            className={`shrink-0 inline-flex items-center gap-1 rounded bg-red-100 text-red-800 border border-red-300 font-bold uppercase tracking-wide ${
              compact ? 'px-1.5 py-0.5 text-[8.5px]' : 'px-2 py-0.5 text-[10.5px]'
            }`}
          >
            <XCircle className={compact ? 'w-2.5 h-2.5 text-red-700' : 'w-3.5 h-3.5 text-red-700'} />
            Cancel
          </span>
        );
      case 'upcoming':
        return compact ? null : (
          <span className="shrink-0 inline-flex items-center gap-1 rounded bg-sky-100 text-sky-800 border border-sky-200 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide">
            <Clock className="w-3 h-3" />
            Upcoming
          </span>
        );
      case 'overdue':
        return compact ? null : (
          <span className="shrink-0 inline-flex items-center gap-1 rounded bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide">
            Awaiting
          </span>
        );
    }
  };

  const renderCell = (matching: ScheduleDoc[], isMaint: boolean, isNowSlot: boolean) => {
    if (isMaint) {
      return (
        <div className="h-full w-full flex items-center justify-center rounded-md bg-slate-200/80 text-slate-500 text-xs font-semibold italic">
          Maintenance
        </div>
      );
    }

    if (matching.length === 0) {
      return (
        <div className="h-full w-full flex items-center justify-center text-slate-300 text-sm select-none">
          —
        </div>
      );
    }

    const sorted = [...matching].sort((a, b) => {
      const rank = (sch: ScheduleDoc) => {
        const st = getDisplayLiveStatus(sch, today, nowHHMM);
        if (st === 'live-marked') return 0;
        if (st === 'live') return 1;
        if (st === 'completed') return 2;
        if (st === 'cancelled') return 4;
        return 3;
      };
      return rank(a) - rank(b);
    });
    const s = sorted[0];
    const extraCount = sorted.length - 1;
    const tone = getDepartmentTone(s.department);
    const displayStatus = getDisplayLiveStatus(s, today, nowHHMM);
    const isLiveMarked = displayStatus === 'live-marked';
    const isLiveOnly = displayStatus === 'live';
    const isCancelled = displayStatus === 'cancelled';
    const isCompleted = displayStatus === 'completed';
    const isRelocated = Boolean(s.roomChangeType && s.originalClassroomName);
    const hasHallCap = s.hallCapacity > 0;
    const isOverCap = hasHallCap && s.enrolledStudents > s.hallCapacity;

    const cardStyle = isCancelled
      ? 'bg-red-50 border-red-300 text-red-900'
      : isLiveMarked
        ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400/75 text-emerald-950'
        : isCompleted
          ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
          : isLiveOnly
            ? `${tone.bg} border-sky-500 ring-2 ring-sky-400/70 ${tone.text}`
            : `${tone.bg} ${tone.border} ${tone.text}`;

    const accentHex = isCancelled
      ? '#dc2626'
      : isLiveMarked || isCompleted
        ? '#059669'
        : isLiveOnly
          ? '#0284c7'
          : tone.hex;

    if (ultraCompact) {
      return (
        <div
          className={`h-full w-full rounded border px-1.5 py-0.5 flex flex-col justify-center overflow-hidden leading-tight ${cardStyle}`}
          style={{
            borderLeftWidth: '4px',
            borderLeftColor: accentHex,
          }}
          title={`${s.subjectLabel} · ${s.batchName} · ${s.lecturerName} · ${s.enrolledStudents}/${s.hallCapacity} seats${
            isLiveMarked ? ' · LIVE & MARKED' : isLiveOnly ? ' · LIVE' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-1 min-w-0">
            <div className="text-[10.5px] font-bold truncate">{s.subjectLabel || 'Untitled'}</div>
            {isLiveMarked && (
              <span className="shrink-0 px-1 py-0.2 rounded bg-emerald-600 text-white text-[7.5px] font-extrabold uppercase">
                LIVE·✓
              </span>
            )}
            {isLiveOnly && (
              <span className="shrink-0 px-1 py-0.2 rounded bg-sky-600 text-white text-[8px] font-extrabold uppercase">
                LIVE
              </span>
            )}
          </div>
          <div className="text-[9.5px] opacity-85 truncate mt-0.5">{s.lecturerName}</div>
        </div>
      );
    }

    return (
      <div
        className={`h-full w-full rounded-lg border px-2 py-1.5 flex flex-col justify-between overflow-hidden leading-snug ${cardStyle}`}
        style={{
          borderTopWidth: '4px',
          borderTopColor: accentHex,
        }}
        title={`${s.subjectLabel} (${s.batchName}) — ${s.lecturerName} · ${
          hasHallCap ? `${s.enrolledStudents}/${s.hallCapacity} seats` : 'Online'
        }${
          isLiveMarked
            ? ' · LIVE & MARKED'
            : isNowSlot && isLiveOnly
              ? ' · LIVE NOW'
              : ''
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-1.5">
            <div
              className={`font-extrabold text-[clamp(11px,0.92vw,14px)] leading-tight line-clamp-2 ${
                isCancelled ? 'line-through opacity-75' : ''
              }`}
            >
              {s.subjectLabel || 'Untitled'}
            </div>
            {isLiveMarked && getTrackerBadge('live-marked', true)}
            {isLiveOnly && getTrackerBadge('live', true)}
            {isCompleted && <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />}
            {isCancelled && <XCircle className="w-4 h-4 shrink-0 text-red-700" />}
          </div>

          <div className="text-[clamp(10px,0.78vw,12px)] font-semibold opacity-90 truncate mt-0.5">
            {s.lecturerName}
          </div>
        </div>

        <div className="flex items-center justify-between gap-1 text-[clamp(9.5px,0.72vw,11.5px)] opacity-90 mt-1">
          <span
            className={`truncate font-mono font-semibold tabular-nums ${
              isOverCap ? 'text-red-700 font-bold' : ''
            }`}
          >
            {s.batchName ? `${s.batchName}` : s.classType}
            {hasHallCap
              ? ` · ${s.enrolledStudents}/${s.hallCapacity}`
              : s.classType === 'Online'
                ? ' · Online'
                : ''}
          </span>
          <span className="shrink-0 inline-flex items-center gap-1">
            {isRelocated && (
              <span title={`Changed from ${s.originalClassroomName}`}>
                <ArrowRightLeft className="w-3.5 h-3.5 text-amber-800" />
              </span>
            )}
            {extraCount > 0 && <strong className="text-[10px]">+{extraCount}</strong>}
          </span>
        </div>
      </div>
    );
  };

  // Mobile card agenda items
  const activeMobileSlot = slots.find((s) => s.id === mobileSlotId) ?? slots[0];
  const mobileSlotSchedules = useMemo(() => {
    if (!activeMobileSlot) return [];
    return daySchedules
      .filter((s) =>
        timesOverlap(s.startTime, s.endTime, activeMobileSlot.startTime, activeMobileSlot.endTime)
      )
      .map((s) => ({ schedule: s, live: getDisplayLiveStatus(s, today, nowHHMM) }))
      .filter(({ live }) => {
        if (mobileFilter === 'live') return live === 'live' || live === 'live-marked';
        if (mobileFilter === 'live-marked') return live === 'live-marked';
        if (mobileFilter === 'completed') return live === 'completed' || live === 'live-marked';
        if (mobileFilter === 'cancelled') return live === 'cancelled';
        return true;
      })
      .sort((a, b) => {
        const rank = (st: DisplayLiveStatus) => {
          if (st === 'live-marked') return 0;
          if (st === 'live') return 1;
          if (st === 'completed') return 2;
          if (st === 'upcoming') return 3;
          return 4;
        };
        const diff = rank(a.live) - rank(b.live);
        if (diff !== 0) return diff;
        return (a.schedule.classroomName || 'ZZZ').localeCompare(b.schedule.classroomName || 'ZZZ');
      });
  }, [daySchedules, activeMobileSlot, today, nowHHMM, mobileFilter]);

  const mobileSlotCounts = useMemo(() => {
    if (!activeMobileSlot) return { all: 0, live: 0, liveMarked: 0, completed: 0, cancelled: 0 };
    const inSlot = daySchedules.filter((s) =>
      timesOverlap(s.startTime, s.endTime, activeMobileSlot.startTime, activeMobileSlot.endTime)
    );
    const statuses = inSlot.map((s) => getDisplayLiveStatus(s, today, nowHHMM));
    return {
      all: inSlot.length,
      live: statuses.filter((st) => st === 'live' || st === 'live-marked').length,
      liveMarked: statuses.filter((st) => st === 'live-marked').length,
      completed: statuses.filter((st) => st === 'completed' || st === 'live-marked').length,
      cancelled: statuses.filter((st) => st === 'cancelled').length,
    };
  }, [daySchedules, activeMobileSlot, today, nowHHMM]);

  return (
    <div
      ref={rootRef}
      className={
        tvMode
          ? 'fixed inset-0 z-[80] bg-slate-100 h-screen w-screen overflow-hidden flex flex-col'
          : isMobileViewport
            ? 'flex flex-col gap-3 pb-4'
            : 'flex flex-col h-[calc(100vh-140px)] min-h-[580px] max-h-[100vh] overflow-hidden gap-3'
      }
    >
      {/* Header Banner */}
      <div
        className={`bg-[#112238] text-white shrink-0 ${
          tvMode ? 'px-5 py-3' : 'rounded-xl px-4 py-3 sm:px-5'
        } flex flex-col lg:flex-row lg:items-center justify-between gap-3`}
      >
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Monitor className="w-5 h-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1
                  className="text-base sm:text-lg lg:text-xl font-bold tracking-tight truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  BCAS Ground Floor Display
                </h1>
                <span className="px-2 py-0.5 rounded bg-white/15 text-sky-200 text-[10px] font-bold uppercase tracking-wide">
                  {dayType}
                </span>
                {isToday && counts.liveTotal > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-600 text-white text-[10.5px] font-extrabold uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    {counts.liveTotal} Live
                    {counts.liveMarked > 0 ? ` · ${counts.liveMarked} Marked` : ''}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-2 mt-0.5">
                <span>{formatDateDisplay(selectedDate)}</span>
                <span>· {counts.total} classes</span>
                {counts.completed > 0 && <span className="text-emerald-300">· {counts.completed} done</span>}
              </div>
            </div>
          </div>

          {/* Mobile quick clock */}
          <div className="lg:hidden px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 font-mono text-xs font-bold tracking-wider tabular-nums text-white shrink-0">
            {liveClockStr}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="hidden lg:block px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 font-mono text-sm font-bold tracking-wider tabular-nums text-white">
            {liveClockStr}
          </div>

          {/* Date Picker (visible on mobile AND desktop when not in TV mode) */}
          {!tvMode && (
            <div className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-lg px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Display date"
                className="bg-transparent text-xs text-white focus:outline-none [color-scheme:dark]"
              />
            </div>
          )}

          {/* Mobile Cards vs Full Grid Toggle */}
          {isMobileViewport && (
            <div className="inline-flex rounded-lg bg-white/10 p-0.5 border border-white/15">
              <button
                type="button"
                onClick={() => setMobileViewMode('cards')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  mobileViewMode === 'cards' ? 'bg-white text-[#112238]' : 'text-slate-200'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setMobileViewMode('grid')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  mobileViewMode === 'grid' ? 'bg-white text-[#112238]' : 'text-slate-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Grid
              </button>
            </div>
          )}

          {/* Active Halls vs All Halls */}
          <button
            type="button"
            onClick={() => {
              setActiveOnly((prev) => !prev);
              setPageIdx(0);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeOnly
                ? 'bg-sky-600 text-white hover:bg-sky-500'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
            title="Show only lecture halls that have classes today"
          >
            {activeOnly ? `Active (${counts.activeHalls})` : `All Halls (${allDisplayRows.length})`}
          </button>

          {/* Auto-Paged vs Fit All on One Screen (desktop/tablet) */}
          {!isMobileViewport && (
            <button
              type="button"
              onClick={() => {
                setDensity((d) => (d === 'paged' ? 'fit' : 'paged'));
                setPageIdx(0);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                density === 'fit'
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
              title="Switch between large readable auto-pages and squeezing all halls onto one screen"
            >
              {density === 'fit' ? 'Fit All (1 Screen)' : 'Auto-Pages'}
            </button>
          )}

          {!isMobileViewport && density === 'paged' && pages.length > 1 && (
            <button
              type="button"
              onClick={() => setAutoCycle((c) => !c)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-white/10 text-slate-200 hover:bg-white/20 rounded-lg transition-colors"
              title="Pause or resume automatic page rotation"
            >
              {autoCycle ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span className="hidden xl:inline">{autoCycle ? 'Pause' : 'Play'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={refreshing}
            className="p-2 text-slate-200 bg-white/10 hover:bg-white/20 rounded-lg transition-colors disabled:opacity-50"
            title="Refresh live schedules"
            aria-label="Refresh live schedules"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void toggleTvMode()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#112238] bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            {tvMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{tvMode ? 'Exit TV' : 'Fullscreen TV'}</span>
          </button>
        </div>
      </div>

      {/* Department Legend + Status Key + Page Controls */}
      <div
        className={`bg-white border border-slate-200 shrink-0 ${
          tvMode ? 'px-5 py-2 border-x-0 border-t-0' : 'rounded-xl px-4 py-2'
        } flex flex-wrap items-center justify-between gap-2.5 text-xs`}
      >
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 min-w-0">
          {activeDepartments.length === 0 ? (
            <span className="text-slate-400">No classes scheduled for {formatDateDisplay(selectedDate)}</span>
          ) : (
            activeDepartments.map((dept) => {
              const tone = getDepartmentTone(dept);
              return (
                <span key={dept} className="inline-flex items-center gap-1.5 text-slate-800 font-semibold whitespace-nowrap">
                  <span className={`w-2.5 h-2.5 rounded-xs ${tone.bar}`} />
                  <span>{dept}</span>
                </span>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-600 animate-pulse" />
              Live
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
              Live &amp; Marked
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-400" />
              Done
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-100 border border-red-400" />
              Cancel
            </span>
            <span className="hidden sm:inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-200 border border-slate-400" />
              Maint.
            </span>
          </div>

          {!isMobileViewport && density === 'paged' && pages.length > 1 && (
            <div className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg px-1.5 py-0.5">
              <button
                type="button"
                onClick={() => setPageIdx((p) => (p - 1 + pages.length) % pages.length)}
                className="p-1 text-slate-600 hover:text-slate-900"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-bold text-slate-800 tabular-nums">
                Page {pageIdx + 1} / {pages.length}
              </span>
              <button
                type="button"
                onClick={() => setPageIdx((p) => (p + 1) % pages.length)}
                className="p-1 text-slate-600 hover:text-slate-900"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Board Container */}
      <div
        ref={boardContainerRef}
        className={`flex-1 min-h-0 bg-white border border-slate-200 ${
          showScrollableGridOnMobile ? 'overflow-x-auto overflow-y-auto' : 'overflow-hidden'
        } ${tvMode ? 'border-0' : 'rounded-xl'}`}
      >
        {useMobileCards ? (
          /* Phone-Friendly Large Stacked Hall Card View */
          <div className="flex flex-col">
            {/* Touch-friendly time-slot tabs */}
            <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-50 flex gap-2 overflow-x-auto">
              {slots.map((slot) => {
                const active = activeMobileSlot?.id === slot.id;
                const isNow = currentSlot?.id === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setMobileSlotId(slot.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors flex items-center gap-1.5 shrink-0 ${
                      active
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-xs'
                        : isNow
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
                          : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {isNow && (
                      <span
                        className={`w-2 h-2 rounded-full animate-pulse ${
                          active ? 'bg-emerald-300' : 'bg-emerald-600'
                        }`}
                      />
                    )}
                    <span>{formatTime12h(slot.startTime)}</span>
                    {isNow && <span className="text-[10px] font-extrabold uppercase">LIVE</span>}
                  </button>
                );
              })}
            </div>

            {/* Quick Mobile Filter Pills */}
            <div className="px-3 py-2 border-b border-slate-100 bg-white flex items-center gap-2 overflow-x-auto">
              {(
                [
                  ['all', `All (${mobileSlotCounts.all})`],
                  ['live', `Live (${mobileSlotCounts.live})`],
                  ['live-marked', `Live & Marked (${mobileSlotCounts.liveMarked})`],
                  ['completed', `Done (${mobileSlotCounts.completed})`],
                  ['cancelled', `Cancelled (${mobileSlotCounts.cancelled})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMobileFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors shrink-0 ${
                    mobileFilter === key
                      ? key === 'live-marked'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : key === 'live'
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="p-3 space-y-3">
              {mobileSlotSchedules.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-1.5">
                  <Monitor className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-sm font-semibold text-slate-700">
                    No classes match this slot filter
                  </div>
                  <div className="text-xs text-slate-500">
                    {activeMobileSlot
                      ? `${formatTime12h(activeMobileSlot.startTime)} – ${formatTime12h(activeMobileSlot.endTime)}`
                      : 'Select a time slot above'}
                  </div>
                </div>
              ) : (
                mobileSlotSchedules.map(({ schedule: s, live }) => {
                  const tone = getDepartmentTone(s.department);
                  const isLiveMarked = live === 'live-marked';
                  const isLiveOnly = live === 'live';
                  const isCancelled = live === 'cancelled';
                  const isCompleted = live === 'completed';
                  const hasHallCap = s.hallCapacity > 0;
                  const seatsLeft = s.hallCapacity - s.enrolledStudents;
                  const isOverCap = hasHallCap && s.enrolledStudents > s.hallCapacity;
                  const occPct = hasHallCap
                    ? Math.min(100, Math.max(0, Math.round((s.enrolledStudents / s.hallCapacity) * 100)))
                    : 0;
                  const isRelocated = Boolean(s.roomChangeType && s.originalClassroomName);

                  return (
                    <div
                      key={s.id}
                      className={`rounded-xl border p-4 space-y-2.5 shadow-2xs ${
                        isCancelled
                          ? 'bg-red-50 border-red-300 text-red-950'
                          : isLiveMarked
                            ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400/70 text-emerald-950'
                            : isCompleted
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                              : isLiveOnly
                                ? `${tone.bg} border-sky-500 ring-2 ring-sky-400/65 ${tone.text}`
                                : `${tone.bg} ${tone.border} ${tone.text}`
                      }`}
                      style={{
                        borderLeftWidth: '5px',
                        borderLeftColor: isCancelled
                          ? '#dc2626'
                          : isLiveMarked || isCompleted
                            ? '#059669'
                            : isLiveOnly
                              ? '#0284c7'
                              : tone.hex,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wide opacity-80">
                            {s.classroomName || 'Online Lecture'} · {s.department}
                          </div>
                          <div
                            className={`text-base font-extrabold leading-snug mt-0.5 ${
                              isCancelled ? 'line-through opacity-75' : ''
                            }`}
                          >
                            {s.subjectLabel || 'Untitled'}
                          </div>
                        </div>
                        {getTrackerBadge(live)}
                      </div>

                      <div className="text-sm font-semibold opacity-90">
                        {s.lecturerName}
                        {s.coLecturerName ? ` / ${s.coLecturerName}` : ''}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium opacity-85">
                        <span className="font-mono tabular-nums">
                          {formatTime12h(s.startTime)} – {formatTime12h(s.endTime)}
                        </span>
                        {s.batchName && <span>· {s.batchName}</span>}
                        <span>· {s.classType}</span>
                      </div>

                      {hasHallCap && (
                        <div className="pt-1 space-y-1">
                          <div className="flex items-center justify-between text-xs font-mono font-semibold tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" />
                              {s.enrolledStudents} / {s.hallCapacity} allocated
                            </span>
                            <span className={isOverCap ? 'text-red-700 font-bold' : 'text-emerald-800'}>
                              {isOverCap ? `Over by ${Math.abs(seatsLeft)}` : `${seatsLeft} left`}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-white/80 overflow-hidden border border-slate-200/70">
                            <div
                              className={`h-full rounded-full ${
                                isOverCap
                                  ? 'bg-red-500'
                                  : occPct >= 85
                                    ? 'bg-amber-500'
                                    : occPct > 0
                                      ? 'bg-emerald-600'
                                      : 'bg-slate-200'
                              }`}
                              style={{ width: `${occPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {isRelocated && (
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 bg-amber-100/90 border border-amber-300 rounded-lg px-2.5 py-1.5">
                          <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Hall changed: {s.originalClassroomName} → <strong>{s.classroomName}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          /* Desktop / TV Large Matrix (also horizontally scrollable on phone when user taps Grid) */
          <table
            className={`border-collapse table-fixed ${
              showScrollableGridOnMobile ? 'min-w-[980px] w-full' : 'w-full h-full'
            }`}
          >
            <colgroup>
              <col
                style={{
                  width: showScrollableGridOnMobile
                    ? '150px'
                    : boardSize.width < 1100
                      ? '14.5%'
                      : '14%',
                }}
              />
              {slots.map((slot) => (
                <col
                  key={`col_${slot.id}`}
                  style={{
                    width: showScrollableGridOnMobile
                      ? '150px'
                      : `${(boardSize.width < 1100 ? 85.5 : 86) / Math.max(1, slots.length)}%`,
                  }}
                />
              ))}
            </colgroup>

            <thead>
              <tr style={{ height: `${headerRowHeight}px` }}>
                <th
                  className={`bg-[#112238] text-white text-left px-3 border-r border-b border-slate-700 align-middle ${
                    showScrollableGridOnMobile ? 'sticky left-0 z-20' : ''
                  }`}
                >
                  <div className="text-[clamp(11px,0.88vw,13.5px)] font-extrabold uppercase tracking-wide truncate">
                    Lecture Hall
                  </div>
                  <div className="text-[clamp(9.5px,0.68vw,11px)] text-sky-200 font-normal truncate">
                    {visibleRows.length} halls · {slots.length} slots
                  </div>
                </th>
                {slots.map((slot) => {
                  const isNow = currentSlot?.id === slot.id;
                  return (
                    <th
                      key={slot.id}
                      className={`px-1.5 text-center border-r border-b align-middle ${
                        isNow
                          ? 'bg-emerald-700 text-white border-emerald-600'
                          : 'bg-[#1e3a5f] text-white border-slate-700'
                      }`}
                    >
                      <div className="text-[clamp(10.5px,0.82vw,13px)] font-bold leading-tight tabular-nums truncate">
                        {formatTime12h(slot.startTime)}
                      </div>
                      <div className="text-[clamp(9.5px,0.68vw,11px)] text-sky-100 leading-tight tabular-nums truncate">
                        – {formatTime12h(slot.endTime)}
                      </div>
                      {isNow && (
                        <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white text-emerald-800 text-[9px] font-extrabold uppercase leading-none">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                          LIVE
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {(showScrollableGridOnMobile ? visibleRows : currentPageRows).map((row, rIdx) => {
                const rowBg = row.isMaintenance
                  ? 'bg-slate-100/90'
                  : row.isVirtual
                    ? 'bg-sky-50/35'
                    : rIdx % 2 === 0
                      ? 'bg-white'
                      : 'bg-slate-50/50';

                return (
                  <tr
                    key={row.key}
                    className={rowBg}
                    style={{
                      height: showScrollableGridOnMobile
                        ? '88px'
                        : `${100 / Math.max(1, rowsPerPage)}%`,
                    }}
                  >
                    <td
                      className={`px-3 border-r border-b border-slate-200 align-middle overflow-hidden ${
                        showScrollableGridOnMobile ? 'sticky left-0 z-10' : ''
                      } ${
                        row.isMaintenance
                          ? 'bg-slate-200'
                          : row.isVirtual
                            ? 'bg-sky-100'
                            : 'bg-slate-50'
                      }`}
                    >
                      <div
                        className={`font-extrabold text-slate-900 truncate leading-tight ${
                          ultraCompact
                            ? 'text-[clamp(10px,0.75vw,12px)]'
                            : 'text-[clamp(11px,0.88vw,14px)]'
                        }`}
                      >
                        {row.name}
                      </div>
                      {(showScrollableGridOnMobile || computedRowH >= 42) && (
                        <div className="text-[clamp(9.5px,0.68vw,11px)] text-slate-500 font-mono truncate leading-tight mt-0.5">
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
                          className={`p-1.5 border-r border-b border-slate-200 align-middle overflow-hidden ${
                            isNow ? 'bg-emerald-50/45' : ''
                          }`}
                        >
                          {renderCell(matches, row.isMaintenance, isNow)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}

              {/* Keep exact row proportions when last page has fewer rows */}
              {!showScrollableGridOnMobile &&
                density === 'paged' &&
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
        <div className="bg-[#112238] text-slate-300 px-5 py-2 flex items-center justify-between text-xs shrink-0">
          <span>
            BCAS City Campus Colombo · Live Floor Board (Auto-refresh {AUTO_REFRESH_MS / 1000}s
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
