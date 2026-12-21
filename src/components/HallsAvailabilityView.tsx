import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Edit3,
  X,
  Check,
  CalendarPlus,
  AlertTriangle,
  Box,
  Table2,
  CalendarRange,
  Calendar,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import {
  ROOM_CATEGORIES,
  getDayScheduleType,
  getSlotsForDate,
  getSlotsForDayName,
} from '../data/bcasDirectory';
import { Classroom, ClassroomSettingDoc, HallStatus, ScheduleDoc } from '../types';
import {
  MonthDayFilter,
  currentTimeHHMM,
  findCurrentTimeSlot,
  formatDateDisplay,
  formatMonthLabel,
  formatShortDate,
  formatTime12h,
  getHallAvailabilityForSlot,
  getMonthISOOffset,
  getMonthlyHallAvailability,
  todayISO,
} from '../lib/schedulerEngine';
import { saveClassroomSetting } from '../lib/firestoreService';
import { Campus3DHallItem, Campus3DView } from './Campus3DView';

interface HallsAvailabilityViewProps {
  uid: string;
  classrooms: Classroom[];
  roomSettings: ClassroomSettingDoc[];
  schedules: ScheduleDoc[];
  canEdit: boolean;
  onBookHall: (classroomId: string, date: string, slotId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type CheckMode = 'date' | 'month';
type DisplayMode = '3d' | 'table';

const DAY_FILTER_OPTIONS: Array<{ value: MonthDayFilter; label: string }> = [
  { value: 'Weekday', label: 'All Weekdays (Mon–Fri)' },
  { value: 'Monday', label: 'Every Monday' },
  { value: 'Tuesday', label: 'Every Tuesday' },
  { value: 'Wednesday', label: 'Every Wednesday' },
  { value: 'Thursday', label: 'Every Thursday' },
  { value: 'Friday', label: 'Every Friday' },
  { value: 'Saturday', label: 'Every Saturday' },
  { value: 'Sunday', label: 'Every Sunday' },
];

export function HallsAvailabilityView({
  uid,
  classrooms,
  roomSettings,
  schedules,
  canEdit,
  onBookHall,
  onRefresh,
  onToast,
}: HallsAvailabilityViewProps) {
  const [checkMode, setCheckMode] = useState<CheckMode>('date');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('3d');

  // Single-date controls
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const daySlots = useMemo(() => getSlotsForDate(selectedDate), [selectedDate]);
  const dayType = useMemo(() => getDayScheduleType(selectedDate), [selectedDate]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>(() => {
    const active = findCurrentTimeSlot(todayISO(), currentTimeHHMM());
    return active?.id ?? getSlotsForDate(todayISO())[0].id;
  });

  useEffect(() => {
    if (!daySlots.some((s) => s.id === selectedSlotId)) {
      const active =
        selectedDate === todayISO()
          ? findCurrentTimeSlot(selectedDate, currentTimeHHMM())
          : null;
      setSelectedSlotId(active?.id ?? daySlots[0].id);
    }
  }, [daySlots, selectedSlotId, selectedDate]);

  // Month / Next-Month controls
  const nextMonthISO = useMemo(() => getMonthISOOffset(1), []);
  const thisMonthISO = useMemo(() => getMonthISOOffset(0), []);
  const [selectedMonth, setSelectedMonth] = useState(nextMonthISO);
  const [monthDayFilter, setMonthDayFilter] = useState<MonthDayFilter>('Weekday');
  const monthSlots = useMemo(
    () =>
      getSlotsForDayName(
        monthDayFilter === 'Saturday'
          ? 'Saturday'
          : monthDayFilter === 'Sunday'
            ? 'Sunday'
            : 'Monday'
      ),
    [monthDayFilter]
  );
  const [monthSlotId, setMonthSlotId] = useState<string>(monthSlots[0].id);

  useEffect(() => {
    if (!monthSlots.some((s) => s.id === monthSlotId)) {
      setMonthSlotId(monthSlots[0].id);
    }
  }, [monthSlots, monthSlotId]);

  // Shared filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [minSeats, setMinSeats] = useState(0);
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  // Selected 3D / inspector hall
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);

  // Edit capacity modal state
  const [editingRoom, setEditingRoom] = useState<Classroom | null>(null);
  const [editCapacity, setEditCapacity] = useState(30);
  const [editStatus, setEditStatus] = useState<HallStatus>('Active');
  const [editNote, setEditNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Single-date data
  const availabilityRows = useMemo(
    () => getHallAvailabilityForSlot(classrooms, schedules, selectedDate, [selectedSlotId]),
    [classrooms, schedules, selectedDate, selectedSlotId]
  );

  // Month data
  const monthlyResult = useMemo(
    () =>
      getMonthlyHallAvailability(
        classrooms,
        schedules,
        selectedMonth,
        monthDayFilter,
        monthSlotId
      ),
    [classrooms, schedules, selectedMonth, monthDayFilter, monthSlotId]
  );

  const filteredSingle = useMemo(() => {
    const q = search.trim().toLowerCase();
    return availabilityRows.filter((row) => {
      if (categoryFilter !== 'All' && row.classroom.category !== categoryFilter) return false;
      if (onlyAvailable && row.status !== 'Available' && row.status !== 'Virtual') return false;
      if (minSeats > 0 && row.availableSeats < minSeats) return false;
      if (q) {
        const hay = `${row.classroom.facilityId} ${row.classroom.name} ${row.classroom.category} ${row.occupyingSchedule?.lecturerName ?? ''} ${row.occupyingSchedule?.subjectLabel ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [availabilityRows, categoryFilter, onlyAvailable, minSeats, search]);

  const filteredMonthly = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthlyResult.rows.filter((row) => {
      if (categoryFilter !== 'All' && row.classroom.category !== categoryFilter) return false;
      if (onlyAvailable && row.status !== 'Available' && row.status !== 'Virtual') return false;
      if (minSeats > 0 && row.classroom.capacity < minSeats) return false;
      if (q) {
        const bookedText = row.bookedDates
          .map((b) => `${b.schedule.lecturerName} ${b.schedule.subjectLabel}`)
          .join(' ');
        const hay = `${row.classroom.facilityId} ${row.classroom.name} ${row.classroom.category} ${bookedText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthlyResult.rows, categoryFilter, onlyAvailable, minSeats, search]);

  const singleTotals = useMemo(() => {
    const physical = availabilityRows.filter((r) => !r.classroom.isVirtual);
    return {
      totalHalls: physical.length,
      freeHalls: physical.filter((r) => r.status === 'Available').length,
      occupiedHalls: physical.filter((r) => r.status === 'Occupied').length,
      maintenanceHalls: physical.filter((r) => r.status === 'Maintenance').length,
      totalSeats: physical.reduce((s, r) => s + r.totalSeats, 0),
      occupiedSeats: physical.reduce((s, r) => s + r.occupiedSeats, 0),
      availableSeats: physical.reduce((s, r) => s + r.availableSeats, 0),
    };
  }, [availabilityRows]);

  const monthTotals = useMemo(() => {
    const physical = monthlyResult.rows.filter((r) => !r.classroom.isVirtual);
    return {
      totalHalls: physical.length,
      freeAllMonth: physical.filter((r) => r.status === 'Available').length,
      partialHalls: physical.filter((r) => r.status === 'Partial').length,
      fullyBooked: physical.filter((r) => r.status === 'Occupied').length,
      maintenance: physical.filter((r) => r.status === 'Maintenance').length,
      datesChecked: monthlyResult.dates.length,
    };
  }, [monthlyResult]);

  // Build 3D scene items for active mode
  const threeDItems: Campus3DHallItem[] = useMemo(() => {
    if (checkMode === 'date') {
      const matchedSet = new Set(filteredSingle.map((r) => r.classroom.facilityId));
      return availabilityRows.map((row) => ({
        classroom: row.classroom,
        status: row.status,
        utilizationPct: row.status === 'Available' ? 100 : row.utilizationPct,
        badgeText:
          row.status === 'Available'
            ? `${row.availableSeats} free`
            : row.status === 'Occupied'
              ? `${row.occupiedSeats}/${row.totalSeats} used`
              : row.status === 'Maintenance'
                ? 'Maintenance'
                : 'Virtual',
        subtitleText:
          row.status === 'Occupied' && row.occupyingSchedule
            ? `${row.occupyingSchedule.lecturerName} · ${row.occupyingSchedule.subjectLabel}`
            : row.status === 'Available'
              ? 'Available for booking'
              : row.status,
        matchesFilter: matchedSet.has(row.classroom.facilityId),
      }));
    }

    const matchedSet = new Set(filteredMonthly.map((r) => r.classroom.facilityId));
    return monthlyResult.rows.map((row) => ({
      classroom: row.classroom,
      status: row.status,
      utilizationPct:
        row.totalDates > 0
          ? Math.round(((row.totalDates - row.freeDates.length) / row.totalDates) * 100) || 8
          : 0,
      badgeText:
        row.status === 'Maintenance'
          ? 'Maintenance'
          : row.status === 'Available'
            ? `Free ${row.freeDates.length}/${row.totalDates}`
            : row.status === 'Occupied'
              ? 'Full all month'
              : `${row.freeDates.length}/${row.totalDates} free`,
      subtitleText:
        row.status === 'Available'
          ? `Open every matching day in ${formatMonthLabel(selectedMonth)}`
          : row.status === 'Partial'
            ? `${row.bookedDates.length} booked · ${row.freeDates.length} open dates`
            : row.status === 'Occupied'
              ? `No open slots in ${formatMonthLabel(selectedMonth)}`
              : row.status,
      matchesFilter: matchedSet.has(row.classroom.facilityId),
    }));
  }, [checkMode, availabilityRows, filteredSingle, monthlyResult.rows, filteredMonthly, selectedMonth]);

  const activeSingleSlotLabel =
    daySlots.find((s) => s.id === selectedSlotId)?.label ?? '';
  const activeMonthSlotLabel =
    monthSlots.find((s) => s.id === monthSlotId)?.label ?? '';

  const modeLabel =
    checkMode === 'date'
      ? `${formatDateDisplay(selectedDate)} · ${activeSingleSlotLabel}`
      : `${formatMonthLabel(selectedMonth)} · ${monthDayFilter} · ${activeMonthSlotLabel}`;

  const selectedSingleRow = useMemo(
    () => availabilityRows.find((r) => r.classroom.facilityId === selectedFacilityId) ?? null,
    [availabilityRows, selectedFacilityId]
  );

  const selectedMonthRow = useMemo(
    () => monthlyResult.rows.find((r) => r.classroom.facilityId === selectedFacilityId) ?? null,
    [monthlyResult.rows, selectedFacilityId]
  );

  const openEditModal = (room: Classroom) => {
    setEditingRoom(room);
    setEditCapacity(room.capacity);
    setEditStatus(room.status);
    setEditNote(room.equipmentNote);
  };

  const handleSaveSetting = async () => {
    if (!editingRoom) return;
    setSaving(true);
    try {
      const existingDoc = roomSettings.find((r) => r.facilityId === editingRoom.facilityId);
      await saveClassroomSetting({
        uid,
        facilityId: editingRoom.facilityId,
        capacity: editCapacity,
        status: editStatus,
        equipmentNote: editNote,
        existingDoc,
      });
      await onRefresh();
      onToast(`Updated seat capacity & status for ${editingRoom.name}.`, 'success');
      setEditingRoom(null);
    } catch {
      onToast('Failed to save hall settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Mode Switchers */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Lecture Halls &amp; Availability
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Explore all {classrooms.length} BCAS classrooms in interactive 3D and check slot availability for today or any upcoming month.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Check Mode toggle: Single Date vs Month / Next Month */}
          <div className="inline-flex bg-slate-100 border border-slate-200 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setCheckMode('date')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                checkMode === 'date'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Single Date</span>
            </button>
            <button
              type="button"
              onClick={() => setCheckMode('month')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                checkMode === 'month'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>Next Month Finder</span>
            </button>
          </div>

          {/* Display toggle: 3D vs Table */}
          <div className="inline-flex bg-slate-100 border border-slate-200 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setDisplayMode('3d')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                displayMode === '3d'
                  ? 'bg-[#1e3a5f] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Campus</span>
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                displayMode === 'table'
                  ? 'bg-[#1e3a5f] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      {checkMode === 'date' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Available Seats</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
              {singleTotals.availableSeats.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              of {singleTotals.totalSeats.toLocaleString()} physical seats
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Occupied Seats</div>
            <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
              {singleTotals.occupiedSeats.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {singleTotals.totalSeats > 0
                ? Math.round((singleTotals.occupiedSeats / singleTotals.totalSeats) * 100)
                : 0}
              % campus seat usage
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Free Halls</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
              {singleTotals.freeHalls}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {singleTotals.occupiedHalls} booked · {singleTotals.maintenanceHalls} maintenance
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Matching Filters</div>
            <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
              {filteredSingle.length}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              of {classrooms.length} total BCAS facilities
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Free All Month</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
              {monthTotals.freeAllMonth}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Open on all {monthTotals.datesChecked} matching dates
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Partially Open</div>
            <div className="text-2xl font-bold text-amber-700 mt-1 font-mono tabular-nums">
              {monthTotals.partialHalls}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Some dates free in {formatMonthLabel(selectedMonth)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Fully Booked</div>
            <div className="text-2xl font-bold text-rose-700 mt-1 font-mono tabular-nums">
              {monthTotals.fullyBooked}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {monthTotals.maintenance} in maintenance
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Dates Checked</div>
            <div className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
              {monthTotals.datesChecked}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 truncate">
              {monthDayFilter} · {formatMonthLabel(selectedMonth)}
            </div>
          </div>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
        {checkMode === 'date' ? (
          <>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Date</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Time Slot ({dayType})
              </label>
              <select
                value={selectedSlotId}
                onChange={(e) => setSelectedSlotId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 tabular-nums"
              >
                {daySlots.map((sl) => (
                  <option key={sl.id} value={sl.id}>
                    {sl.label} ({sl.durationHrs}h)
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Month</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setSelectedMonth(thisMonthISO)}
                  className={`px-2.5 py-2 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    selectedMonth === thisMonthISO
                      ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  This Month
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMonth(nextMonthISO)}
                  className={`px-2.5 py-2 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    selectedMonth === nextMonthISO
                      ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Next Month
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Day Pattern</label>
              <select
                value={monthDayFilter}
                onChange={(e) => setMonthDayFilter(e.target.value as MonthDayFilter)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900"
              >
                {DAY_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Time Slot
              </label>
              <select
                value={monthSlotId}
                onChange={(e) => setMonthSlotId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 tabular-nums"
              >
                {monthSlots.map((sl) => (
                  <option key={sl.id} value={sl.id}>
                    {sl.label} ({sl.durationHrs}h)
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900"
          >
            <option value="All">All Categories</option>
            {ROOM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="w-28">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Min Seats</label>
          <input
            type="number"
            min={0}
            max={500}
            value={minSeats}
            onChange={(e) => setMinSeats(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900 font-mono tabular-nums"
          />
        </div>

        <div className="flex-1 min-w-[190px]">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Search</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Room ID, hall name, lecturer..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-900"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
            className="accent-[#1e3a5f] w-4 h-4"
          />
          {checkMode === 'date' ? 'Only available' : 'Free all month'}
        </label>
      </div>

      {/* 3D Interactive Campus View */}
      {displayMode === '3d' && (
        <div className="space-y-4">
          <Campus3DView
            items={threeDItems}
            selectedFacilityId={selectedFacilityId}
            onSelectFacility={(id) => setSelectedFacilityId(id)}
            modeLabel={modeLabel}
          />

          {/* Selected Hall Inspector (cleanly below the 3D canvas — never occludes 3D viewport) */}
          {selectedFacilityId && (checkMode === 'date' ? selectedSingleRow : selectedMonthRow) ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              {checkMode === 'date' && selectedSingleRow && (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        {selectedSingleRow.classroom.facilityId}
                      </span>
                      <h3 className="text-base font-bold text-slate-900">
                        {selectedSingleRow.classroom.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          selectedSingleRow.status === 'Available'
                            ? 'bg-emerald-50 text-emerald-700'
                            : selectedSingleRow.status === 'Occupied'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {selectedSingleRow.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {selectedSingleRow.classroom.category} · {selectedSingleRow.totalSeats} total seats ·{' '}
                      {selectedSingleRow.availableSeats} free seats
                      {selectedSingleRow.classroom.equipmentNote
                        ? ` · ${selectedSingleRow.classroom.equipmentNote}`
                        : ''}
                    </p>
                    {selectedSingleRow.occupyingSchedule && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2 inline-block">
                        Occupied by{' '}
                        <strong>{selectedSingleRow.occupyingSchedule.lecturerName}</strong> —{' '}
                        {selectedSingleRow.occupyingSchedule.subjectLabel} (
                        {formatTime12h(selectedSingleRow.occupyingSchedule.startTime)}–
                        {formatTime12h(selectedSingleRow.occupyingSchedule.endTime)},{' '}
                        {selectedSingleRow.occupiedSeats} students)
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(selectedSingleRow.classroom)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Capacity
                        </button>
                        {(selectedSingleRow.status === 'Available' ||
                          selectedSingleRow.status === 'Virtual') && (
                          <button
                            type="button"
                            onClick={() =>
                              onBookHall(
                                selectedSingleRow.classroom.facilityId,
                                selectedDate,
                                selectedSlotId
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b]"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            Book This Hall
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedFacilityId(null)}
                      className="p-2 text-slate-400 hover:text-slate-700"
                      aria-label="Close hall details"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {checkMode === 'month' && selectedMonthRow && (
                <div className="space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {selectedMonthRow.classroom.facilityId}
                        </span>
                        <h3 className="text-base font-bold text-slate-900">
                          {selectedMonthRow.classroom.name}
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            selectedMonthRow.status === 'Available'
                              ? 'bg-emerald-50 text-emerald-700'
                              : selectedMonthRow.status === 'Partial'
                                ? 'bg-amber-50 text-amber-800'
                                : selectedMonthRow.status === 'Occupied'
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {selectedMonthRow.freeDates.length}/{selectedMonthRow.totalDates} days free
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {selectedMonthRow.classroom.category} · {selectedMonthRow.classroom.capacity} seats ·{' '}
                        {formatMonthLabel(selectedMonth)} ({monthDayFilter}, {activeMonthSlotLabel})
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {canEdit && selectedMonthRow.nextFreeDate && (
                        <button
                          type="button"
                          onClick={() =>
                            onBookHall(
                              selectedMonthRow.classroom.facilityId,
                              selectedMonthRow.nextFreeDate!,
                              monthSlotId
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b]"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Book {formatShortDate(selectedMonthRow.nextFreeDate)}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedFacilityId(null)}
                        className="p-2 text-slate-400 hover:text-slate-700"
                        aria-label="Close hall details"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 mb-2">
                        Available Dates ({selectedMonthRow.freeDates.length})
                      </div>
                      {selectedMonthRow.freeDates.length === 0 ? (
                        <div className="text-xs text-slate-500">
                          No free dates in this month for the chosen slot.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedMonthRow.freeDates.map((d) =>
                            canEdit ? (
                              <button
                                key={d}
                                type="button"
                                onClick={() =>
                                  onBookHall(
                                    selectedMonthRow.classroom.facilityId,
                                    d,
                                    monthSlotId
                                  )
                                }
                                className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium hover:bg-emerald-100 transition-colors"
                              >
                                {formatShortDate(d)}
                              </button>
                            ) : (
                              <span
                                key={d}
                                className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium"
                              >
                                {formatShortDate(d)}
                              </span>
                            )
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-red-700 mb-2">
                        Booked Dates ({selectedMonthRow.bookedDates.length})
                      </div>
                      {selectedMonthRow.bookedDates.length === 0 ? (
                        <div className="text-xs text-emerald-700 inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completely free across all matching dates!
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          {selectedMonthRow.bookedDates.map(({ date, schedule }) => (
                            <div
                              key={`${date}_${schedule.id}`}
                              className="text-xs bg-red-50/70 border border-red-100 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
                            >
                              <span className="font-semibold text-red-900 whitespace-nowrap">
                                {formatShortDate(date)}
                              </span>
                              <span className="text-red-800 truncate">
                                {schedule.lecturerName} · {schedule.subjectLabel}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-500 flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-3">
              <span>
                Drag to rotate, scroll to zoom, and click any 3D lecture hall to inspect available seats{checkMode === 'month' ? ' and open dates' : ''}.
              </span>
              <button
                type="button"
                onClick={() => setDisplayMode('table')}
                className="inline-flex items-center gap-1 font-semibold text-[#1e3a5f] hover:underline whitespace-nowrap"
              >
                <span>Open Table</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Table View: Single Date */}
      {displayMode === 'table' && checkMode === 'date' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Lecture Hall / Facility</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Total Seats</th>
                  <th className="py-3 px-4 text-right">Occupied</th>
                  <th className="py-3 px-4 text-right">Available Seats</th>
                  <th className="py-3 px-4 w-36">Seat Usage</th>
                  <th className="py-3 px-4">Slot Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSingle.map((row) => {
                  const { classroom } = row;
                  const occ = row.occupyingSchedule;
                  const barColor = row.isOverCapacity
                    ? 'bg-red-600'
                    : row.status === 'Occupied'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';

                  return (
                    <tr key={classroom.facilityId} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {classroom.facilityId}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{classroom.name}</div>
                        {!classroom.capacityIsSpecified &&
                          !classroom.hasCustomSetting &&
                          !classroom.isVirtual && (
                            <div className="text-[11px] text-slate-400">
                              Default capacity · click Edit to adjust
                            </div>
                          )}
                        {classroom.equipmentNote && (
                          <div className="text-[11px] text-slate-500">{classroom.equipmentNote}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {classroom.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                        {row.totalSeats}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {row.occupiedSeats}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                        {row.status === 'Maintenance' ? (
                          <span className="text-slate-400">0</span>
                        ) : row.isOverCapacity ? (
                          <span className="text-red-700 inline-flex items-center gap-1 justify-end">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {row.totalSeats - row.occupiedSeats}
                          </span>
                        ) : (
                          <span className="text-emerald-700">{row.availableSeats}</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.min(100, row.utilizationPct)}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 w-9 text-right">
                            {row.utilizationPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[180px]">
                        {row.status === 'Available' && (
                          <span className="text-emerald-700 font-medium">Available</span>
                        )}
                        {row.status === 'Virtual' && (
                          <span className="text-sky-700 font-medium">Virtual / Remote</span>
                        )}
                        {row.status === 'Maintenance' && (
                          <span className="text-red-700 font-medium">Maintenance</span>
                        )}
                        {row.status === 'Occupied' && occ && (
                          <div>
                            <div className="font-medium text-amber-800">
                              Occupied · {occ.lecturerName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                              {occ.subjectLabel || occ.batchName} ({formatTime12h(occ.startTime)}–
                              {formatTime12h(occ.endTime)})
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(classroom)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                              title="Edit seat capacity or status"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {(row.status === 'Available' || row.status === 'Virtual') && (
                              <button
                                type="button"
                                onClick={() =>
                                  onBookHall(classroom.facilityId, selectedDate, selectedSlotId)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1e3a5f] border border-slate-200 rounded-md hover:bg-slate-100"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                Book
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Read-only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredSingle.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                      No lecture halls match your current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Table View: Next Month / Monthly Finder */}
      {displayMode === 'table' && checkMode === 'month' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Lecture Hall</th>
                  <th className="py-3 px-4 text-right">Seats</th>
                  <th className="py-3 px-4">Availability ({formatMonthLabel(selectedMonth)})</th>
                  <th className="py-3 px-4">Open Dates</th>
                  <th className="py-3 px-4">Booked Conflicts</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredMonthly.map((row) => (
                  <tr key={row.classroom.facilityId} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap align-top">
                      {row.classroom.facilityId}
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="font-semibold text-slate-900">{row.classroom.name}</div>
                      <div className="text-[11px] text-slate-500">{row.classroom.category}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 align-top">
                      {row.classroom.capacity}
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold ${
                            row.status === 'Available'
                              ? 'text-emerald-700'
                              : row.status === 'Partial'
                                ? 'text-amber-700'
                                : row.status === 'Occupied'
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                          }`}
                        >
                          {row.status === 'Maintenance'
                            ? 'Maintenance'
                            : `${row.freeDates.length} / ${row.totalDates} free`}
                        </span>
                      </div>
                      <div className="w-28 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1.5">
                        <div
                          className={`h-full rounded-full ${
                            row.status === 'Available'
                              ? 'bg-emerald-500'
                              : row.status === 'Partial'
                                ? 'bg-amber-500'
                                : 'bg-red-500'
                          }`}
                          style={{ width: `${row.availabilityPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top max-w-[260px]">
                      {row.freeDates.length === 0 ? (
                        <span className="text-slate-400">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {row.freeDates.slice(0, 6).map((d) => (
                            <span
                              key={d}
                              className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-medium"
                            >
                              {formatShortDate(d)}
                            </span>
                          ))}
                          {row.freeDates.length > 6 && (
                            <span className="text-[10px] text-slate-500 self-center">
                              +{row.freeDates.length - 6} more
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top max-w-[240px]">
                      {row.bookedDates.length === 0 ? (
                        <span className="text-emerald-700 text-[11px]">No conflicts</span>
                      ) : (
                        <div className="space-y-0.5 text-[11px] text-red-700">
                          {row.bookedDates.slice(0, 3).map(({ date, schedule }) => (
                            <div key={`${date}_${schedule.id}`} className="truncate">
                              <strong>{formatShortDate(date)}</strong>: {schedule.lecturerName}
                            </div>
                          ))}
                          {row.bookedDates.length > 3 && (
                            <div className="text-slate-500">
                              +{row.bookedDates.length - 3} more booked
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap align-top">
                      {canEdit && row.nextFreeDate ? (
                        <button
                          type="button"
                          onClick={() =>
                            onBookHall(row.classroom.facilityId, row.nextFreeDate!, monthSlotId)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1e3a5f] border border-slate-200 rounded-md hover:bg-slate-100"
                        >
                          <CalendarPlus className="w-3 h-3" />
                          Book {formatShortDate(row.nextFreeDate)}
                        </button>
                      ) : (
                        <span className="text-slate-400">{canEdit ? 'Full' : 'Read-only'}</span>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredMonthly.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      No lecture halls match your current filters for {formatMonthLabel(selectedMonth)}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Hall Capacity Modal */}
      {editingRoom && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Edit Hall Capacity</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingRoom.facilityId} · {editingRoom.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Total Seat Capacity
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={editCapacity}
                  onChange={(e) => setEditCapacity(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Used for live available seat calculations and automatic conflict-free room matching.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Operational Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as HallStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="Active">Active (Available for scheduling)</option>
                  <option value="Maintenance">Maintenance (Blocked from scheduling)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Equipment / Facilities Note
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="e.g., 30 PCs, projector, AC"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSetting}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save to Firebase'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
