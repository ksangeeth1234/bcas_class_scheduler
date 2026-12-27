import { useEffect, useState } from 'react';
import pandaScoutImg from '../assets/images/panda_slot_scout_1798371179498.jpg';

const DEFAULT_PHASES = [
  'Initializing scheduling engine...',
  'Verifying workspace access...',
  'Mapping lecture halls & seats...',
  'Synchronizing timetables...',
];

interface FullscreenLoaderProps {
  title?: string;
  messages?: string[];
  dark?: boolean;
}

export function SmartFullscreenLoader({
  title = 'BCAS Campus Scheduler',
  messages = DEFAULT_PHASES,
  dark = false,
}: FullscreenLoaderProps) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (messages.length <= 1) return;
    const timer = window.setInterval(() => {
      setStepIndex((prev) => (prev + 1) % messages.length);
    }, 1400);
    return () => window.clearInterval(timer);
  }, [messages]);

  return (
    <div
      className={`min-h-screen flex flex-col items-center justify-center p-6 select-none ${
        dark
          ? 'bg-[#0d1b2e] text-white'
          : 'bg-gradient-to-b from-slate-50 via-white to-slate-100 text-slate-900'
      }`}
      role="status"
      aria-live="polite"
    >
      {/* Precision dual-orbit emblem */}
      <div className="relative w-24 h-24 flex items-center justify-center mb-6">
        <svg
          className="absolute inset-0 w-full h-full bcas-orbit-cw"
          viewBox="0 0 100 100"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="50"
            cy="50"
            r="44"
            stroke={dark ? 'rgba(56,189,248,0.22)' : 'rgba(30,58,95,0.14)'}
            strokeWidth="2"
          />
          <path
            d="M50 6 A44 44 0 0 1 94 50"
            stroke={dark ? '#38bdf8' : '#0284c7'}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
        <svg
          className="absolute inset-2.5 w-[76px] h-[76px] bcas-orbit-ccw"
          viewBox="0 0 100 100"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="50"
            cy="50"
            r="40"
            stroke={dark ? 'rgba(148,163,184,0.2)' : 'rgba(30,58,95,0.12)'}
            strokeWidth="1.5"
            strokeDasharray="6 8"
          />
          <path
            d="M50 90 A40 40 0 0 1 10 50"
            stroke={dark ? '#34d399' : '#1e3a5f'}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
        <div
          className={`relative w-9 h-9 rounded-xl flex items-center justify-center bcas-core shadow-sm ${
            dark ? 'bg-sky-500/20 border border-sky-400/40' : 'bg-[#1e3a5f] text-white'
          }`}
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M12 2L20 7V17L12 22L4 17V7L12 2Z" strokeLinejoin="round" />
            <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
          </svg>
        </div>
      </div>

      <h1
        className={`text-lg font-bold tracking-tight ${dark ? 'text-white' : 'text-[#1e3a5f]'}`}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {title}
      </h1>

      <p
        className={`text-xs font-medium mt-2 h-4 transition-opacity ${
          dark ? 'text-sky-200/80' : 'text-slate-500'
        }`}
      >
        {messages[stepIndex]}
      </p>

      {/* Indeterminate precision progress beam */}
      <div
        className={`w-52 h-1 rounded-full overflow-hidden mt-5 ${
          dark ? 'bg-white/10' : 'bg-slate-200'
        }`}
      >
        <div
          className={`h-full w-2/5 rounded-full bcas-beam-bar ${
            dark
              ? 'bg-gradient-to-r from-transparent via-sky-400 to-emerald-400'
              : 'bg-gradient-to-r from-transparent via-sky-600 to-[#1e3a5f]'
          }`}
        />
      </div>
    </div>
  );
}

export function TopSyncBeam({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div
      className="absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden bg-slate-100 pointer-events-none"
      aria-hidden="true"
    >
      <div className="h-full w-2/5 bg-gradient-to-r from-transparent via-sky-600 to-[#1e3a5f] bcas-beam-bar" />
    </div>
  );
}

export function InlineSmartSpinner({
  size = 'sm',
  label,
}: {
  size?: 'xs' | 'sm' | 'md';
  label?: string;
}) {
  const dim = size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`relative ${dim} inline-flex items-center justify-center shrink-0`}>
        <span className="absolute inset-0 rounded-full border-2 border-current opacity-20" />
        <span className="absolute inset-0 rounded-full border-2 border-t-current border-r-transparent border-b-transparent border-l-transparent animate-spin" />
      </span>
      {label && <span>{label}</span>}
    </span>
  );
}

export function WorkspaceSkeleton({ label = 'Syncing campus schedules & live seat maps...' }: { label?: string }) {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      {/* Subtle intelligent sync header */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="relative w-7 h-7 flex items-center justify-center shrink-0">
            <span className="absolute inset-0 rounded-full border-2 border-slate-200" />
            <span className="absolute inset-0 rounded-full border-2 border-t-sky-600 border-r-[#1e3a5f] border-b-transparent border-l-transparent animate-spin" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#1e3a5f] bcas-core" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-900">{label}</div>
            <div className="text-[11px] text-slate-500">
              Checking conflict matrices and room capacities across departments
            </div>
          </div>
        </div>
        <div className="hidden sm:block w-28 h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-sky-500 to-[#1e3a5f] bcas-beam-bar" />
        </div>
      </div>

      {/* KPI skeleton row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="h-3 w-24 rounded bcas-skeleton" />
            <div className="h-8 w-20 rounded-md bcas-skeleton" />
            <div className="h-3 w-36 rounded bcas-skeleton" />
          </div>
        ))}
      </div>

      {/* Main split skeleton */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-4 w-40 rounded bcas-skeleton" />
            <div className="h-3 w-20 rounded bcas-skeleton" />
          </div>
          <div className="space-y-3 pt-2">
            {[0, 1, 2, 3, 4].map((r) => (
              <div key={r} className="grid grid-cols-12 gap-3 items-center">
                <div className="col-span-3 h-3.5 rounded bcas-skeleton" />
                <div className="col-span-4 h-3.5 rounded bcas-skeleton" />
                <div className="col-span-3 h-3.5 rounded bcas-skeleton" />
                <div className="col-span-2 h-3.5 rounded bcas-skeleton" />
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="h-4 w-44 rounded bcas-skeleton" />
          <div className="space-y-4 pt-2">
            {[0, 1, 2, 3, 4].map((r) => (
              <div key={r} className="space-y-2">
                <div className="flex justify-between gap-4">
                  <div className="h-3 w-32 rounded bcas-skeleton" />
                  <div className="h-3 w-16 rounded bcas-skeleton" />
                </div>
                <div className="h-2 w-full rounded-full bcas-skeleton" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ReportGenerationLoaderProps {
  open: boolean;
  reportTitle: string;
  format: 'pdf' | 'xlsx';
  agentName?: string;
}

const REPORT_PHASES_BY_FORMAT: Record<'pdf' | 'xlsx', (agent: string) => string[]> = {
  pdf: (agent) => [
    `${agent} is collecting scheduled class records...`,
    'Running compliance, hall-change & seat-capacity audit...',
    'Summarizing department & lecturer hours...',
    'Typesetting landscape PDF report & finalizing export...',
  ],
  xlsx: (agent) => [
    `${agent} is collecting scheduled class records...`,
    'Validating audit flags & reschedule logs...',
    'Structuring multi-sheet Excel workbook...',
    'Sanitizing cells & preparing .xlsx download...',
  ],
};

export function ReportGenerationLoader({
  open,
  reportTitle,
  format,
  agentName = 'ChronoBCAS',
}: ReportGenerationLoaderProps) {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const phases = REPORT_PHASES_BY_FORMAT[format](agentName);

  useEffect(() => {
    if (!open) {
      setPhaseIdx(0);
      return;
    }
    setPhaseIdx(0);
    const timer = window.setInterval(() => {
      setPhaseIdx((prev) => Math.min(prev + 1, phases.length - 1));
    }, 480);
    return () => window.clearInterval(timer);
  }, [open, format, agentName, phases.length]);

  if (!open) return null;

  const progressPct = Math.round(((phaseIdx + 1) / phases.length) * 92);

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#0b1726]/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="status"
      aria-live="polite"
      aria-label={`${agentName} generating ${format.toUpperCase()} report`}
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 sm:p-7 text-center">
        {/* Dual-orbit emblem */}
        <div className="relative w-20 h-20 mx-auto flex items-center justify-center mb-5">
          <svg
            className="absolute inset-0 w-full h-full bcas-orbit-cw"
            viewBox="0 0 100 100"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="50" cy="50" r="44" stroke="rgba(17,34,56,0.12)" strokeWidth="2.5" />
            <path
              d="M50 6 A44 44 0 0 1 94 50"
              stroke={format === 'pdf' ? '#1e3a5f' : '#059669'}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
          <svg
            className="absolute inset-2.5 w-[60px] h-[60px] bcas-orbit-ccw"
            viewBox="0 0 100 100"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="38"
              stroke="rgba(14,165,233,0.22)"
              strokeWidth="1.5"
              strokeDasharray="6 7"
            />
            <path d="M50 88 A38 38 0 0 1 12 50" stroke="#0284c7" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <div className="relative w-9 h-9 rounded-xl bg-[#112238] text-white flex items-center justify-center bcas-core shadow-sm">
            <span className="text-[10px] font-bold tracking-wider uppercase">
              {format === 'pdf' ? 'PDF' : 'XLS'}
            </span>
          </div>
        </div>

        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-700 mb-1">
          {agentName} Report Engine
        </div>
        <h3
          className="text-base font-bold text-slate-900 tracking-tight"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {reportTitle}
        </h3>
        <p className="text-xs text-slate-600 mt-2 min-h-[18px]">{phases[phaseIdx]}</p>

        {/* Smooth stepped progress track */}
        <div className="mt-5">
          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                format === 'pdf'
                  ? 'bg-gradient-to-r from-[#1e3a5f] to-sky-500'
                  : 'bg-gradient-to-r from-emerald-700 to-emerald-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
            <span>
              Step {phaseIdx + 1} of {phases.length}
            </span>
            <span className="font-semibold text-slate-700">{format.toUpperCase()} export</span>
          </div>
        </div>

        {/* Step dots */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-4 gap-2 text-left">
          {['Fetch', 'Audit', 'Analyze', 'Export'].map((stepLabel, idx) => {
            const done = idx < phaseIdx;
            const active = idx === phaseIdx;
            return (
              <div key={stepLabel} className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    done
                      ? 'bg-emerald-500'
                      : active
                      ? 'bg-sky-600 animate-pulse'
                      : 'bg-slate-200'
                  }`}
                />
                <span
                  className={`text-[11px] truncate ${
                    done || active ? 'text-slate-800 font-medium' : 'text-slate-400'
                  }`}
                >
                  {stepLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface TimetableImportLoaderProps {
  open: boolean;
  mode: 'analyze' | 'commit';
  fileName?: string;
  phaseText?: string;
  percent?: number;
}

const ANALYZE_PHASES = [
  'Reading timetable matrix layout & headers...',
  'Scanning merged hall rows & explicit time windows...',
  'Filtering exams, rescheduled & crossed-out entries...',
  'Reconciling lecturers, departments & modules with database...',
];

export function TimetableImportLoader({
  open,
  mode,
  fileName = 'timetable',
  phaseText,
  percent,
}: TimetableImportLoaderProps) {
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    if (!open || mode !== 'analyze') {
      setPhaseIdx(0);
      return;
    }
    setPhaseIdx(0);
    const timer = window.setInterval(() => {
      setPhaseIdx((prev) => Math.min(prev + 1, ANALYZE_PHASES.length - 1));
    }, 1100);
    return () => window.clearInterval(timer);
  }, [open, mode]);

  if (!open) return null;

  const isCommit = mode === 'commit';
  const displayPhase = isCommit
    ? phaseText || 'Feeding validated schedules into Firebase...'
    : ANALYZE_PHASES[phaseIdx];
  const barPct = isCommit
    ? Math.max(4, Math.min(100, percent ?? 15))
    : Math.round(((phaseIdx + 1) / ANALYZE_PHASES.length) * 90);

  return (
    <div
      className="fixed inset-0 z-[75] bg-[#0b1726]/70 flex items-center justify-center p-4"
      role="status"
      aria-live="polite"
      aria-label={isCommit ? 'Importing schedules to Firebase' : 'Analyzing timetable file'}
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 sm:p-7 text-center">
        <div className="relative w-20 h-20 mx-auto flex items-center justify-center mb-5">
          <svg
            className="absolute inset-0 w-full h-full bcas-orbit-cw"
            viewBox="0 0 100 100"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="50" cy="50" r="44" stroke="rgba(17,34,56,0.12)" strokeWidth="2.5" />
            <path
              d="M50 6 A44 44 0 0 1 94 50"
              stroke={isCommit ? '#059669' : '#1e3a5f'}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
          <svg
            className="absolute inset-2.5 w-[60px] h-[60px] bcas-orbit-ccw"
            viewBox="0 0 100 100"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="38"
              stroke="rgba(14,165,233,0.22)"
              strokeWidth="1.5"
              strokeDasharray="6 7"
            />
            <path
              d="M50 88 A38 38 0 0 1 12 50"
              stroke={isCommit ? '#0ea5e9' : '#0284c7'}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
          <div className="relative w-9 h-9 rounded-xl bg-[#112238] text-white flex items-center justify-center bcas-core shadow-sm">
            <span className="text-[10px] font-bold tracking-wider uppercase">
              {isCommit ? 'DB' : 'AI'}
            </span>
          </div>
        </div>

        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-700 mb-1">
          {isCommit ? 'ChronoBCAS Data Feed' : 'ChronoBCAS Matrix Scanner'}
        </div>
        <h3
          className="text-base font-bold text-slate-900 tracking-tight truncate"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {isCommit ? 'Saving Imported Timetable' : fileName}
        </h3>
        <p className="text-xs text-slate-600 mt-2 min-h-[18px]">{displayPhase}</p>

        <div className="mt-5">
          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isCommit
                  ? 'bg-gradient-to-r from-emerald-700 to-sky-500'
                  : 'bg-gradient-to-r from-[#1e3a5f] to-sky-500'
              }`}
              style={{ width: `${barPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
            <span>{isCommit ? 'Writing to Firestore' : `Phase ${phaseIdx + 1} of ${ANALYZE_PHASES.length}`}</span>
            <span className="font-mono font-semibold text-slate-700 tabular-nums">{barPct}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PandaSlotLoaderProps {
  open: boolean;
  lecturerName: string;
  dateLabel: string;
}

export function PandaSlotLoader({ open, lecturerName, dateLabel }: PandaSlotLoaderProps) {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const phases = [
    `Panda is checking ${lecturerName}'s timetable...`,
    'Inspecting occupied halls & overlapping sessions...',
    `Spotting the freshest free slots on ${dateLabel}...`,
    'Almost ready! Organizing your open time windows...',
  ];

  useEffect(() => {
    if (!open) {
      setPhaseIdx(0);
      return;
    }
    setPhaseIdx(0);
    const timer = window.setInterval(() => {
      setPhaseIdx((prev) => Math.min(prev + 1, phases.length - 1));
    }, 360);
    return () => window.clearInterval(timer);
  }, [open, lecturerName, dateLabel, phases.length]);

  if (!open) return null;

  const pct = Math.min(96, Math.round(((phaseIdx + 1) / phases.length) * 96));

  return (
    <div
      className="fixed inset-0 z-[72] bg-[#0b1726]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="status"
      aria-live="polite"
      aria-label={`Panda searching available slots for ${lecturerName}`}
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 text-center overflow-hidden">
        {/* Cute Panda Scout Illustration with subtle bobbing & radar scan line */}
        <div className="relative w-44 h-44 mx-auto rounded-2xl bg-white border border-emerald-100 flex items-center justify-center overflow-hidden mb-4">
          <div
            className="absolute inset-x-3 top-2 h-0.5 bg-gradient-to-r from-transparent via-emerald-500 to-transparent bcas-panda-scan z-10 pointer-events-none"
            aria-hidden="true"
          />
          <img
            src={pandaScoutImg}
            alt="Panda Scout searching timetable"
            className="w-36 h-36 object-contain bcas-panda-bob select-none"
          />
          <div
            className="absolute bottom-3 left-1/2 -translate-x-1/2 w-20 h-2.5 rounded-full bg-slate-900 bcas-panda-shadow"
            aria-hidden="true"
          />
        </div>

        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700 mb-1">
          Panda Slot Scout
        </div>
        <h3
          className="text-base font-bold text-slate-900 tracking-tight"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Searching Free Slots
        </h3>
        <p className="text-xs text-slate-600 mt-1.5 min-h-[32px] leading-relaxed">
          {phases[phaseIdx]}
        </p>

        <div className="mt-4">
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-teal-500 to-[#1e3a5f] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
            <span className="truncate max-w-[200px]">{dateLabel}</span>
            <span className="font-mono font-bold text-emerald-700 tabular-nums">{pct}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}


