import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  ClassroomSettingDoc,
  ClassType,
  CustomClassroomDoc,
  CustomLecturerDoc,
  FacultyType,
  HallStatus,
  OperationType,
  RoomChangeType,
  ScheduleDoc,
  ScheduleHistoryDoc,
  ScheduleStatus,
  SubjectDoc,
} from '../types';
import { db, handleFirestoreError } from './firebase';

export const BACKUP_APP_ID = 'BCAS Campus Scheduler';
export const BACKUP_SCHEMA_VERSION = 1;

export type BackupCollectionKey =
  | 'schedules'
  | 'scheduleHistory'
  | 'subjects'
  | 'customLecturers'
  | 'customClassrooms'
  | 'classroomSettings';

export const BACKUP_COLLECTIONS: Array<{
  key: BackupCollectionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'schedules',
    label: 'Class Schedules',
    description: 'All scheduled, completed, cancelled & rescheduled sessions',
  },
  {
    key: 'scheduleHistory',
    label: 'Reschedule History',
    description: 'Audit trail of reschedules & hall relocations',
  },
  {
    key: 'subjects',
    label: 'Modules / Subjects',
    description: 'Custom modules added to the catalog',
  },
  {
    key: 'customLecturers',
    label: 'Custom Lecturers',
    description: 'Lecturers added beyond the default BCAS directory',
  },
  {
    key: 'customClassrooms',
    label: 'Custom Lecture Halls',
    description: 'Extra rooms and halls created in the system',
  },
  {
    key: 'classroomSettings',
    label: 'Hall Settings & Status',
    description: 'Capacity overrides, maintenance flags & equipment notes',
  },
];

export interface BackupDataBundle {
  schedules: Array<Omit<ScheduleDoc, 'createdAt' | 'updatedAt'>>;
  scheduleHistory: Array<Omit<ScheduleHistoryDoc, 'changedAt'>>;
  subjects: Array<Omit<SubjectDoc, 'createdAt' | 'updatedAt'>>;
  customLecturers: Array<Omit<CustomLecturerDoc, 'createdAt' | 'updatedAt'>>;
  customClassrooms: Array<Omit<CustomClassroomDoc, 'createdAt' | 'updatedAt'>>;
  classroomSettings: Array<Omit<ClassroomSettingDoc, 'createdAt' | 'updatedAt'>>;
}

export interface BackupCounts {
  schedules: number;
  scheduleHistory: number;
  subjects: number;
  customLecturers: number;
  customClassrooms: number;
  classroomSettings: number;
  total: number;
}

export interface BackupFilePayload {
  app: string;
  schemaVersion: number;
  exportedAt: string;
  exportedBy: string;
  checksum: string;
  counts: BackupCounts;
  data: BackupDataBundle;
}

export interface ParsedBackupResult {
  payload: BackupFilePayload;
  checksumStatus: 'verified' | 'mismatch' | 'unavailable';
  warnings: string[];
  fileName: string;
  fileSizeBytes: number;
}

export interface RestoreDiffItem {
  key: BackupCollectionKey;
  label: string;
  currentCount: number;
  backupCount: number;
  toCreate: number;
  toUpdate: number;
  toSkip: number;
  toDelete: number;
}

export type RestoreMode = 'merge' | 'replace';

export interface RestoreProgress {
  phase: string;
  completedOps: number;
  totalOps: number;
  percent: number;
}

export interface RestoreSummary {
  mode: RestoreMode;
  created: number;
  updated: number;
  skipped: number;
  deleted: number;
  perCollection: Record<
    BackupCollectionKey,
    { created: number; updated: number; skipped: number; deleted: number }
  >;
}

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const OPT_ID_RE = /^[a-zA-Z0-9_-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const VALID_DAYS = new Set([
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]);
const VALID_CLASS_TYPES = new Set<ClassType>(['Physical', 'Hybrid', 'Online']);
const VALID_STATUSES = new Set<ScheduleStatus>([
  'Scheduled',
  'Completed',
  'Cancelled',
  'Rescheduled',
]);
const VALID_HALL_STATUSES = new Set<HallStatus>(['Active', 'Maintenance']);
const VALID_FACULTY_TYPES = new Set<FacultyType>(['Internal', 'Visiting']);
const VALID_ROOM_CHANGES = new Set<RoomChangeType>(['', 'temporary', 'permanent']);

const MAX_OPS_PER_BATCH = 350;

function sanitizeId(raw: unknown, fallbackPrefix: string, maxLen = 128): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_${Math.random().toString(36).slice(2, 10)}`.slice(0, maxLen);
}

function sanitizeOptId(raw: unknown, maxLen: number): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return OPT_ID_RE.test(cleaned) ? cleaned : '';
}

function clampStr(raw: unknown, maxLen: number): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

function clampNum(raw: unknown, min: number, max: number, fallback = min): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function stripTimestamps<T extends Record<string, unknown>>(obj: T): Omit<T, 'createdAt' | 'updatedAt' | 'changedAt'> {
  const { createdAt: _c, updatedAt: _u, changedAt: _h, ...rest } = obj;
  return rest;
}

function computeCounts(data: BackupDataBundle): BackupCounts {
  const schedules = data.schedules.length;
  const scheduleHistory = data.scheduleHistory.length;
  const subjects = data.subjects.length;
  const customLecturers = data.customLecturers.length;
  const customClassrooms = data.customClassrooms.length;
  const classroomSettings = data.classroomSettings.length;
  return {
    schedules,
    scheduleHistory,
    subjects,
    customLecturers,
    customClassrooms,
    classroomSettings,
    total:
      schedules +
      scheduleHistory +
      subjects +
      customLecturers +
      customClassrooms +
      classroomSettings,
  };
}

async function computeChecksum(data: BackupDataBundle): Promise<string> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return '';
    const encoded = new TextEncoder().encode(JSON.stringify(data));
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

export function formatBackupFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `bcas-campus-backup-${y}-${m}-${d}-${hh}${mm}.json`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function fetchCollectionFresh<T extends { id: string }>(
  colName: BackupCollectionKey,
  maxDocs = 5000
): Promise<T[]> {
  try {
    const snap = await getDocs(query(collection(db, colName), limit(maxDocs)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

export async function fetchFullLiveSnapshot(): Promise<BackupDataBundle> {
  const [schedules, scheduleHistory, subjects, customLecturers, customClassrooms, classroomSettings] =
    await Promise.all([
      fetchCollectionFresh<ScheduleDoc>('schedules'),
      fetchCollectionFresh<ScheduleHistoryDoc>('scheduleHistory'),
      fetchCollectionFresh<SubjectDoc>('subjects'),
      fetchCollectionFresh<CustomLecturerDoc>('customLecturers'),
      fetchCollectionFresh<CustomClassroomDoc>('customClassrooms'),
      fetchCollectionFresh<ClassroomSettingDoc>('classroomSettings'),
    ]);

  return {
    schedules: schedules
      .map((d) => stripTimestamps(d as unknown as Record<string, unknown>) as Omit<ScheduleDoc, 'createdAt' | 'updatedAt'>)
      .sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate) || a.id.localeCompare(b.id)),
    scheduleHistory: scheduleHistory
      .map((d) => stripTimestamps(d as unknown as Record<string, unknown>) as Omit<ScheduleHistoryDoc, 'changedAt'>)
      .sort((a, b) => a.originalDate.localeCompare(b.originalDate) || a.id.localeCompare(b.id)),
    subjects: subjects
      .map((d) => stripTimestamps(d as unknown as Record<string, unknown>) as Omit<SubjectDoc, 'createdAt' | 'updatedAt'>)
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName) || a.id.localeCompare(b.id)),
    customLecturers: customLecturers
      .map((d) => stripTimestamps(d as unknown as Record<string, unknown>) as Omit<CustomLecturerDoc, 'createdAt' | 'updatedAt'>)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    customClassrooms: customClassrooms
      .map((d) => stripTimestamps(d as unknown as Record<string, unknown>) as Omit<CustomClassroomDoc, 'createdAt' | 'updatedAt'>)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    classroomSettings: classroomSettings
      .map((d) => stripTimestamps(d as unknown as Record<string, unknown>) as Omit<ClassroomSettingDoc, 'createdAt' | 'updatedAt'>)
      .sort((a, b) => a.facilityId.localeCompare(b.facilityId) || a.id.localeCompare(b.id)),
  };
}

export async function createBackupPayload(params: {
  exportedBy: string;
  selectedCollections?: BackupCollectionKey[];
}): Promise<BackupFilePayload> {
  const full = await fetchFullLiveSnapshot();
  const enabled = new Set<BackupCollectionKey>(
    params.selectedCollections && params.selectedCollections.length > 0
      ? params.selectedCollections
      : BACKUP_COLLECTIONS.map((c) => c.key)
  );

  const data: BackupDataBundle = {
    schedules: enabled.has('schedules') ? full.schedules : [],
    scheduleHistory: enabled.has('scheduleHistory') ? full.scheduleHistory : [],
    subjects: enabled.has('subjects') ? full.subjects : [],
    customLecturers: enabled.has('customLecturers') ? full.customLecturers : [],
    customClassrooms: enabled.has('customClassrooms') ? full.customClassrooms : [],
    classroomSettings: enabled.has('classroomSettings') ? full.classroomSettings : [],
  };

  const checksum = await computeChecksum(data);

  return {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    exportedBy: params.exportedBy || 'Administrator',
    checksum,
    counts: computeCounts(data),
    data,
  };
}

export function downloadBackupJson(payload: BackupFilePayload, filename?: string): string {
  const finalName = filename || formatBackupFilename(new Date(payload.exportedAt));
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return finalName;
}

function normalizeScheduleItem(raw: unknown): Omit<ScheduleDoc, 'createdAt' | 'updatedAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const scheduleDate = String(r.scheduleDate ?? '').trim();
  const startTime = String(r.startTime ?? '').trim();
  const endTime = String(r.endTime ?? '').trim();
  const dayName = String(r.dayName ?? '').trim();
  if (!DATE_RE.test(scheduleDate) || !TIME_RE.test(startTime) || !TIME_RE.test(endTime)) return null;
  if (!VALID_DAYS.has(dayName)) return null;

  const rawSlots = Array.isArray(r.timeSlotIds)
    ? r.timeSlotIds.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
    : [];
  if (rawSlots.length === 0) return null;

  const id = sanitizeId(r.id, 'sch');
  const classTypeRaw = String(r.classType ?? 'Physical') as ClassType;
  const statusRaw = String(r.status ?? 'Scheduled') as ScheduleStatus;
  const roomChangeRaw = String(r.roomChangeType ?? '') as RoomChangeType;

  const base: Omit<ScheduleDoc, 'createdAt' | 'updatedAt'> = {
    id,
    ownerId: sanitizeId(r.ownerId, 'owner'),
    scheduleDate,
    scheduleMonth: Math.round(clampNum(r.scheduleMonth, 1, 12, Number(scheduleDate.slice(5, 7)) || 1)),
    scheduleYear: Math.round(clampNum(r.scheduleYear, 2020, 2100, Number(scheduleDate.slice(0, 4)) || 2026)),
    weekNumber: Math.round(clampNum(r.weekNumber, 1, 6, 1)),
    dayName,
    timeSlotIds: rawSlots,
    startTime,
    endTime,
    totalHours: clampNum(r.totalHours, 0.5, 16, 1),
    lecturerId: sanitizeId(r.lecturerId, 'LEC', 64),
    lecturerName: clampStr(r.lecturerName, 120) || 'Lecturer',
    coLecturerId: sanitizeOptId(r.coLecturerId, 64),
    coLecturerName: clampStr(r.coLecturerName, 120),
    department: clampStr(r.department, 80) || 'Unassigned',
    subjectId: sanitizeOptId(r.subjectId, 128),
    subjectLabel: clampStr(r.subjectLabel, 180),
    batchName: clampStr(r.batchName, 80),
    classroomId: sanitizeOptId(r.classroomId, 64),
    classroomName: clampStr(r.classroomName, 120),
    enrolledStudents: Math.round(clampNum(r.enrolledStudents, 0, 1000, 0)),
    hallCapacity: Math.round(clampNum(r.hallCapacity, 0, 1000, 0)),
    classType: VALID_CLASS_TYPES.has(classTypeRaw) ? classTypeRaw : 'Physical',
    status: VALID_STATUSES.has(statusRaw) ? statusRaw : 'Scheduled',
    notes: clampStr(r.notes, 500),
    seriesId: sanitizeOptId(r.seriesId, 80),
  };

  if (typeof r.originalClassroomId === 'string') {
    base.originalClassroomId = sanitizeOptId(r.originalClassroomId, 64);
  }
  if (typeof r.originalClassroomName === 'string') {
    base.originalClassroomName = clampStr(r.originalClassroomName, 120);
  }
  if (typeof r.roomChangeType === 'string' && VALID_ROOM_CHANGES.has(roomChangeRaw)) {
    base.roomChangeType = roomChangeRaw;
  }

  return base;
}

function normalizeHistoryItem(raw: unknown): Omit<ScheduleHistoryDoc, 'changedAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const originalDate = String(r.originalDate ?? '').trim();
  const newDate = String(r.newDate ?? '').trim();
  const scheduleId = sanitizeOptId(r.scheduleId, 128);
  if (!scheduleId || !DATE_RE.test(originalDate) || !DATE_RE.test(newDate)) return null;

  return {
    id: sanitizeId(r.id, 'his'),
    ownerId: sanitizeId(r.ownerId, 'owner'),
    scheduleId,
    originalDate,
    originalTimeRange: clampStr(r.originalTimeRange, 40) || '00:00–00:00',
    newDate,
    newTimeRange: clampStr(r.newTimeRange, 40) || '00:00–00:00',
    reason: clampStr(r.reason, 400),
  };
}

function normalizeSubjectItem(raw: unknown): Omit<SubjectDoc, 'createdAt' | 'updatedAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const subjectName = clampStr(r.subjectName, 140);
  if (!subjectName) return null;
  const cleanCode =
    clampStr(r.subjectCode, 24).replace(/[^a-zA-Z0-9_\-\s]/g, '') || 'MOD';
  return {
    id: sanitizeId(r.id, 'sub'),
    ownerId: sanitizeId(r.ownerId, 'owner'),
    subjectCode: cleanCode,
    subjectName,
    department: clampStr(r.department, 80),
  };
}

function normalizeCustomLecturerItem(
  raw: unknown
): Omit<CustomLecturerDoc, 'createdAt' | 'updatedAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = clampStr(r.name, 120);
  if (!name) return null;
  const ft = String(r.facultyType ?? 'Internal') as FacultyType;
  return {
    id: sanitizeId(r.id, 'lec'),
    ownerId: sanitizeId(r.ownerId, 'owner'),
    lecturerCode: sanitizeId(r.lecturerCode, 'NEW', 40),
    name,
    department: clampStr(r.department, 80) || 'Unassigned',
    designation: clampStr(r.designation, 80) || 'Internal Lecturer',
    rank: Math.round(clampNum(r.rank, 1, 9, 7)),
    facultyType: VALID_FACULTY_TYPES.has(ft) ? ft : 'Internal',
    normHours: clampNum(r.normHours, 0, 200, 80),
  };
}

function normalizeCustomClassroomItem(
  raw: unknown
): Omit<CustomClassroomDoc, 'createdAt' | 'updatedAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = clampStr(r.name, 120);
  if (!name) return null;
  const st = String(r.status ?? 'Active') as HallStatus;
  return {
    id: sanitizeId(r.id, 'room'),
    ownerId: sanitizeId(r.ownerId, 'owner'),
    facilityId: sanitizeId(r.facilityId, 'CRX', 40),
    name,
    category: clampStr(r.category, 80) || 'General Lecture Hall',
    capacity: Math.round(clampNum(r.capacity, 0, 1000, 30)),
    status: VALID_HALL_STATUSES.has(st) ? st : 'Active',
    equipmentNote: clampStr(r.equipmentNote, 200),
  };
}

function normalizeClassroomSettingItem(
  raw: unknown
): Omit<ClassroomSettingDoc, 'createdAt' | 'updatedAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const facilityId = sanitizeId(r.facilityId, 'CR', 40);
  const st = String(r.status ?? 'Active') as HallStatus;
  return {
    id: sanitizeId(r.id, 'set'),
    ownerId: sanitizeId(r.ownerId, 'owner'),
    facilityId,
    capacity: Math.round(clampNum(r.capacity, 0, 1000, 0)),
    status: VALID_HALL_STATUSES.has(st) ? st : 'Active',
    equipmentNote: clampStr(r.equipmentNote, 200),
  };
}

export async function parseAndValidateBackupFile(file: File): Promise<ParsedBackupResult> {
  if (file.size === 0) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('Backup file is too large (max 25 MB).');
  }

  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON file. Please select a backup exported from BCAS Campus Scheduler.');
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup structure.');
  }

  const obj = raw as Record<string, unknown>;
  if (obj.app !== BACKUP_APP_ID) {
    throw new Error(
      'This file does not appear to be a valid BCAS Campus Scheduler backup.'
    );
  }
  if (obj.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported backup schema version (${String(obj.schemaVersion ?? 'unknown')}).`
    );
  }
  if (!obj.data || typeof obj.data !== 'object') {
    throw new Error('Backup file is missing its data section.');
  }

  const rawData = obj.data as Record<string, unknown>;
  const warnings: string[] = [];

  // Check integrity against raw data BEFORE normalization
  let checksumStatus: ParsedBackupResult['checksumStatus'] = 'unavailable';
  const storedChecksum = typeof obj.checksum === 'string' ? obj.checksum : '';
  if (storedChecksum) {
    const computed = await computeChecksum(rawData as unknown as BackupDataBundle);
    if (!computed) {
      checksumStatus = 'unavailable';
    } else if (computed === storedChecksum) {
      checksumStatus = 'verified';
    } else {
      checksumStatus = 'mismatch';
      warnings.push(
        'File checksum does not match the original export — the file may have been edited manually.'
      );
    }
  }

  const filterList = <T>(
    key: BackupCollectionKey,
    normalizer: (item: unknown) => T | null
  ): T[] => {
    const arr = rawData[key];
    if (arr === undefined) return [];
    if (!Array.isArray(arr)) {
      warnings.push(`Collection "${key}" was not an array and was skipped.`);
      return [];
    }
    const out: T[] = [];
    let dropped = 0;
    for (const item of arr) {
      const normalized = normalizer(item);
      if (normalized) out.push(normalized);
      else dropped++;
    }
    if (dropped > 0) {
      warnings.push(`${dropped} invalid record(s) in "${key}" were skipped during validation.`);
    }
    return out;
  };

  const data: BackupDataBundle = {
    schedules: filterList('schedules', normalizeScheduleItem),
    scheduleHistory: filterList('scheduleHistory', normalizeHistoryItem),
    subjects: filterList('subjects', normalizeSubjectItem),
    customLecturers: filterList('customLecturers', normalizeCustomLecturerItem),
    customClassrooms: filterList('customClassrooms', normalizeCustomClassroomItem),
    classroomSettings: filterList('classroomSettings', normalizeClassroomSettingItem),
  };

  // Deduplicate by ID (keep last)
  const dedupe = <T extends { id: string }>(arr: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of arr) {
      if (ID_RE.test(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  };

  const cleanedData: BackupDataBundle = {
    schedules: dedupe(data.schedules),
    scheduleHistory: dedupe(data.scheduleHistory),
    subjects: dedupe(data.subjects),
    customLecturers: dedupe(data.customLecturers),
    customClassrooms: dedupe(data.customClassrooms),
    classroomSettings: dedupe(data.classroomSettings),
  };

  const counts = computeCounts(cleanedData);

  return {
    payload: {
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      exportedBy: typeof obj.exportedBy === 'string' ? obj.exportedBy : 'Unknown',
      checksum: storedChecksum,
      counts,
      data: cleanedData,
    },
    checksumStatus,
    warnings,
    fileName: file.name,
    fileSizeBytes: file.size,
  };
}

export function computeRestoreDiff(
  live: BackupDataBundle,
  backup: BackupDataBundle,
  mode: RestoreMode,
  selectedCollections: BackupCollectionKey[]
): RestoreDiffItem[] {
  const selected = new Set(selectedCollections);
  return BACKUP_COLLECTIONS.map(({ key, label }) => {
    const liveArr = live[key] as Array<{ id: string }>;
    const backArr = backup[key] as Array<{ id: string }>;
    const liveIds = new Set(liveArr.map((x) => x.id));
    const backIds = new Set(backArr.map((x) => x.id));

    if (!selected.has(key)) {
      return {
        key,
        label,
        currentCount: liveArr.length,
        backupCount: backArr.length,
        toCreate: 0,
        toUpdate: 0,
        toSkip: backArr.length,
        toDelete: 0,
      };
    }

    let toCreate = 0;
    let toUpdate = 0;
    let toSkip = 0;
    let toDelete = 0;

    if (key === 'scheduleHistory') {
      const validScheduleIds = new Set<string>();
      if (mode === 'replace' && selected.has('schedules')) {
        for (const s of backup.schedules) validScheduleIds.add(s.id);
      } else {
        for (const s of live.schedules) validScheduleIds.add(s.id);
        if (selected.has('schedules')) {
          for (const s of backup.schedules) validScheduleIds.add(s.id);
        }
      }

      for (const h of backup.scheduleHistory) {
        if (liveIds.has(h.id)) toSkip++;
        else if (!validScheduleIds.has(h.scheduleId)) toSkip++;
        else toCreate++;
      }
      if (mode === 'replace') {
        for (const id of liveIds) {
          if (!backIds.has(id)) toDelete++;
        }
      }
    } else {
      for (const item of backArr) {
        if (liveIds.has(item.id)) toUpdate++;
        else toCreate++;
      }
      if (mode === 'replace') {
        for (const id of liveIds) {
          if (!backIds.has(id)) toDelete++;
        }
      }
    }

    return {
      key,
      label,
      currentCount: liveArr.length,
      backupCount: backArr.length,
      toCreate,
      toUpdate,
      toSkip,
      toDelete,
    };
  });
}

function buildScheduleCreatePayload(
  adminUid: string,
  item: Omit<ScheduleDoc, 'createdAt' | 'updatedAt'>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: adminUid,
    scheduleDate: item.scheduleDate,
    scheduleMonth: item.scheduleMonth,
    scheduleYear: item.scheduleYear,
    weekNumber: item.weekNumber,
    dayName: item.dayName,
    timeSlotIds: item.timeSlotIds.slice(0, 12),
    startTime: item.startTime,
    endTime: item.endTime,
    totalHours: item.totalHours,
    lecturerId: item.lecturerId,
    lecturerName: item.lecturerName,
    coLecturerId: item.coLecturerId,
    coLecturerName: item.coLecturerName,
    department: item.department,
    subjectId: item.subjectId,
    subjectLabel: item.subjectLabel,
    batchName: item.batchName,
    classroomId: item.classroomId,
    classroomName: item.classroomName,
    enrolledStudents: item.enrolledStudents,
    hallCapacity: item.hallCapacity,
    classType: item.classType,
    status: item.status,
    notes: item.notes,
    seriesId: item.seriesId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (item.originalClassroomId !== undefined) {
    payload.originalClassroomId = item.originalClassroomId;
  }
  if (item.originalClassroomName !== undefined) {
    payload.originalClassroomName = item.originalClassroomName;
  }
  if (item.roomChangeType !== undefined) {
    payload.roomChangeType = item.roomChangeType;
  }
  return payload;
}

function buildScheduleUpdatePayload(
  item: Omit<ScheduleDoc, 'createdAt' | 'updatedAt'>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    scheduleDate: item.scheduleDate,
    scheduleMonth: item.scheduleMonth,
    scheduleYear: item.scheduleYear,
    weekNumber: item.weekNumber,
    dayName: item.dayName,
    timeSlotIds: item.timeSlotIds.slice(0, 12),
    startTime: item.startTime,
    endTime: item.endTime,
    totalHours: item.totalHours,
    lecturerId: item.lecturerId,
    lecturerName: item.lecturerName,
    coLecturerId: item.coLecturerId,
    coLecturerName: item.coLecturerName,
    department: item.department,
    subjectId: item.subjectId,
    subjectLabel: item.subjectLabel,
    batchName: item.batchName,
    classroomId: item.classroomId,
    classroomName: item.classroomName,
    enrolledStudents: item.enrolledStudents,
    hallCapacity: item.hallCapacity,
    classType: item.classType,
    status: item.status,
    notes: item.notes,
    seriesId: item.seriesId,
    updatedAt: serverTimestamp(),
  };
  if (item.originalClassroomId !== undefined) {
    payload.originalClassroomId = item.originalClassroomId;
  }
  if (item.originalClassroomName !== undefined) {
    payload.originalClassroomName = item.originalClassroomName;
  }
  if (item.roomChangeType !== undefined) {
    payload.roomChangeType = item.roomChangeType;
  }
  return payload;
}

export async function executeRestoreFromBackup(params: {
  adminUid: string;
  backup: BackupDataBundle;
  mode: RestoreMode;
  selectedCollections: BackupCollectionKey[];
  onProgress?: (progress: RestoreProgress) => void;
}): Promise<RestoreSummary> {
  const { adminUid, backup, mode, selectedCollections, onProgress } = params;
  const selected = new Set(selectedCollections);

  onProgress?.({
    phase: 'Reading current live database snapshot...',
    completedOps: 0,
    totalOps: 1,
    percent: 4,
  });

  const live = await fetchFullLiveSnapshot();

  const perCollection: RestoreSummary['perCollection'] = {
    schedules: { created: 0, updated: 0, skipped: 0, deleted: 0 },
    scheduleHistory: { created: 0, updated: 0, skipped: 0, deleted: 0 },
    subjects: { created: 0, updated: 0, skipped: 0, deleted: 0 },
    customLecturers: { created: 0, updated: 0, skipped: 0, deleted: 0 },
    customClassrooms: { created: 0, updated: 0, skipped: 0, deleted: 0 },
    classroomSettings: { created: 0, updated: 0, skipped: 0, deleted: 0 },
  };

  let activeBatch = writeBatch(db);
  let activeOps = 0;

  // Estimate total ops for progress bar
  const diff = computeRestoreDiff(live, backup, mode, selectedCollections);
  const totalOps = Math.max(
    1,
    diff.reduce((sum, d) => sum + d.toCreate + d.toUpdate + d.toDelete, 0)
  );
  let completedOps = 0;

  const pushProgress = (phase: string) => {
    const percent = Math.min(99, Math.round((completedOps / totalOps) * 95) + 4);
    onProgress?.({ phase, completedOps, totalOps, percent });
  };

  const enqueue = async (phase: string, apply: (b: ReturnType<typeof writeBatch>) => void) => {
    if (activeOps >= MAX_OPS_PER_BATCH) {
      await activeBatch.commit();
      activeBatch = writeBatch(db);
      activeOps = 0;
    }
    apply(activeBatch);
    activeOps++;
    completedOps++;
    if (completedOps % 20 === 0 || completedOps === totalOps) {
      pushProgress(phase);
    }
  };

  const flushBatch = async (phase: string) => {
    if (activeOps > 0) {
      await activeBatch.commit();
      activeBatch = writeBatch(db);
      activeOps = 0;
    }
    pushProgress(phase);
  };

  try {
    // 1. Subjects
    if (selected.has('subjects')) {
      const liveMap = new Map(live.subjects.map((d) => [d.id, d]));
      for (const item of backup.subjects) {
        const ref = doc(db, 'subjects', item.id);
        if (liveMap.has(item.id)) {
          await enqueue('Restoring modules & subjects...', (b) =>
            b.update(ref, {
              subjectCode: item.subjectCode,
              subjectName: item.subjectName,
              department: item.department,
              updatedAt: serverTimestamp(),
            })
          );
          perCollection.subjects.updated++;
        } else {
          await enqueue('Restoring modules & subjects...', (b) =>
            b.set(ref, {
              ownerId: adminUid,
              subjectCode: item.subjectCode,
              subjectName: item.subjectName,
              department: item.department,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          perCollection.subjects.created++;
        }
      }
      await flushBatch('Modules & subjects restored.');
    }

    // 2. Custom Lecturers
    if (selected.has('customLecturers')) {
      const liveMap = new Map(live.customLecturers.map((d) => [d.id, d]));
      for (const item of backup.customLecturers) {
        const ref = doc(db, 'customLecturers', item.id);
        const existing = liveMap.get(item.id);
        if (existing && existing.lecturerCode === item.lecturerCode) {
          await enqueue('Restoring custom lecturers...', (b) =>
            b.update(ref, {
              name: item.name,
              department: item.department,
              designation: item.designation,
              rank: item.rank,
              facultyType: item.facultyType,
              normHours: item.normHours,
              updatedAt: serverTimestamp(),
            })
          );
          perCollection.customLecturers.updated++;
        } else {
          if (existing) {
            await enqueue('Replacing lecturer with changed code...', (b) => b.delete(ref));
            await flushBatch('Preparing lecturer slot...');
          }
          await enqueue('Restoring custom lecturers...', (b) =>
            b.set(ref, {
              ownerId: adminUid,
              lecturerCode: item.lecturerCode,
              name: item.name,
              department: item.department,
              designation: item.designation,
              rank: item.rank,
              facultyType: item.facultyType,
              normHours: item.normHours,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          if (existing) perCollection.customLecturers.updated++;
          else perCollection.customLecturers.created++;
        }
      }
      await flushBatch('Custom lecturers restored.');
    }

    // 3. Custom Classrooms
    if (selected.has('customClassrooms')) {
      const liveMap = new Map(live.customClassrooms.map((d) => [d.id, d]));
      for (const item of backup.customClassrooms) {
        const ref = doc(db, 'customClassrooms', item.id);
        const existing = liveMap.get(item.id);
        if (existing && existing.facilityId === item.facilityId) {
          await enqueue('Restoring custom lecture halls...', (b) =>
            b.update(ref, {
              name: item.name,
              category: item.category,
              capacity: item.capacity,
              status: item.status,
              equipmentNote: item.equipmentNote,
              updatedAt: serverTimestamp(),
            })
          );
          perCollection.customClassrooms.updated++;
        } else {
          if (existing) {
            await enqueue('Replacing hall with changed facility ID...', (b) => b.delete(ref));
            await flushBatch('Preparing hall slot...');
          }
          await enqueue('Restoring custom lecture halls...', (b) =>
            b.set(ref, {
              ownerId: adminUid,
              facilityId: item.facilityId,
              name: item.name,
              category: item.category,
              capacity: item.capacity,
              status: item.status,
              equipmentNote: item.equipmentNote,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          if (existing) perCollection.customClassrooms.updated++;
          else perCollection.customClassrooms.created++;
        }
      }
      await flushBatch('Custom lecture halls restored.');
    }

    // 4. Classroom Settings
    if (selected.has('classroomSettings')) {
      const liveMap = new Map(live.classroomSettings.map((d) => [d.id, d]));
      for (const item of backup.classroomSettings) {
        const ref = doc(db, 'classroomSettings', item.id);
        const existing = liveMap.get(item.id);
        if (existing && existing.facilityId === item.facilityId) {
          await enqueue('Restoring hall settings...', (b) =>
            b.update(ref, {
              capacity: item.capacity,
              status: item.status,
              equipmentNote: item.equipmentNote,
              updatedAt: serverTimestamp(),
            })
          );
          perCollection.classroomSettings.updated++;
        } else {
          if (existing) {
            await enqueue('Replacing hall setting...', (b) => b.delete(ref));
            await flushBatch('Preparing hall setting slot...');
          }
          await enqueue('Restoring hall settings...', (b) =>
            b.set(ref, {
              ownerId: adminUid,
              facilityId: item.facilityId,
              capacity: item.capacity,
              status: item.status,
              equipmentNote: item.equipmentNote,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          if (existing) perCollection.classroomSettings.updated++;
          else perCollection.classroomSettings.created++;
        }
      }
      await flushBatch('Hall settings restored.');
    }

    // 5. Schedules (MUST complete before scheduleHistory create so exists() rule passes)
    const availableScheduleIds = new Set<string>(live.schedules.map((s) => s.id));
    if (selected.has('schedules')) {
      const liveMap = new Map(live.schedules.map((d) => [d.id, d]));
      for (const item of backup.schedules) {
        const ref = doc(db, 'schedules', item.id);
        if (liveMap.has(item.id)) {
          await enqueue('Restoring class schedules...', (b) =>
            b.update(ref, buildScheduleUpdatePayload(item))
          );
          perCollection.schedules.updated++;
        } else {
          await enqueue('Restoring class schedules...', (b) =>
            b.set(ref, buildScheduleCreatePayload(adminUid, item))
          );
          perCollection.schedules.created++;
        }
        availableScheduleIds.add(item.id);
      }
      await flushBatch('Class schedules restored.');
    }

    // 6. Schedule History (immutable — delete removed in replace mode, create missing only)
    if (selected.has('scheduleHistory')) {
      const liveIds = new Set(live.scheduleHistory.map((d) => d.id));
      const backupIds = new Set(backup.scheduleHistory.map((d) => d.id));
      const backupScheduleIds = new Set(backup.schedules.map((s) => s.id));

      if (mode === 'replace') {
        for (const old of live.scheduleHistory) {
          if (!backupIds.has(old.id)) {
            await enqueue('Clearing removed history entries...', (b) =>
              b.delete(doc(db, 'scheduleHistory', old.id))
            );
            perCollection.scheduleHistory.deleted++;
          }
        }
        await flushBatch('Old history entries cleared.');
      }

      for (const item of backup.scheduleHistory) {
        if (liveIds.has(item.id)) {
          perCollection.scheduleHistory.skipped++;
          continue;
        }
        const parentExists =
          mode === 'replace' && selected.has('schedules')
            ? backupScheduleIds.has(item.scheduleId)
            : availableScheduleIds.has(item.scheduleId);
        if (!parentExists) {
          perCollection.scheduleHistory.skipped++;
          continue;
        }
        await enqueue('Restoring reschedule history...', (b) =>
          b.set(doc(db, 'scheduleHistory', item.id), {
            ownerId: adminUid,
            scheduleId: item.scheduleId,
            originalDate: item.originalDate,
            originalTimeRange: item.originalTimeRange,
            newDate: item.newDate,
            newTimeRange: item.newTimeRange,
            reason: item.reason,
            changedAt: serverTimestamp(),
          })
        );
        perCollection.scheduleHistory.created++;
      }
      await flushBatch('Reschedule history restored.');
    }

    // 7. In Full Replace mode, remove extra docs from mutable collections
    if (mode === 'replace') {
      const removeExtras = async (
        col: Exclude<BackupCollectionKey, 'scheduleHistory'>,
        liveArr: Array<{ id: string }>,
        backArr: Array<{ id: string }>,
        label: string
      ) => {
        if (!selected.has(col)) return;
        const backIds = new Set(backArr.map((x) => x.id));
        for (const existing of liveArr) {
          if (!backIds.has(existing.id)) {
            await enqueue(`Removing old ${label}...`, (b) =>
              b.delete(doc(db, col, existing.id))
            );
            perCollection[col].deleted++;
          }
        }
        await flushBatch(`Cleaned up ${label}.`);
      };

      await removeExtras('schedules', live.schedules, backup.schedules, 'schedules');
      await removeExtras('subjects', live.subjects, backup.subjects, 'subjects');
      await removeExtras(
        'customLecturers',
        live.customLecturers,
        backup.customLecturers,
        'custom lecturers'
      );
      await removeExtras(
        'customClassrooms',
        live.customClassrooms,
        backup.customClassrooms,
        'custom halls'
      );
      await removeExtras(
        'classroomSettings',
        live.classroomSettings,
        backup.classroomSettings,
        'hall settings'
      );
    }

    onProgress?.({
      phase: 'Restore complete!',
      completedOps: totalOps,
      totalOps,
      percent: 100,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'backupRestore');
  }

  const vals = Object.values(perCollection);
  return {
    mode,
    created: vals.reduce((s, v) => s + v.created, 0),
    updated: vals.reduce((s, v) => s + v.updated, 0),
    skipped: vals.reduce((s, v) => s + v.skipped, 0),
    deleted: vals.reduce((s, v) => s + v.deleted, 0),
    perCollection,
  };
}
