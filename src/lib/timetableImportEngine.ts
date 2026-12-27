import * as XLSX from 'xlsx';
import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  BCAS_CLASSROOMS_BASE,
  DAYS_OF_WEEK,
  DEFAULT_SUBJECT_SUGGESTIONS,
  getSlotsForDayName,
} from '../data/bcasDirectory';
import {
  Classroom,
  ClassType,
  Lecturer,
  OperationType,
  ScheduleDoc,
  SubjectDoc,
} from '../types';
import { db, handleFirestoreError } from './firebase';
import {
  getDayName,
  getSlotWindow,
  isActiveSchedule,
  makeCustomSlotId,
  offsetWeeks,
  parseLocalDate,
  timeToMinutes,
  timesOverlap,
  weekOfMonth,
} from './schedulerEngine';

export type ImportExcludeReason = 'none' | 'exam' | 'rescheduled' | 'strikethrough' | 'other';

export interface RawExtractedEntry {
  hallRaw: string;
  rawText: string;
  program: string;
  batch: string;
  module: string;
  lecturerRaw: string;
  gridStartTime: string;
  gridEndTime: string;
  explicitStartTime: string;
  explicitEndTime: string;
  classType: string;
  notes: string;
  excluded: boolean;
  excludeReason: ImportExcludeReason;
  excludeDetail: string;
}

export interface RawExtractResponse {
  dayName: string;
  slotHeaders: Array<{ label: string; startTime: string; endTime: string }>;
  entries: RawExtractedEntry[];
}

export type MatchConfidence = 'exact' | 'fuzzy' | 'none';

export interface ReconciledImportRow {
  rowId: string;
  included: boolean;
  hallRaw: string;
  rawText: string;
  program: string;
  batchName: string;
  isNewBatch: boolean;
  moduleLabel: string;
  matchedSubjectId: string;
  isNewModule: boolean;
  lecturerRaw: string;
  lecturerId: string;
  lecturerMatch: MatchConfidence;
  lecturerCandidates: string[];
  department: string;
  classroomId: string;
  classroomMatch: MatchConfidence;
  classType: ClassType;
  startTime: string;
  endTime: string;
  timeSlotIds: string[];
  totalHours: number;
  enrolledStudents: number;
  notes: string;
  excludedByRule: boolean;
  excludeReason: ImportExcludeReason;
  excludeDetail: string;
  hasConflictOnAnchor: boolean;
  conflictNote: string;
}

export interface ImportRecurrenceOptions {
  anchorDate: string;
  repeatWeekly: boolean;
  direction: 'future' | 'prev' | 'both';
  futureWeeks: number;
  previousWeeks: number;
}

export interface ImportCommitProgress {
  phase: string;
  percent: number;
  completed: number;
  total: number;
}

export interface ImportCommitResult {
  createdSchedules: number;
  createdModules: number;
  skippedConflicts: number;
  totalRowsProcessed: number;
}

const HONORIFIC_RE = /^(mr|ms|mrs|miss|dr|prof|chef)\.?\s*/i;
const TIME_RANGE_RE = /\(?\s*(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)?\s*[-–—to]+\s*(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)?\s*\)?/i;

function normalizeText(str: string): string {
  return (str ?? '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHonorific(str: string): string {
  return (str ?? '').trim().replace(HONORIFIC_RE, '').trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function similarityScore(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  return maxLen === 0 ? 1 : 1 - levenshtein(a, b) / maxLen;
}

function to24Hour(hourRaw: number, minRaw: number, meridiem?: string, hintStartHour?: number): string {
  let h = hourRaw;
  const m = Math.max(0, Math.min(59, minRaw || 0));
  const mer = (meridiem ?? '').toLowerCase();
  if (mer === 'pm' && h < 12) h += 12;
  else if (mer === 'am' && h === 12) h = 0;
  else if (!mer) {
    // Infer PM for campus afternoon slots (e.g. 1.00-4.00 or 4.00-7.00)
    if (h >= 1 && h <= 7) {
      if (hintStartHour !== undefined && hintStartHour >= 12) h += 12;
      else if (h <= 6) h += 12;
    }
  }
  h = Math.max(0, Math.min(23, h));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTimeRangeFromText(text: string, hintStartHHMM?: string): { startTime: string; endTime: string } | null {
  const cleaned = text.replace(/\./g, ':');
  const m = TIME_RANGE_RE.exec(cleaned);
  if (!m) return null;
  const sh = Number(m[1]);
  const sm = Number(m[2] ?? 0);
  const sMer = m[3]?.toLowerCase();
  const eh = Number(m[4]);
  const em = Number(m[5] ?? 0);
  const eMer = m[6]?.toLowerCase();
  if (Number.isNaN(sh) || Number.isNaN(eh) || sh > 24 || eh > 24) return null;

  const hintHour = hintStartHHMM ? Number(hintStartHHMM.slice(0, 2)) : undefined;
  const inferredStartMer = sMer || (eMer === 'pm' && sh <= 11 && sh >= 1 && sh < eh ? 'pm' : undefined);
  const startTime = to24Hour(sh, sm, inferredStartMer, hintHour);
  let endTime = to24Hour(eh, em, eMer, Number(startTime.slice(0, 2)));
  // If e.g. 11:00 - 12:00 without meridiem or 11am-2pm
  if (timeToMinutes(endTime) <= timeToMinutes(startTime) && eh <= 12) {
    endTime = to24Hour(eh + 12, em, undefined);
  }
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) return null;
  return { startTime, endTime };
}

function isValidHHMM(s: string): boolean {
  return /^\d{2}:\d{2}$/.test(s);
}

export function nextDateForDayName(dayName: string, fromDateISO?: string): string {
  const targetIdx = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(
    dayName
  );
  const base = fromDateISO ? parseLocalDate(fromDateISO) : new Date();
  if (targetIdx < 0) {
    const y = base.getFullYear();
    const m = String(base.getMonth() + 1).padStart(2, '0');
    const d = String(base.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const diff = (targetIdx - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diff);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseCellTextHeuristic(rawText: string, hintStartHHMM?: string): {
  program: string;
  batch: string;
  module: string;
  lecturerRaw: string;
  explicitStartTime: string;
  explicitEndTime: string;
  isOnline: boolean;
  notes: string;
  excluded: boolean;
  excludeReason: ImportExcludeReason;
  excludeDetail: string;
} {
  const cleaned = rawText.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  const lower = cleaned.toLowerCase();

  let excluded = false;
  let excludeReason: ImportExcludeReason = 'none';
  let excludeDetail = '';

  if (/\bexam(ination)?s?\b/i.test(lower)) {
    excluded = true;
    excludeReason = 'exam';
    excludeDetail = 'Detected exam entry';
  } else if (/re[\s-]*schedul/i.test(lower)) {
    excluded = true;
    excludeReason = 'rescheduled';
    excludeDetail = 'Marked as rescheduled';
  }

  // Extract notes such as "Starts on Dec 14th", "Only on 28th Dec", "14th Monday only"
  const noteMatches: string[] = [];
  let working = cleaned;
  const notePatterns = [
    /[-–—]?\s*(starts?\s+on\s+[a-z0-9\s]+?)(?=\(|$)/i,
    /[-–—]?\s*(only\s+on\s+[a-z0-9\s]+?)(?=\(|$)/i,
    /[-–—]?\s*(\d{1,2}(?:st|nd|rd|th)\s+[a-z]+\s+only)/i,
  ];
  for (const pat of notePatterns) {
    const nm = pat.exec(working);
    if (nm) {
      noteMatches.push(nm[1].trim());
      working = working.replace(nm[0], ' ').trim();
    }
  }

  // Extract parenthetical time window like (9am-12pm) or (4.00-7.00-Drawing Technique) or (DL)
  let explicitStartTime = '';
  let explicitEndTime = '';
  let isOnline = false;
  const parenMatch = /\(([^)]+)\)/.exec(working);
  if (parenMatch) {
    const inside = parenMatch[1];
    const parsedTime = parseTimeRangeFromText(inside, hintStartHHMM);
    if (parsedTime) {
      explicitStartTime = parsedTime.startTime;
      explicitEndTime = parsedTime.endTime;
      const leftover = inside
        .replace(TIME_RANGE_RE, '')
        .replace(/^[\s\-–—,]+|[\s\-–—,]+$/g, '')
        .trim();
      if (/^(dl|online)$/i.test(leftover)) {
        isOnline = true;
      } else if (leftover) {
        noteMatches.push(leftover);
      }
    } else if (/^(dl|online)$/i.test(inside.trim())) {
      isOnline = true;
    } else if (inside.trim()) {
      noteMatches.push(inside.trim());
    }
    working = working.replace(parenMatch[0], ' ').trim();
  }

  // Split remaining parts by dash variants
  const parts = working
    .replace(/[–—]/g, '-')
    .split(/\s*-\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let batch = parts[0] ?? '';
  let module = '';
  let lecturerRaw = '';

  const isOnlineToken = (token: string) => /^(dl|online)$/i.test(token.trim());

  const lecIdx = parts.findIndex((p, i) => i > 0 && /^(mr|ms|mrs|miss|dr|prof|chef)\.?\s+/i.test(p));
  if (lecIdx >= 0) {
    lecturerRaw = parts[lecIdx];
    module = parts.slice(1, lecIdx).join(' - ').trim();
    if (lecIdx < parts.length - 1) {
      const remaining = parts.slice(lecIdx + 1);
      const filteredNotes: string[] = [];
      for (const tok of remaining) {
        if (isOnlineToken(tok)) {
          isOnline = true;
        } else {
          filteredNotes.push(tok);
        }
      }
      if (filteredNotes.length > 0) {
        noteMatches.push(filteredNotes.join(' - ').trim());
      }
    }
  } else {
    // No honorific prefix: strip trailing -DL / -Online marker when at least 4 segments exist
    // (preserves program names like "HND DL B04" and module names literally called "DL")
    const workParts = [...parts];
    if (workParts.length >= 4 && isOnlineToken(workParts[workParts.length - 1])) {
      isOnline = true;
      workParts.pop();
    }
    if (workParts.length >= 3) {
      module = workParts[1];
      lecturerRaw = workParts[2];
      if (workParts.length > 3) {
        const extra = workParts.slice(3).filter((t) => {
          if (isOnlineToken(t)) {
            isOnline = true;
            return false;
          }
          return true;
        });
        if (extra.length > 0) noteMatches.push(extra.join(' - ').trim());
      }
    } else if (workParts.length === 2) {
      module = workParts[1];
    }
  }

  if (isOnline && !noteMatches.some((n) => /\b(online|dl)\b/i.test(n))) {
    noteMatches.push('Online (DL)');
  }

  // Program is the leading alphabetic prefix of batch (e.g. "HND BM" from "HND BM 74", "HND DL" from "HND DL B04", "DHM" from "DHM B21")
  const progMatch = /^([A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(?:B?\d+)/i.exec(batch);
  const program = progMatch ? progMatch[1].trim() : batch.split(/\s+/)[0] ?? '';

  return {
    program,
    batch,
    module,
    lecturerRaw,
    explicitStartTime,
    explicitEndTime,
    isOnline,
    notes: noteMatches.filter(Boolean).join(' · ').slice(0, 480),
    excluded,
    excludeReason,
    excludeDetail,
  };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
    reader.readAsDataURL(file);
  });
}

export async function parseTimetablePdfOrImage(
  file: File,
  dayHint?: string
): Promise<RawExtractResponse> {
  if (file.size === 0) throw new Error('The selected file is empty.');
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('File is too large. Please upload a PDF or image under 15 MB.');
  }

  const mimeType =
    file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');
  const isPdf = mimeType === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  // Parse digital vector PDFs 100% locally using exact cell geometry & strikethrough detection
  // (no API key or paid Gemini billing required).
  if (isPdf) {
    const { parseTimetablePdfMatrix } = await import('./pdfMatrixParser');
    const localResult = await parseTimetablePdfMatrix(file, dayHint);
    if (localResult && localResult.entries.length > 0) {
      return localResult;
    }
  }

  const base64Data = await fileToBase64(file);

  const response = await fetch('/api/timetable/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64Data,
      mimeType,
      fileName: file.name,
      dayHint: dayHint || '',
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<RawExtractResponse> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Failed to analyze timetable (${response.status}).`);
  }

  const entries: RawExtractedEntry[] = Array.isArray(data.entries)
    ? data.entries.map((e) => {
        const rawText = String(e.rawText ?? '').trim();
        const lower = rawText.toLowerCase();
        let excluded = Boolean(e.excluded);
        let excludeReason: ImportExcludeReason =
          (e.excludeReason as ImportExcludeReason) || 'none';
        let excludeDetail = String(e.excludeDetail ?? '').trim();

        // Enforce mandatory exam/rescheduled rule safety net even after AI extraction
        if (!excluded && /\bexam(ination)?s?\b/i.test(lower)) {
          excluded = true;
          excludeReason = 'exam';
          excludeDetail = excludeDetail || 'Detected exam entry';
        } else if (!excluded && /re[\s-]*schedul/i.test(lower)) {
          excluded = true;
          excludeReason = 'rescheduled';
          excludeDetail = excludeDetail || 'Marked as rescheduled';
        }

        return {
          hallRaw: String(e.hallRaw ?? '').trim(),
          rawText,
          program: String(e.program ?? '').trim(),
          batch: String(e.batch ?? '').trim(),
          module: String(e.module ?? '').trim(),
          lecturerRaw: String(e.lecturerRaw ?? '').trim(),
          gridStartTime: isValidHHMM(String(e.gridStartTime ?? '').trim())
            ? String(e.gridStartTime).trim()
            : '08:15',
          gridEndTime: isValidHHMM(String(e.gridEndTime ?? '').trim())
            ? String(e.gridEndTime).trim()
            : '09:15',
          explicitStartTime: isValidHHMM(String(e.explicitStartTime ?? '').trim())
            ? String(e.explicitStartTime).trim()
            : '',
          explicitEndTime: isValidHHMM(String(e.explicitEndTime ?? '').trim())
            ? String(e.explicitEndTime).trim()
            : '',
          classType:
            String(e.classType ?? 'Physical').toLowerCase().includes('online') ||
            /[-–—]\s*(dl|online)\s*(?:\([^)]*\))?$/i.test(rawText) ||
            /\(\s*(dl|online)\s*\)/i.test(rawText)
              ? 'Online'
              : 'Physical',
          notes: String(e.notes ?? '').trim(),
          excluded,
          excludeReason,
          excludeDetail,
        };
      })
    : [];

  return {
    dayName: String(data.dayName ?? '').trim(),
    slotHeaders: Array.isArray(data.slotHeaders) ? data.slotHeaders : [],
    entries,
  };
}

export async function parseTimetableExcel(
  file: File,
  dayHint?: string
): Promise<RawExtractResponse> {
  if (file.size === 0) throw new Error('The selected Excel file is empty.');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellStyles: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('Excel workbook has no sheets.');
  const ws = wb.Sheets[sheetName];
  const ref = ws['!ref'];
  if (!ref) throw new Error('Excel sheet is empty.');

  const range = XLSX.utils.decode_range(ref);

  // Build merge lookup: map (r,c) -> { sr, sc, er, ec }
  const mergeMaster = new Map<string, { sr: number; sc: number; er: number; ec: number }>();
  const mergedChild = new Set<string>();
  for (const m of ws['!merges'] ?? []) {
    mergeMaster.set(`${m.s.r},${m.s.c}`, { sr: m.s.r, sc: m.s.c, er: m.e.r, ec: m.e.c });
    for (let r = m.s.r; r <= m.e.r; r++) {
      for (let c = m.s.c; c <= m.e.c; c++) {
        if (r !== m.s.r || c !== m.s.c) mergedChild.add(`${r},${c}`);
      }
    }
  }

  const getCell = (r: number, c: number): XLSX.CellObject | undefined => {
    const addr = XLSX.utils.encode_cell({ r, c });
    return ws[addr] as XLSX.CellObject | undefined;
  };

  const getCellText = (r: number, c: number): string => {
    const cell = getCell(r, c);
    if (!cell) return '';
    return String(cell.w ?? cell.v ?? '').trim();
  };

  const isCellStruck = (r: number, c: number): boolean => {
    const cell = getCell(r, c);
    const s = (cell?.s ?? {}) as { font?: { strike?: boolean } };
    return Boolean(s.font?.strike);
  };

  // Find header row (row containing >= 2 time-range cells)
  let headerRow = -1;
  let hallCol = 0;
  for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 12); r++) {
    let timeHits = 0;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const txt = getCellText(r, c);
      if (parseTimeRangeFromText(txt)) timeHits++;
    }
    if (timeHits >= 2) {
      headerRow = r;
      // Leftmost non-empty cell in headerRow is hallCol (often the day name!)
      for (let c = range.s.c; c <= range.e.c; c++) {
        const txt = getCellText(r, c);
        if (txt && !parseTimeRangeFromText(txt)) {
          hallCol = c;
          break;
        }
      }
      break;
    }
  }

  if (headerRow < 0) {
    throw new Error(
      'Could not find the timetable header row with time slots. Use our Excel template or upload the PDF version.'
    );
  }

  const topLeft = getCellText(headerRow, hallCol);
  const matchedDay = DAYS_OF_WEEK.find(
    (d) => topLeft.toLowerCase().includes(d.toLowerCase())
  );
  const dayName = matchedDay || dayHint || '';

  const slotCols: Array<{ col: number; label: string; startTime: string; endTime: string }> = [];
  for (let c = hallCol + 1; c <= range.e.c; c++) {
    const label = getCellText(headerRow, c);
    const parsed = parseTimeRangeFromText(label);
    if (parsed) {
      slotCols.push({ col: c, label, startTime: parsed.startTime, endTime: parsed.endTime });
    }
  }

  const entries: RawExtractedEntry[] = [];
  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const hallRaw = getCellText(r, hallCol);
    if (!hallRaw) continue;
    if (/smart tv|legend|note:/i.test(hallRaw)) continue;

    // Walk slot columns and merge consecutive identical cells
    let idx = 0;
    while (idx < slotCols.length) {
      const sc = slotCols[idx];
      const key = `${r},${sc.col}`;
      if (mergedChild.has(key)) {
        idx++;
        continue;
      }
      const txt = getCellText(r, sc.col);
      if (!txt) {
        idx++;
        continue;
      }

      const merge = mergeMaster.get(key);
      let endIdx = idx;
      if (merge) {
        while (endIdx + 1 < slotCols.length && slotCols[endIdx + 1].col <= merge.ec) {
          endIdx++;
        }
      } else {
        const normTxt = normalizeText(txt);
        while (endIdx + 1 < slotCols.length) {
          const nextSc = slotCols[endIdx + 1];
          if (normalizeText(getCellText(r, nextSc.col)) === normTxt) {
            endIdx++;
          } else {
            break;
          }
        }
      }

      const gridStartTime = sc.startTime;
      const gridEndTime = slotCols[endIdx].endTime;
      const struck = isCellStruck(r, sc.col);
      const parsed = parseCellTextHeuristic(txt, gridStartTime);
      const isOnline = /online|wfh/i.test(hallRaw) || parsed.isOnline;

      entries.push({
        hallRaw,
        rawText: txt,
        program: parsed.program,
        batch: parsed.batch,
        module: parsed.module,
        lecturerRaw: parsed.lecturerRaw,
        gridStartTime,
        gridEndTime,
        explicitStartTime: parsed.explicitStartTime,
        explicitEndTime: parsed.explicitEndTime,
        classType: isOnline ? 'Online' : 'Physical',
        notes: parsed.notes,
        excluded: struck || parsed.excluded,
        excludeReason: struck ? 'strikethrough' : parsed.excludeReason,
        excludeDetail: struck ? 'Cell text is struck through in Excel' : parsed.excludeDetail,
      });

      idx = endIdx + 1;
    }
  }

  return {
    dayName,
    slotHeaders: slotCols.map(({ label, startTime, endTime }) => ({
      label,
      startTime,
      endTime,
    })),
    entries,
  };
}

function matchLecturer(
  lecturerRaw: string,
  lecturers: Lecturer[]
): { id: string; confidence: MatchConfidence; candidates: string[]; department: string } {
  const cleanRaw = normalizeText(stripHonorific(lecturerRaw));
  if (!cleanRaw) return { id: '', confidence: 'none', candidates: [], department: 'Unassigned' };

  const scored = lecturers.map((l) => {
    const cleanFull = normalizeText(stripHonorific(l.name));
    const fullWithHon = normalizeText(l.name);
    const rawFull = normalizeText(lecturerRaw);
    let score = 0;

    if (fullWithHon === rawFull || cleanFull === cleanRaw) {
      score = 1.0;
    } else {
      const rawTokens = cleanRaw.split(' ').filter((t) => t.length >= 2);
      const fullTokens = cleanFull.split(' ').filter((t) => t.length >= 2);
      const allTokensInFull =
        rawTokens.length > 0 && rawTokens.every((rt) => fullTokens.includes(rt));
      if (allTokensInFull) {
        score = 0.92;
      } else {
        // Check token-level best similarity (catches "Chaturanga" vs "Chathuranga")
        let bestTokenSim = similarityScore(cleanRaw, cleanFull);
        for (const rt of rawTokens) {
          for (const ft of fullTokens) {
            bestTokenSim = Math.max(bestTokenSim, similarityScore(rt, ft));
          }
        }
        if (cleanFull.includes(cleanRaw) || cleanRaw.includes(cleanFull)) {
          bestTokenSim = Math.max(bestTokenSim, 0.88);
        }
        score = bestTokenSim;
      }
    }
    return { lecturer: l, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const second = scored[1];
  const candidates = scored
    .filter((s) => s.score >= 0.55)
    .slice(0, 4)
    .map((s) => s.lecturer.id);

  if (top && top.score >= 0.98) {
    return {
      id: top.lecturer.id,
      confidence: 'exact',
      candidates,
      department: top.lecturer.department,
    };
  }
  if (top && top.score >= 0.8 && (!second || top.score - second.score >= 0.08)) {
    return {
      id: top.lecturer.id,
      confidence: 'fuzzy',
      candidates,
      department: top.lecturer.department,
    };
  }
  return {
    id: '',
    confidence: 'none',
    candidates,
    department: 'Unassigned',
  };
}

function matchClassroom(
  hallRaw: string,
  classrooms: Classroom[]
): { id: string; confidence: MatchConfidence; isOnline: boolean } {
  const norm = normalizeText(hallRaw);
  if (!norm) return { id: '', confidence: 'none', isOnline: false };
  if (/online|virtual|wfh/i.test(norm)) {
    const wfh = classrooms.find((c) => c.isVirtual);
    return { id: wfh?.facilityId ?? '', confidence: 'exact', isOnline: true };
  }

  const extractRoomNum = (s: string): string => {
    const m = /\b(\d{3})\b/.exec(s);
    return m ? m[1] : '';
  };
  const extractPrefix = (s: string): string => {
    const n = normalizeText(s);
    if (n.startsWith('dl ')) return 'dl';
    if (n.startsWith('west ')) return 'west';
    if (n.startsWith('east ')) return 'east';
    if (n.startsWith('tech ')) return 'tech';
    if (n.startsWith('civil ')) return 'civil';
    return '';
  };

  const stripCap = (s: string) =>
    normalizeText(s.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' '));

  const rawNoCap = stripCap(hallRaw);
  const rawNum = extractRoomNum(hallRaw);
  const rawPrefix = extractPrefix(hallRaw);

  let best: Classroom | undefined;
  let bestScore = 0;

  for (const room of classrooms) {
    const rNorm = normalizeText(room.name);
    const rNoCap = stripCap(room.name);
    const rNum = extractRoomNum(room.name);
    const rPrefix = extractPrefix(room.name);

    // If both input and candidate specify a 3-digit room number, enforce exact room number match
    if (rawNum && rNum && rawNum !== rNum) {
      continue;
    }

    let score = 0;
    if (rawNum && rNum && rawNum === rNum && (!rawPrefix || !rPrefix || rawPrefix === rPrefix)) {
      score = 1.0;
    } else if (rNorm === norm || rNoCap === rawNoCap) {
      score = 1.0;
    } else if (rNoCap && rawNoCap && (rNoCap.includes(rawNoCap) || rawNoCap.includes(rNoCap))) {
      score = 0.92;
    } else {
      score = similarityScore(rawNoCap, rNoCap);
    }
    if (score > bestScore) {
      bestScore = score;
      best = room;
    }
  }

  if (best && bestScore >= 0.98) {
    return { id: best.facilityId, confidence: 'exact', isOnline: best.isVirtual };
  }
  if (best && bestScore >= 0.8) {
    return { id: best.facilityId, confidence: 'fuzzy', isOnline: best.isVirtual };
  }
  return { id: '', confidence: 'none', isOnline: false };
}

export function mapWindowToSlotIds(
  startTime: string,
  endTime: string,
  dayName: string
): string[] {
  const daySlots = getSlotsForDayName(dayName);
  const startMatch = daySlots.findIndex((s) => s.startTime === startTime);
  const endMatch = daySlots.findIndex((s) => s.endTime === endTime);
  if (startMatch >= 0 && endMatch >= startMatch) {
    return daySlots.slice(startMatch, endMatch + 1).map((s) => s.id);
  }
  if (isValidHHMM(startTime) && isValidHHMM(endTime) && timeToMinutes(endTime) > timeToMinutes(startTime)) {
    return [makeCustomSlotId(startTime, endTime)];
  }
  return daySlots[0] ? [daySlots[0].id] : [];
}

export function reconcileImportEntries(params: {
  entries: RawExtractedEntry[];
  anchorDate: string;
  lecturers: Lecturer[];
  classrooms: Classroom[];
  subjects: SubjectDoc[];
  schedules: ScheduleDoc[];
}): ReconciledImportRow[] {
  const { entries, anchorDate, lecturers, classrooms, subjects, schedules } = params;
  const dayName = getDayName(anchorDate) || 'Monday';

  const existingBatches = new Set(
    schedules.map((s) => normalizeText(s.batchName)).filter(Boolean)
  );

  const findSubject = (mod: string): SubjectDoc | undefined => {
    const mNorm = normalizeText(mod);
    if (!mNorm) return undefined;
    return subjects.find(
      (s) =>
        normalizeText(s.subjectCode) === mNorm ||
        normalizeText(s.subjectName) === mNorm ||
        normalizeText(`${s.subjectCode} ${s.subjectName}`).includes(mNorm)
    );
  };

  return entries.map((e, idx) => {
    const lecMatch = matchLecturer(e.lecturerRaw, lecturers);
    const hallMatch = matchClassroom(e.hallRaw, classrooms);
    const classType: ClassType =
      hallMatch.isOnline || e.classType === 'Online' ? 'Online' : 'Physical';

    const startTime =
      e.explicitStartTime && isValidHHMM(e.explicitStartTime)
        ? e.explicitStartTime
        : e.gridStartTime;
    const endTime =
      e.explicitEndTime && isValidHHMM(e.explicitEndTime)
        ? e.explicitEndTime
        : e.gridEndTime;

    const timeSlotIds = mapWindowToSlotIds(startTime, endTime, dayName);
    const win = getSlotWindow(timeSlotIds);

    const moduleLabel = (e.module || '').trim();
    const matchedSub = moduleLabel ? findSubject(moduleLabel) : undefined;
    const defaultSub = !matchedSub && moduleLabel
      ? DEFAULT_SUBJECT_SUGGESTIONS.find(
          (d) =>
            normalizeText(d.code) === normalizeText(moduleLabel) ||
            normalizeText(d.name) === normalizeText(moduleLabel)
        )
      : undefined;

    const batchName = (e.batch || '').trim();
    const isNewBatch = Boolean(batchName) && !existingBatches.has(normalizeText(batchName));
    const isNewModule = Boolean(moduleLabel) && !matchedSub && !defaultSub;

    // Check conflict on anchor date against existing Firestore schedules
    let hasConflictOnAnchor = false;
    let conflictNote = '';
    if (!e.excluded && anchorDate && win.totalHours > 0) {
      const activeDay = schedules.filter(
        (s) => s.scheduleDate === anchorDate && isActiveSchedule(s)
      );
      const roomConflict = hallMatch.id
        ? activeDay.find(
            (s) =>
              s.classroomId === hallMatch.id &&
              timesOverlap(s.startTime, s.endTime, win.startTime, win.endTime)
          )
        : undefined;
      const lecConflict = lecMatch.id
        ? activeDay.find(
            (s) =>
              (s.lecturerId === lecMatch.id || s.coLecturerId === lecMatch.id) &&
              timesOverlap(s.startTime, s.endTime, win.startTime, win.endTime)
          )
        : undefined;
      if (roomConflict) {
        hasConflictOnAnchor = true;
        conflictNote = `Hall booked on ${anchorDate} (${roomConflict.startTime}–${roomConflict.endTime})`;
      } else if (lecConflict) {
        hasConflictOnAnchor = true;
        conflictNote = `Lecturer busy on ${anchorDate} (${lecConflict.startTime}–${lecConflict.endTime})`;
      }
    }

    const roomObj = classrooms.find((c) => c.facilityId === hallMatch.id);
    const enrolledStudents = roomObj && !roomObj.isVirtual ? Math.min(25, roomObj.capacity) : 25;

    return {
      rowId: `imp_${idx}_${Date.now().toString(36)}`,
      included: !e.excluded,
      hallRaw: e.hallRaw,
      rawText: e.rawText,
      program: e.program,
      batchName,
      isNewBatch,
      moduleLabel: matchedSub ? `${matchedSub.subjectCode} - ${matchedSub.subjectName}` : moduleLabel,
      matchedSubjectId: matchedSub?.id ?? '',
      isNewModule,
      lecturerRaw: e.lecturerRaw,
      lecturerId: lecMatch.id,
      lecturerMatch: lecMatch.confidence,
      lecturerCandidates: lecMatch.candidates,
      department: lecMatch.department,
      classroomId: hallMatch.id,
      classroomMatch: hallMatch.confidence,
      classType,
      startTime: win.startTime !== '00:00' ? win.startTime : startTime,
      endTime: win.endTime !== '00:00' ? win.endTime : endTime,
      timeSlotIds,
      totalHours: Math.max(0.1, win.totalHours || 1),
      enrolledStudents,
      notes: e.notes,
      excludedByRule: e.excluded,
      excludeReason: e.excludeReason,
      excludeDetail: e.excludeDetail,
      hasConflictOnAnchor,
      conflictNote,
    };
  });
}

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
}

export async function commitImportedSchedules(params: {
  uid: string;
  rows: ReconciledImportRow[];
  recurrence: ImportRecurrenceOptions;
  existingSchedules: ScheduleDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
  subjects: SubjectDoc[];
  onProgress?: (p: ImportCommitProgress) => void;
}): Promise<ImportCommitResult> {
  const {
    uid,
    rows,
    recurrence,
    existingSchedules,
    lecturers,
    classrooms,
    subjects,
    onProgress,
  } = params;

  const activeRows = rows.filter((r) => r.included);
  if (activeRows.length === 0) {
    throw new Error('No included rows ready to import.');
  }

  // Build target dates list (identical logic to Add Schedule recurrence)
  const targetDates: string[] = [recurrence.anchorDate];
  if (recurrence.repeatWeekly) {
    const fw =
      recurrence.direction === 'future' || recurrence.direction === 'both'
        ? Math.max(0, Math.min(52, recurrence.futureWeeks))
        : 0;
    const pw =
      recurrence.direction === 'prev' || recurrence.direction === 'both'
        ? Math.max(0, Math.min(52, recurrence.previousWeeks))
        : 0;
    for (let w = 1; w <= fw; w++) targetDates.push(offsetWeeks(recurrence.anchorDate, w));
    for (let w = 1; w <= pw; w++) targetDates.push(offsetWeeks(recurrence.anchorDate, -w));
  }

  const totalSteps = activeRows.length * targetDates.length;
  let completed = 0;
  let createdModules = 0;
  let createdSchedules = 0;
  let skippedConflicts = 0;

  onProgress?.({
    phase: 'Registering new modules & preparing Firestore batches...',
    percent: 5,
    completed: 0,
    total: totalSteps,
  });

  // 1. Auto-create any NEW modules once per unique label
  const subjectByNorm = new Map<string, SubjectDoc>();
  for (const s of subjects) {
    subjectByNorm.set(normalizeText(s.subjectCode), s);
    subjectByNorm.set(normalizeText(s.subjectName), s);
    subjectByNorm.set(normalizeText(`${s.subjectCode} - ${s.subjectName}`), s);
  }

  const newSubjectsToWrite: Array<{ id: string; code: string; name: string; dept: string; norm: string; codeNorm: string }> = [];
  for (const r of activeRows) {
    const rawMod = r.moduleLabel.trim();
    if (!rawMod || r.matchedSubjectId) continue;
    const norm = normalizeText(rawMod);
    const cleanCode =
      rawMod
        .replace(/[^a-zA-Z0-9\s\-_]/g, '')
        .trim()
        .slice(0, 24) || 'MOD';
    const codeNorm = normalizeText(cleanCode);
    if (
      subjectByNorm.has(norm) ||
      subjectByNorm.has(codeNorm) ||
      newSubjectsToWrite.some((x) => x.norm === norm || x.codeNorm === codeNorm)
    ) {
      continue;
    }
    newSubjectsToWrite.push({
      id: makeSafeId('sub'),
      code: cleanCode,
      name: rawMod.slice(0, 140),
      dept: (r.department || 'Unassigned').slice(0, 80),
      norm,
      codeNorm,
    });
  }

  try {
    if (newSubjectsToWrite.length > 0) {
      let sBatch = writeBatch(db);
      let sOps = 0;
      for (const ns of newSubjectsToWrite) {
        if (sOps >= 350) {
          await sBatch.commit();
          sBatch = writeBatch(db);
          sOps = 0;
        }
        sBatch.set(doc(db, 'subjects', ns.id), {
          ownerId: uid,
          subjectCode: ns.code,
          subjectName: ns.name,
          department: ns.dept,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const createdSub: SubjectDoc = {
          id: ns.id,
          ownerId: uid,
          subjectCode: ns.code,
          subjectName: ns.name,
          department: ns.dept,
        };
        subjectByNorm.set(ns.norm, createdSub);
        subjectByNorm.set(ns.codeNorm, createdSub);
        subjectByNorm.set(normalizeText(`${ns.code} - ${ns.name}`), createdSub);
        sOps++;
        createdModules++;
      }
      if (sOps > 0) await sBatch.commit();
    }

    // 2. Build conflict ledger from existing live schedules
    interface LedgerEntry {
      date: string;
      startTime: string;
      endTime: string;
      lecturerId: string;
      coLecturerId: string;
      classroomId: string;
    }
    const ledger: LedgerEntry[] = existingSchedules.filter(isActiveSchedule).map((s) => ({
      date: s.scheduleDate,
      startTime: s.startTime,
      endTime: s.endTime,
      lecturerId: s.lecturerId,
      coLecturerId: s.coLecturerId,
      classroomId: s.classroomId,
    }));

    const hasConflict = (date: string, start: string, end: string, lecId: string, roomId: string) =>
      ledger.some(
        (b) =>
          b.date === date &&
          timesOverlap(b.startTime, b.endTime, start, end) &&
          ((lecId && (b.lecturerId === lecId || b.coLecturerId === lecId)) ||
            (roomId && b.classroomId === roomId))
      );

    let batch = writeBatch(db);
    let ops = 0;

    for (const row of activeRows) {
      const lec = lecturers.find((l) => l.id === row.lecturerId);
      const room = row.classroomId
        ? classrooms.find((c) => c.facilityId === row.classroomId)
        : undefined;
      if (!lec) {
        skippedConflicts += targetDates.length;
        completed += targetDates.length;
        continue;
      }

      const subDoc =
        (row.matchedSubjectId && subjects.find((s) => s.id === row.matchedSubjectId)) ||
        subjectByNorm.get(normalizeText(row.moduleLabel));
      const seriesId = targetDates.length > 1 ? makeSafeId('impser') : '';
      const roomId = room?.facilityId ?? '';
      const roomName =
        room?.name ?? (row.hallRaw.trim() || (row.classType === 'Online' ? 'Online Session' : ''));
      const hallCap = room ? room.capacity : row.classType === 'Online' ? 200 : 0;

      for (const dateStr of targetDates) {
        if (hasConflict(dateStr, row.startTime, row.endTime, lec.id, roomId)) {
          skippedConflicts++;
          completed++;
          continue;
        }
        if (ops >= 350) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }

        const dt = parseLocalDate(dateStr);
        const schId = makeSafeId('sch');
        const safeStart = isValidHHMM(row.startTime) ? row.startTime : '08:15';
        const safeEnd = isValidHHMM(row.endTime) ? row.endTime : '09:15';
        const rawSlots = Array.isArray(row.timeSlotIds)
          ? row.timeSlotIds.filter((x) => typeof x === 'string' && x.trim().length > 0).slice(0, 12)
          : [];
        const safeSlots =
          rawSlots.length > 0 ? rawSlots : [makeCustomSlotId(safeStart, safeEnd)];
        const safeHours = Number.isFinite(row.totalHours)
          ? Math.max(0.1, Math.min(16, Math.round(row.totalHours * 100) / 100))
          : 1;
        const safeEnrolled = Number.isFinite(row.enrolledStudents)
          ? Math.max(0, Math.min(1000, Math.round(row.enrolledStudents)))
          : 25;
        const safeCap = Number.isFinite(hallCap)
          ? Math.max(0, Math.min(1000, Math.round(hallCap)))
          : 0;
        const safeLecId = lec.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'LEC0001';
        const safeRoomId = roomId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
        const safeSubId = (subDoc?.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
        const safeSeriesId = seriesId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
        const safeDayName = DAYS_OF_WEEK.includes(getDayName(dateStr) as (typeof DAYS_OF_WEEK)[number])
          ? getDayName(dateStr)
          : 'Monday';

        batch.set(doc(db, 'schedules', schId), {
          ownerId: uid,
          scheduleDate: dateStr,
          scheduleMonth: dt.getMonth() + 1,
          scheduleYear: dt.getFullYear(),
          weekNumber: Math.max(1, Math.min(6, weekOfMonth(dateStr))),
          dayName: safeDayName,
          timeSlotIds: safeSlots,
          startTime: safeStart,
          endTime: safeEnd,
          totalHours: safeHours,
          lecturerId: safeLecId,
          lecturerName: (lec.name || safeLecId).slice(0, 120),
          coLecturerId: '',
          coLecturerName: '',
          department: (lec.department || 'Unassigned').slice(0, 80),
          subjectId: safeSubId,
          subjectLabel: (row.moduleLabel || row.rawText || 'Class').slice(0, 180),
          batchName: (row.batchName || '').slice(0, 80),
          classroomId: safeRoomId,
          classroomName: roomName.slice(0, 120),
          enrolledStudents: safeEnrolled,
          hallCapacity: safeCap,
          classType: row.classType === 'Online' || row.classType === 'Hybrid' ? row.classType : 'Physical',
          status: 'Scheduled',
          notes: (row.notes || '').slice(0, 500),
          seriesId: safeSeriesId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        ledger.push({
          date: dateStr,
          startTime: row.startTime,
          endTime: row.endTime,
          lecturerId: lec.id,
          coLecturerId: '',
          classroomId: roomId,
        });

        ops++;
        createdSchedules++;
        completed++;

        if (completed % 15 === 0 || completed === totalSteps) {
          onProgress?.({
            phase: `Feeding schedules into Firebase (${createdSchedules} saved)...`,
            percent: Math.min(98, Math.round((completed / Math.max(1, totalSteps)) * 88) + 10),
            completed,
            total: totalSteps,
          });
        }
      }
    }

    if (ops > 0) {
      await batch.commit();
    }

    onProgress?.({
      phase: 'Import complete!',
      percent: 100,
      completed: totalSteps,
      total: totalSteps,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'bulkImportSchedules');
  }

  return {
    createdSchedules,
    createdModules,
    skippedConflicts,
    totalRowsProcessed: activeRows.length,
  };
}

export function downloadTimetableImportTemplate(dayName = 'Monday'): void {
  const slots = getSlotsForDayName(dayName);
  const header = [
    dayName.toUpperCase(),
    ...slots.map((s) => s.label.replace('–', '-')),
  ];

  const halls = BCAS_CLASSROOMS_BASE.filter((c) => !c.isVirtual).map((c) => c.name);
  halls.push('ONLINE LECTURES');

  const rows: string[][] = [header];
  for (const h of halls) {
    const r = [h, ...slots.map(() => '')];
    if (h === 'WEST 103 (9)' && slots.length >= 4) {
      r[2] = 'DHM B21 - OHS - Ms. Semini (9am-12pm)';
      r[3] = 'DHM B21 - OHS - Ms. Semini (9am-12pm)';
      r[4] = 'DHM B21 - OHS - Ms. Semini (9am-12pm)';
    }
    rows.push(r);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 28 },
    ...slots.map(() => ({ wch: 24 })),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, dayName.slice(0, 31));
  XLSX.writeFile(wb, `BCAS-${dayName}-Timetable-Template.xlsx`);
}
