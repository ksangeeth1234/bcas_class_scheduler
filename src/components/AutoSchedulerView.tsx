import { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Wand2,
  CheckCircle2,
  AlertTriangle,
  Save,
  RotateCcw,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  ROOM_CATEGORIES,
  getDepartmentTone,
  getGroupedLecturers,
} from '../data/bcasDirectory';
import {
  AutoSchedulePlacement,
  AutoScheduleRequest,
  AutoScheduleUnplaced,
  Classroom,
  ClassType,
  Lecturer,
  ScheduleDoc,
} from '../types';
import {
  formatDateDisplay,
  formatTime12h,
  getWeekStartMonday,
  runAutoScheduler,
  todayISO,
} from '../lib/schedulerEngine';
import { saveAutoSchedulePlacements } from '../lib/firestoreService';
import { ComboboxOption, SearchableCombobox } from './SearchableCombobox';

interface AutoSchedulerViewProps {
  uid: string;
  schedules: ScheduleDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
  onSaved: (message: string) => Promise<void>;
}

function makeReqId(): string {
  return `req_${Math.random().toString(36).slice(2, 9)}`;
}

export function AutoSchedulerView({
  uid,
  schedules,
  lecturers,
  classrooms,
  onSaved,
}: AutoSchedulerViewProps) {
  const [startDate, setStartDate] = useState(getWeekStartMonday(todayISO()));
  const [requests, setRequests] = useState<AutoScheduleRequest[]>([
    {
      id: makeReqId(),
      subjectLabel: 'Software Engineering Fundamentals',
      batchName: 'CSD-26A',
      lecturerId: 'LEC0006',
      coLecturerId: '',
      classType: 'Physical',
      enrolledStudents: 35,
      durationSlots: 1,
      preferredCategory: 'Technology & Computing Labs',
      preferredPeriod: 'Morning',
      preferredDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      repeatWeeks: 1,
      notes: '',
    },
  ]);

  const [placements, setPlacements] = useState<AutoSchedulePlacement[] | null>(null);
  const [unplaced, setUnplaced] = useState<AutoScheduleUnplaced[]>([]);
  const [saving, setSaving] = useState(false);

  const groupedLecturers = useMemo(() => getGroupedLecturers(lecturers), [lecturers]);

  const lecturerOptions: ComboboxOption[] = useMemo(() => {
    const out: ComboboxOption[] = [];
    for (const g of groupedLecturers) {
      const tone = getDepartmentTone(g.department);
      for (const l of g.lecturers) {
        out.push({
          value: l.id,
          label: l.name,
          sublabel: `${l.designation} · ${l.facultyType}`,
          meta: l.id,
          accentHex: tone.hex,
          group: g.department,
        });
      }
    }
    return out;
  }, [groupedLecturers]);

  const addRequest = () => {
    setRequests((prev) => [
      ...prev,
      {
        id: makeReqId(),
        subjectLabel: '',
        batchName: '',
        lecturerId: 'LEC0002',
        coLecturerId: '',
        classType: 'Physical',
        enrolledStudents: 25,
        durationSlots: 1,
        preferredCategory: 'Any',
        preferredPeriod: 'Any',
        preferredDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        repeatWeeks: 1,
        notes: '',
      },
    ]);
  };

  const loadSampleBatch = () => {
    setRequests([
      {
        id: makeReqId(),
        subjectLabel: 'Web Application Development',
        batchName: 'HND-CS-26A',
        lecturerId: 'LEC0002',
        coLecturerId: '',
        classType: 'Physical',
        enrolledStudents: 38,
        durationSlots: 1,
        preferredCategory: 'Technology & Computing Labs',
        preferredPeriod: 'Morning',
        preferredDays: ['Monday', 'Tuesday', 'Wednesday'],
        repeatWeeks: 2,
        notes: '',
      },
      {
        id: makeReqId(),
        subjectLabel: 'Database Systems & Cloud Architecture',
        batchName: 'HND-CS-26B',
        lecturerId: 'LEC0006',
        coLecturerId: '',
        classType: 'Physical',
        enrolledStudents: 48,
        durationSlots: 1,
        preferredCategory: 'Technology & Computing Labs',
        preferredPeriod: 'Morning',
        preferredDays: ['Monday', 'Tuesday', 'Wednesday'],
        repeatWeeks: 2,
        notes: '',
      },
      {
        id: makeReqId(),
        subjectLabel: 'Clinical Microbiology Lab',
        batchName: 'BMS-26A',
        lecturerId: 'LEC0027',
        coLecturerId: '',
        classType: 'Physical',
        enrolledStudents: 18,
        durationSlots: 1,
        preferredCategory: 'Specialized Practical Labs & Kitchen',
        preferredPeriod: 'Afternoon',
        preferredDays: ['Tuesday', 'Thursday'],
        repeatWeeks: 2,
        notes: '',
      },
      {
        id: makeReqId(),
        subjectLabel: 'Principles of Management',
        batchName: 'BUS-26A',
        lecturerId: 'LEC0104',
        coLecturerId: '',
        classType: 'Physical',
        enrolledStudents: 55,
        durationSlots: 1,
        preferredCategory: 'East Wing Lecture Halls',
        preferredPeriod: 'Morning',
        preferredDays: ['Monday', 'Wednesday', 'Friday'],
        repeatWeeks: 2,
        notes: '',
      },
      {
        id: makeReqId(),
        subjectLabel: 'Structural Mechanics & Materials',
        batchName: 'CVE-26A',
        lecturerId: 'LEC0031',
        coLecturerId: '',
        classType: 'Physical',
        enrolledStudents: 18,
        durationSlots: 1,
        preferredCategory: 'Civil / Engineering Labs',
        preferredPeriod: 'Afternoon',
        preferredDays: ['Monday', 'Wednesday', 'Friday'],
        repeatWeeks: 2,
        notes: '',
      },
    ]);
    setPlacements(null);
    setUnplaced([]);
  };

  const updateRequest = (id: string, patch: Partial<AutoScheduleRequest>) => {
    setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const toggleDay = (req: AutoScheduleRequest, day: string) => {
    const next = req.preferredDays.includes(day)
      ? req.preferredDays.filter((d) => d !== day)
      : [...req.preferredDays, day];
    updateRequest(req.id, { preferredDays: next });
  };

  const removeRequest = (id: string) => {
    setRequests((prev) => prev.filter((r) => r.id !== id));
  };

  const handleRun = () => {
    const valid = requests.filter((r) => r.lecturerId);
    const result = runAutoScheduler({
      requests: valid,
      startDate,
      existingSchedules: schedules,
      classrooms,
      lecturers,
    });
    setPlacements(result.placements);
    setUnplaced(result.unplaced);
  };

  const handleSaveAll = async () => {
    if (!placements || placements.length === 0) return;
    setSaving(true);
    try {
      const count = await saveAutoSchedulePlacements(uid, placements);
      await onSaved(`Automatically saved ${count} conflict-free class sessions to Firebase.`);
      setPlacements(null);
      setUnplaced([]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Automatic Conflict-Free Scheduler
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Add classes with expected student counts and preferred labs. The scheduler assigns the earliest conflict-free time slots and best-fit lecture halls automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadSampleBatch}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            Load Sample Batch (5)
          </button>
          <button
            type="button"
            onClick={addRequest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1e3a5f] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Class
          </button>
        </div>
      </div>

      {/* Global Start Date & Run Control */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <span>Schedule Week Starting</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 tabular-nums"
            />
          </label>
          <span className="text-xs text-slate-500 tabular-nums">
            {requests.length} class request{requests.length !== 1 ? 's' : ''} queued · checking against{' '}
            {schedules.filter((s) => s.status !== 'Cancelled' && s.status !== 'Rescheduled').length} existing bookings
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {placements && (
            <button
              type="button"
              onClick={() => {
                setPlacements(null);
                setUnplaced([]);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Preview
            </button>
          )}
          <button
            type="button"
            onClick={handleRun}
            disabled={requests.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] disabled:opacity-50 whitespace-nowrap"
          >
            <Wand2 className="w-4 h-4" />
            Auto-Schedule Without Conflicts
          </button>
        </div>
      </div>

      {/* Request Cards */}
      <div className="space-y-4">
        {requests.map((req, idx) => (
          <div key={req.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-900">
                Class Request {idx + 1}
              </span>
              {requests.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeRequest(req.id)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Subject / Module</label>
                <input
                  type="text"
                  value={req.subjectLabel}
                  onChange={(e) => updateRequest(req.id, { subjectLabel: e.target.value })}
                  placeholder="e.g., Data Structures"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Batch Name</label>
                <input
                  type="text"
                  value={req.batchName}
                  onChange={(e) => updateRequest(req.id, { batchName: e.target.value })}
                  placeholder="e.g., CSD-26A"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Lecturer</label>
                <SearchableCombobox
                  options={lecturerOptions}
                  value={req.lecturerId}
                  onChange={(val) => updateRequest(req.id, { lecturerId: val })}
                  placeholder="Search lecturer..."
                  emptyText="No lecturer matches your search."
                  allowClear={false}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Class Type</label>
                <select
                  value={req.classType}
                  onChange={(e) => updateRequest(req.id, { classType: e.target.value as ClassType })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Physical">Physical</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Online">Online</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Expected Students</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={req.enrolledStudents}
                  onChange={(e) =>
                    updateRequest(req.id, { enrolledStudents: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Duration (Day-adaptive slots)
                </label>
                <select
                  value={req.durationSlots}
                  onChange={(e) => updateRequest(req.id, { durationSlots: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value={1}>1 slot (1h wd · 2h/1h sat · 1.5h sun)</option>
                  <option value={2}>2 consecutive slots</option>
                  <option value={3}>3 consecutive slots</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Preferred Hall Category</label>
                <select
                  value={req.preferredCategory}
                  onChange={(e) => updateRequest(req.id, { preferredCategory: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Any">Best Fit (Any Hall)</option>
                  {ROOM_CATEGORIES.filter((c) => c !== 'Virtual / Remote Work').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Period</label>
                  <select
                    value={req.preferredPeriod}
                    onChange={(e) =>
                      updateRequest(req.id, {
                        preferredPeriod: e.target.value as AutoScheduleRequest['preferredPeriod'],
                      })
                    }
                    className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Any">Any</option>
                    <option value="Morning">Morning</option>
                    <option value="Afternoon">Afternoon</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Repeat Wks</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={req.repeatWeeks}
                    onChange={(e) =>
                      updateRequest(req.id, {
                        repeatWeeks: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-500 mr-1">Preferred days:</span>
              {DAYS_OF_WEEK.map((day) => {
                const active = req.preferredDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(req, day)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                      active
                        ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {day.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Preview Results */}
      {placements !== null && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-700" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Generated Conflict-Free Plan ({placements.length} session{placements.length !== 1 ? 's' : ''})
                </h2>
                <p className="text-xs text-slate-500">
                  Zero overlapping lecturers or halls · best-fit seat capacity applied
                </p>
              </div>
            </div>
            {placements.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSaveAll()}
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving to Firebase...' : `Save All ${placements.length} Sessions`}
              </button>
            )}
          </div>

          {unplaced.length > 0 && (
            <div className="p-4 bg-amber-50 border-b border-amber-200 space-y-1.5">
              {unplaced.map((u, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    <strong>{u.subjectLabel || u.batchName || 'Untitled'}</strong> ({u.lecturerName}): {u.reason}
                  </span>
                </div>
              ))}
            </div>
          )}

          {placements.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Date & Time</th>
                    <th className="py-2.5 px-4">Module / Batch</th>
                    <th className="py-2.5 px-4">Lecturer</th>
                    <th className="py-2.5 px-4">Assigned Hall</th>
                    <th className="py-2.5 px-4 text-right">Students</th>
                    <th className="py-2.5 px-4 text-right">Capacity</th>
                    <th className="py-2.5 px-4 text-right">Available Seats</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {placements.map((p, idx) => {
                    const tone = getDepartmentTone(p.department);
                    return (
                    <tr key={`${p.requestId}_${p.scheduleDate}_${idx}`} className="hover:bg-slate-50">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 tabular-nums">
                          {formatDateDisplay(p.scheduleDate)}
                        </div>
                        <div className="font-mono text-slate-500 tabular-nums">
                          {formatTime12h(p.startTime)}–{formatTime12h(p.endTime)} ({p.totalHours}h)
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{p.subjectLabel || 'Untitled module'}</div>
                        <div className="text-[11px] text-slate-500">{p.batchName || p.classType}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-slate-800">{p.lecturerName}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: tone.hex }}
                            aria-hidden="true"
                          />
                          <span>{p.department}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-[#1e3a5f]">
                        {p.classroomName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {p.enrolledStudents}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {p.hallCapacity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {p.availableSeats}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              No sessions could be placed automatically. Try allowing more days, switching the time period to Any, or adjusting student counts.
            </div>
          )}
        </section>
      )}
    </div>
  );
}
