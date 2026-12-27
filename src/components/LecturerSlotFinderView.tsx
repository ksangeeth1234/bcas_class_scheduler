import { useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  Wifi,
  XCircle,
} from 'lucide-react';
import pandaScoutImg from '../assets/images/panda_slot_scout_1798371179498.jpg';
import {
  getDayScheduleType,
  getDepartmentTone,
  getGroupedLecturers,
  getSlotsForDate,
} from '../data/bcasDirectory';
import {
  addDays,
  formatDateDisplay,
  formatDurationCompact,
  formatTime12h,
  getDayName,
  isActiveSchedule,
  timesOverlap,
  todayISO,
} from '../lib/schedulerEngine';
import { Lecturer, ScheduleDoc, TimeSlot } from '../types';
import { ComboboxOption, SearchableCombobox } from './SearchableCombobox';
import { PandaSlotLoader } from './SmartLoader';

interface LecturerSlotFinderViewProps {
  lecturers: Lecturer[];
  schedules: ScheduleDoc[];
  canEdit: boolean;
  onBookSlot: (lecturerId: string, date: string, slotId: string) => void;
}

interface SlotCheckResult {
  slot: TimeSlot;
  conflicts: ScheduleDoc[];
  isFree: boolean;
}

interface SearchSnapshot {
  lecturerId: string;
  date: string;
}

export function LecturerSlotFinderView({
  lecturers,
  schedules,
  canEdit,
  onBookSlot,
}: LecturerSlotFinderViewProps) {
  const today = todayISO();
  const [selectedLecturerId, setSelectedLecturerId] = useState('');
  const [selectedDate, setSelectedDate] = useState(today);
  const [searching, setSearching] = useState(false);
  const [resultQuery, setResultQuery] = useState<SearchSnapshot | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'free' | 'busy'>('all');
  const timerRef = useRef<number | null>(null);

  const groupedLecturers = useMemo(() => getGroupedLecturers(lecturers), [lecturers]);

  const lecturerOptions: ComboboxOption[] = useMemo(() => {
    const opts: ComboboxOption[] = [];
    for (const g of groupedLecturers) {
      const tone = getDepartmentTone(g.department);
      for (const l of g.lecturers) {
        opts.push({
          value: l.id,
          label: l.name,
          sublabel: `${l.designation} · ${l.facultyType}`,
          meta: l.id,
          group: `Department of ${g.department}`,
          accentHex: tone.hex,
        });
      }
    }
    return opts;
  }, [groupedLecturers]);

  const pendingLecturer = useMemo(
    () => lecturers.find((l) => l.id === selectedLecturerId) ?? null,
    [lecturers, selectedLecturerId]
  );

  const runPandaSearch = (lecId?: string, targetDate?: string) => {
    const useLecId = lecId ?? selectedLecturerId;
    const useDate = targetDate ?? selectedDate;
    if (!useLecId || !useDate) return;

    if (timerRef.current) window.clearTimeout(timerRef.current);
    setSelectedLecturerId(useLecId);
    setSelectedDate(useDate);
    setSearching(true);

    timerRef.current = window.setTimeout(() => {
      setResultQuery({ lecturerId: useLecId, date: useDate });
      setFilterMode('all');
      setSearching(false);
      timerRef.current = null;
    }, 1350);
  };

  // Evaluate slots strictly from the confirmed Panda search snapshot
  const analysis = useMemo(() => {
    if (!resultQuery) return null;
    const lecturer = lecturers.find((l) => l.id === resultQuery.lecturerId);
    if (!lecturer) return null;

    const date = resultQuery.date;
    const daySlots = getSlotsForDate(date);
    const dayType = getDayScheduleType(date);
    const dayName = getDayName(date);

    const activeOnDate = schedules
      .filter(
        (s) =>
          s.scheduleDate === date &&
          isActiveSchedule(s) &&
          (s.lecturerId === lecturer.id || s.coLecturerId === lecturer.id)
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    const slotResults: SlotCheckResult[] = daySlots.map((slot) => {
      const conflicts = activeOnDate.filter((s) =>
        timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime)
      );
      return {
        slot,
        conflicts,
        isFree: conflicts.length === 0,
      };
    });

    // Catch any custom-timed sessions outside preset grid hours (e.g. evening 17:30–19:30)
    const outsideGridSessions = activeOnDate.filter(
      (s) => !daySlots.some((slot) => timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime))
    );

    const freeSlots = slotResults.filter((r) => r.isFree);
    const busySlots = slotResults.filter((r) => !r.isFree);
    const totalFreeHours =
      Math.round(freeSlots.reduce((sum, r) => sum + r.slot.durationHrs, 0) * 100) / 100;
    const totalBookedHours =
      Math.round(activeOnDate.reduce((sum, s) => sum + (Number(s.totalHours) || 0), 0) * 100) / 100;

    // 7-day preview starting from selected date
    const next7Days = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(date, i);
      const slots = getSlotsForDate(d);
      const dayActive = schedules.filter(
        (s) =>
          s.scheduleDate === d &&
          isActiveSchedule(s) &&
          (s.lecturerId === lecturer.id || s.coLecturerId === lecturer.id)
      );
      const freeCount = slots.filter(
        (sl) => !dayActive.some((s) => timesOverlap(s.startTime, s.endTime, sl.startTime, sl.endTime))
      ).length;
      return {
        date: d,
        shortDay: getDayName(d).slice(0, 3),
        dayNum: d.slice(8, 10),
        freeCount,
        totalCount: slots.length,
      };
    });

    // Next date with at least one free slot (within 30 days)
    let nextAvailableDate: string | null = null;
    if (freeSlots.length === 0) {
      for (let i = 1; i <= 30; i++) {
        const cand = addDays(date, i);
        const slots = getSlotsForDate(cand);
        const candActive = schedules.filter(
          (s) =>
            s.scheduleDate === cand &&
            isActiveSchedule(s) &&
            (s.lecturerId === lecturer.id || s.coLecturerId === lecturer.id)
        );
        const hasFree = slots.some(
          (sl) => !candActive.some((s) => timesOverlap(s.startTime, s.endTime, sl.startTime, sl.endTime))
        );
        if (hasFree) {
          nextAvailableDate = cand;
          break;
        }
      }
    }

    return {
      lecturer,
      date,
      dayName,
      dayType,
      slotResults,
      freeSlots,
      busySlots,
      outsideGridSessions,
      totalFreeHours,
      totalBookedHours,
      next7Days,
      nextAvailableDate,
    };
  }, [resultQuery, lecturers, schedules]);

  const displayedSlots = useMemo(() => {
    if (!analysis) return [];
    if (filterMode === 'free') return analysis.freeSlots;
    if (filterMode === 'busy') return analysis.busySlots;
    return analysis.slotResults;
  }, [analysis, filterMode]);

  const quickDates = [
    { label: 'Today', value: today },
    { label: 'Tomorrow', value: addDays(today, 1) },
    { label: '+7 Days', value: addDays(today, 7) },
  ];

  const isDirty =
    Boolean(resultQuery) &&
    (selectedLecturerId !== resultQuery?.lecturerId || selectedDate !== resultQuery?.date);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Lecturer Available Slots
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pick a lecturer and a date—our Panda Scout will scan the timetable and spot every open time slot for you.
          </p>
        </div>
      </div>

      {/* Search Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Lecturer <span className="text-red-600">*</span>
            </label>
            <SearchableCombobox
              options={lecturerOptions}
              value={selectedLecturerId}
              onChange={(val) => setSelectedLecturerId(val)}
              placeholder="Search lecturer by name, department or ID..."
              emptyText="No matching lecturer found"
            />
          </div>

          <div className="lg:col-span-4">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Select Date <span className="text-red-600">*</span>
              </label>
              <div className="flex items-center gap-1">
                {quickDates.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => setSelectedDate(q.value)}
                    className={`px-2 py-0.5 rounded text-[10.5px] font-semibold transition-colors ${
                      selectedDate === q.value
                        ? 'bg-[#112238] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white tabular-nums"
            />
          </div>

          <div className="lg:col-span-3">
            <button
              type="button"
              disabled={!selectedLecturerId || !selectedDate || searching}
              onClick={() => runPandaSearch()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#112238] hover:bg-[#1e3a5f] text-white text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Search className="w-4 h-4 text-emerald-300" />
              <span>{isDirty ? 'Re-scan with Panda' : 'Find Available Slots'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Idle State with Charming Panda Scout Welcome */}
      {!analysis && (
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-12 text-center flex flex-col items-center">
          <div className="relative w-44 h-44 mb-4 flex items-center justify-center">
            <img
              src={pandaScoutImg}
              alt="Friendly Panda Scout ready to search"
              className="w-40 h-40 object-contain select-none bcas-panda-bob"
            />
            <div
              className="absolute bottom-2 left-1/2 -translate-x-1/2 w-24 h-2.5 rounded-full bg-slate-900 bcas-panda-shadow"
              aria-hidden="true"
            />
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700 mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Panda Scout is Ready</span>
          </div>
          <h2
            className="text-lg font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Who should I check today?
          </h2>
          <p className="text-xs text-slate-500 mt-1.5 max-w-md leading-relaxed">
            Choose any Internal or Visiting lecturer above, pick a date, and click <strong>Find Available Slots</strong>. I&apos;ll check every physical, online, and custom-timed session so you never double-book.
          </p>
        </div>
      )}

      {/* Results Workspace */}
      {analysis && (
        <div className="space-y-5">
          {/* Lecturer Summary Banner with Panda Sticker */}
          {(() => {
            const tone = getDepartmentTone(analysis.lecturer.department);
            return (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-5 overflow-hidden relative">
                <div
                  className="absolute inset-y-0 left-0 w-1.5"
                  style={{ backgroundColor: tone.hex }}
                  aria-hidden="true"
                />
                <div className="flex items-center gap-4 pl-2">
                  <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 shrink-0 flex items-center justify-center overflow-hidden">
                    <img
                      src={pandaScoutImg}
                      alt="Panda Scout"
                      className="w-14 h-14 object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900 truncate">
                        {analysis.lecturer.name}
                      </h2>
                      <span className="text-[10.5px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        {analysis.lecturer.id}
                      </span>
                      <span
                        className="text-[10.5px] font-semibold px-2 py-0.5 rounded border"
                        style={{
                          borderColor: tone.hex,
                          color: tone.hex,
                          backgroundColor: '#ffffff',
                        }}
                      >
                        {analysis.lecturer.department}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>{analysis.lecturer.designation} · {analysis.lecturer.facultyType}</span>
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <CalendarDays className="w-3.5 h-3.5 text-[#1e3a5f]" />
                        {formatDateDisplay(analysis.date)} ({analysis.dayType} schedule)
                      </span>
                    </div>
                    <div className="text-xs font-medium text-emerald-700 mt-1">
                      {analysis.freeSlots.length > 0
                        ? `Panda found ${analysis.freeSlots.length} open slot${analysis.freeSlots.length === 1 ? '' : 's'} (${formatDurationCompact(analysis.totalFreeHours)} free) on ${analysis.dayName}!`
                        : `Panda checked everything — ${analysis.lecturer.name} is fully booked on ${analysis.dayName}.`}
                    </div>
                  </div>
                </div>

                {/* Summary Stat Tiles */}
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-center min-w-[92px]">
                    <div className="text-xl font-bold text-emerald-700 tabular-nums">
                      {analysis.freeSlots.length}
                    </div>
                    <div className="text-[10.5px] font-semibold text-emerald-800">Free Slots</div>
                  </div>
                  <div className="bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 text-center min-w-[92px]">
                    <div className="text-xl font-bold text-rose-700 tabular-nums">
                      {analysis.busySlots.length}
                    </div>
                    <div className="text-[10.5px] font-semibold text-rose-800">Busy Slots</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-center min-w-[92px]">
                    <div className="text-xl font-bold text-[#112238] tabular-nums">
                      {formatDurationCompact(analysis.totalFreeHours)}
                    </div>
                    <div className="text-[10.5px] font-semibold text-slate-600">Free Time</div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 7-Day Quick Availability Strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-emerald-700" />
                7-Day Quick Glance
              </span>
              <span className="text-[11px] text-slate-500">Click any day to scan with Panda</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {analysis.next7Days.map((d) => {
                const isSelected = d.date === analysis.date;
                const fillPct = d.totalCount > 0 ? Math.round((d.freeCount / d.totalCount) * 100) : 0;
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => runPandaSearch(analysis.lecturer.id, d.date)}
                    className={`rounded-xl p-2.5 border text-left transition-colors ${
                      isSelected
                        ? 'bg-[#112238] border-[#112238] text-white'
                        : d.freeCount > 0
                          ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50 text-slate-900'
                          : 'bg-rose-50/50 border-rose-200 hover:bg-rose-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className={isSelected ? 'text-slate-300' : 'text-slate-500'}>
                        {d.shortDay}
                      </span>
                      <span className="font-mono tabular-nums">{d.dayNum}</span>
                    </div>
                    <div className="mt-1.5 text-xs font-bold tabular-nums">
                      {d.freeCount}/{d.totalCount} free
                    </div>
                    <div
                      className={`mt-1.5 h-1.5 rounded-full overflow-hidden ${
                        isSelected ? 'bg-white/20' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className={`h-full rounded-full ${
                          d.freeCount === 0
                            ? 'bg-rose-500'
                            : isSelected
                              ? 'bg-emerald-400'
                              : 'bg-emerald-600'
                        }`}
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Tabs + Slots Grid */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex bg-slate-100 border border-slate-200 rounded-lg p-1 text-xs">
                {(
                  [
                    ['all', `All Slots (${analysis.slotResults.length})`],
                    ['free', `Free (${analysis.freeSlots.length})`],
                    ['busy', `Booked (${analysis.busySlots.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilterMode(id)}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                      filterMode === id
                        ? id === 'free'
                          ? 'bg-emerald-700 text-white'
                          : id === 'busy'
                            ? 'bg-rose-700 text-white'
                            : 'bg-[#112238] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {analysis.nextAvailableDate && (
                <button
                  type="button"
                  onClick={() => runPandaSearch(analysis.lecturer.id, analysis.nextAvailableDate!)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Jump to next free date: {formatDateDisplay(analysis.nextAvailableDate)}</span>
                </button>
              )}
            </div>

            {displayedSlots.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <img
                  src={pandaScoutImg}
                  alt="Panda Scout"
                  className="w-24 h-24 object-contain mx-auto opacity-85"
                />
                <div className="text-sm font-bold text-slate-800">
                  {filterMode === 'free'
                    ? 'No free slots on this date'
                    : 'No booked slots on this date — wide open!'}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {displayedSlots.map(({ slot, conflicts, isFree }) => (
                  <div
                    key={slot.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                      isFree
                        ? 'bg-emerald-50/45 border-emerald-200 hover:border-emerald-300'
                        : 'bg-slate-50/80 border-slate-200'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                            {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatDurationCompact(slot.durationHrs)}
                            </span>
                            <span>· {slot.period}</span>
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold border shrink-0 ${
                            isFree
                              ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                              : 'bg-rose-50 border-rose-200 text-rose-800'
                          }`}
                        >
                          {isFree ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              Available
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3" />
                              Booked
                            </>
                          )}
                        </span>
                      </div>

                      {!isFree && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                          {conflicts.map((c) => (
                            <div
                              key={c.id}
                              className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-[11px] space-y-0.5"
                            >
                              <div className="font-bold text-slate-900 truncate">
                                {c.subjectLabel || 'Scheduled Class'}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-600">
                                {c.batchName && <span className="font-medium">{c.batchName}</span>}
                                <span className="inline-flex items-center gap-0.5">
                                  {c.classType === 'Online' ? (
                                    <Wifi className="w-3 h-3 text-sky-600" />
                                  ) : (
                                    <MapPin className="w-3 h-3 text-slate-400" />
                                  )}
                                  {c.classroomName || (c.classType === 'Online' ? 'Online' : 'Hall TBA')}
                                </span>
                              </div>
                              <div className="font-mono text-[10px] text-slate-500">
                                {formatTime12h(c.startTime)} – {formatTime12h(c.endTime)}
                                {c.classType === 'Online' ? ' · Online' : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {isFree && canEdit && (
                      <button
                        type="button"
                        onClick={() => onBookSlot(analysis.lecturer.id, analysis.date, slot.id)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Book This Slot</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Extra custom-time classes outside preset grid */}
            {analysis.outsideGridSessions.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Additional Custom-Time Classes on {formatDateDisplay(analysis.date)}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {analysis.outsideGridSessions.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg bg-amber-50/70 border border-amber-200 px-3 py-2.5 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {c.subjectLabel} {c.batchName ? `· ${c.batchName}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          {c.classroomName || 'Online Session'} · {c.classType}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-bold text-amber-900 shrink-0 tabular-nums">
                        {formatTime12h(c.startTime)} – {formatTime12h(c.endTime)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Animated Panda Scout Search Loader */}
      <PandaSlotLoader
        open={searching}
        lecturerName={pendingLecturer?.name ?? 'lecturer'}
        dateLabel={formatDateDisplay(selectedDate)}
      />
    </div>
  );
}
