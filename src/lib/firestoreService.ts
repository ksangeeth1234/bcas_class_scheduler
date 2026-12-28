import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { BCAS_CLASSROOMS_BASE, BCAS_LECTURERS } from '../data/bcasDirectory';
import {
  AutoSchedulePlacement,
  Classroom,
  ClassroomSettingDoc,
  CustomClassroomDoc,
  CustomLecturerDoc,
  FacultyType,
  HallStatus,
  Lecturer,
  OperationType,
  ScheduleDoc,
  ScheduleFormPayload,
  ScheduleHistoryDoc,
  SubjectDoc,
  UserRole,
  UserRoleDoc,
} from '../types';
import { db, handleFirestoreError, isAdminEmail } from './firebase';
import {
  getDayName,
  getSlotWindow,
  offsetWeeks,
  parseLocalDate,
  weekOfMonth,
} from './schedulerEngine';

const SCHEDULES_COL = 'schedules';
const SUBJECTS_COL = 'subjects';
const CLASSROOM_SETTINGS_COL = 'classroomSettings';
const CUSTOM_LECTURERS_COL = 'customLecturers';
const CUSTOM_CLASSROOMS_COL = 'customClassrooms';
const HISTORY_COL = 'scheduleHistory';
const USER_ROLES_COL = 'userRoles';

export interface ResolvedUserAccess {
  role: UserRole;
  canEdit: boolean;
  canViewAll: boolean;
  isOwnerAdmin: boolean;
}

export async function resolveUserAccess(
  uid: string,
  email?: string | null,
  emailVerified?: boolean
): Promise<ResolvedUserAccess> {
  if (isAdminEmail(email, emailVerified)) {
    return { role: 'admin', canEdit: true, canViewAll: true, isOwnerAdmin: true };
  }
  try {
    const snap = await getDoc(doc(db, USER_ROLES_COL, uid));
    if (snap.exists()) {
      const data = snap.data() as Omit<UserRoleDoc, 'id'>;
      if (data.role === 'admin') {
        return { role: 'admin', canEdit: true, canViewAll: true, isOwnerAdmin: false };
      }
      if (data.role === 'viewer') {
        return { role: 'viewer', canEdit: false, canViewAll: true, isOwnerAdmin: false };
      }
    }
  } catch (err) {
    console.warn('Role lookup fallback:', err);
  }
  return {
    role: emailVerified ? 'admin' : 'viewer',
    canEdit: Boolean(emailVerified),
    canViewAll: false,
    isOwnerAdmin: false,
  };
}

export async function listUserRoles(): Promise<UserRoleDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, USER_ROLES_COL), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<UserRoleDoc, 'id'>) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, USER_ROLES_COL);
  }
}

export async function assignUserRole(params: {
  adminUid: string;
  targetUid: string;
  username?: string;
  label: string;
  role: UserRole;
}): Promise<void> {
  const { adminUid, targetUid, username, label, role } = params;
  const cleanUid = safeIdStr(targetUid, 128);
  const cleanUsername = (username ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._@-]/g, '')
    .slice(0, 64);
  const cleanLabel = clamp(label, 120);
  const ref = doc(db, USER_ROLES_COL, cleanUid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        label: cleanLabel,
        role,
        assignedBy: safeIdStr(adminUid, 128),
        updatedAt: serverTimestamp(),
      };
      if (cleanUsername) updatePayload.username = cleanUsername;
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, {
        uid: cleanUid,
        username: cleanUsername,
        label: cleanLabel,
        role,
        assignedBy: safeIdStr(adminUid, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${USER_ROLES_COL}/${cleanUid}`);
  }
}

export async function deleteUserRole(targetUid: string): Promise<void> {
  const cleanUid = safeIdStr(targetUid, 128);
  try {
    await deleteDoc(doc(db, USER_ROLES_COL, cleanUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${USER_ROLES_COL}/${cleanUid}`);
  }
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clamp(str: string, maxLen: number): string {
  return (str ?? '').trim().slice(0, maxLen);
}

function safeIdStr(str: string, maxLen: number): string {
  return (str ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
}

export function mergeLecturersWithCustom(customDocs: CustomLecturerDoc[]): Lecturer[] {
  const custom: Lecturer[] = customDocs.map((c) => ({
    id: c.lecturerCode,
    name: c.name,
    department: c.department,
    designation: c.designation,
    rank: c.rank,
    facultyType: c.facultyType,
    normHours: c.normHours,
    status: 'Active',
    email: 'Custom Faculty',
    isCustom: true,
  }));
  return [...BCAS_LECTURERS, ...custom];
}

export function mergeClassroomsWithAll(
  settings: ClassroomSettingDoc[],
  customRooms: CustomClassroomDoc[]
): Classroom[] {
  const byFacility = new Map<string, ClassroomSettingDoc>();
  for (const s of settings) {
    byFacility.set(s.facilityId, s);
  }
  const baseMerged: Classroom[] = BCAS_CLASSROOMS_BASE.map((base) => {
    const custom = byFacility.get(base.facilityId);
    return {
      ...base,
      capacity: custom ? custom.capacity : base.defaultCapacity,
      status: custom ? custom.status : 'Active',
      equipmentNote: custom ? custom.equipmentNote : '',
      hasCustomSetting: Boolean(custom),
      isCustom: false,
    };
  });
  const addedMerged: Classroom[] = customRooms.map((r) => {
    const override = byFacility.get(r.facilityId);
    return {
      facilityId: r.facilityId,
      name: r.name,
      category: r.category,
      defaultCapacity: r.capacity,
      capacityIsSpecified: true,
      isVirtual: r.category === 'Virtual / Remote Work',
      capacity: override ? override.capacity : r.capacity,
      status: override ? override.status : r.status,
      equipmentNote: override ? override.equipmentNote : r.equipmentNote,
      hasCustomSetting: Boolean(override),
      isCustom: true,
    };
  });
  return [...baseMerged, ...addedMerged];
}

export async function fetchAllCampusData(
  uid: string,
  email?: string | null,
  emailVerified?: boolean,
  canViewAllOverride?: boolean
) {
  const canViewAll = canViewAllOverride ?? isAdminEmail(email, emailVerified);
  const scope = (colName: string, cap: number) =>
    canViewAll
      ? query(collection(db, colName), limit(cap))
      : query(collection(db, colName), where('ownerId', '==', uid), limit(cap));

  let schedules: ScheduleDoc[] = [];
  let subjects: SubjectDoc[] = [];
  let roomSettings: ClassroomSettingDoc[] = [];
  let customLecturers: CustomLecturerDoc[] = [];
  let customClassrooms: CustomClassroomDoc[] = [];
  let history: ScheduleHistoryDoc[] = [];

  try {
    const [sSnap, subSnap, rSnap, lSnap, crSnap, hSnap] = await Promise.all([
      getDocs(scope(SCHEDULES_COL, 5000)),
      getDocs(scope(SUBJECTS_COL, 1000)),
      getDocs(scope(CLASSROOM_SETTINGS_COL, 300)),
      getDocs(scope(CUSTOM_LECTURERS_COL, 500)),
      getDocs(scope(CUSTOM_CLASSROOMS_COL, 300)),
      getDocs(scope(HISTORY_COL, 1000)),
    ]);
    schedules = sSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduleDoc, 'id'>) }))
      .sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate) || a.startTime.localeCompare(b.startTime));
    subjects = subSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SubjectDoc, 'id'>) }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
    roomSettings = rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClassroomSettingDoc, 'id'>) }));
    customLecturers = lSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomLecturerDoc, 'id'>) }));
    customClassrooms = crSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomClassroomDoc, 'id'>) }));
    history = hSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduleHistoryDoc, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'campusData');
  }

  return { schedules, subjects, roomSettings, customLecturers, customClassrooms, history };
}

export async function createCustomLecturer(params: {
  uid: string;
  name: string;
  department: string;
  designation: string;
  facultyType: FacultyType;
  lecturerCode?: string;
}): Promise<Lecturer> {
  const { uid, name, department, designation, facultyType, lecturerCode } = params;
  const cleanName = clamp(name, 120);
  const cleanCode =
    safeIdStr((lecturerCode ?? '').toUpperCase(), 40) ||
    `NEW${Date.now().toString(36).slice(-5).toUpperCase()}`;

  const rankMap: Record<string, number> = {
    HOD: 1,
    'Deputy HOD': 2,
    Professor: 3,
    'Senior Lecturer Cum Coordinator': 4,
    'Lecturer Cum Coordinator': 5,
    'Assistant Lecturer Cum Coordinator': 6,
    'Internal Lecturer': 7,
    'Internal Assistant Lecturer': 8,
    'Visiting Lecturer': 9,
  };
  const rank = facultyType === 'Visiting' ? 9 : rankMap[designation] ?? 7;
  const normHours = rank <= 3 ? 48 : rank <= 6 ? 64 : 80;
  const docId = makeSafeId('lec');

  try {
    await setDoc(doc(db, CUSTOM_LECTURERS_COL, docId), {
      ownerId: uid,
      lecturerCode: cleanCode,
      name: cleanName,
      department: clamp(department, 80),
      designation: clamp(designation, 80),
      rank,
      facultyType,
      normHours,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${CUSTOM_LECTURERS_COL}/${docId}`);
  }

  return {
    id: cleanCode,
    name: cleanName,
    department: clamp(department, 80),
    designation: clamp(designation, 80),
    rank,
    facultyType,
    normHours,
    status: 'Active',
    email: 'Custom Faculty',
    isCustom: true,
  };
}

export async function createCustomClassroom(params: {
  uid: string;
  name: string;
  category: string;
  capacity: number;
  equipmentNote?: string;
}): Promise<Classroom> {
  const { uid, name, category, capacity, equipmentNote } = params;
  const facilityId = `CRX-${Date.now().toString(36).slice(-5).toUpperCase()}`;
  const cleanName = clamp(name, 120);
  const cleanCat = clamp(category, 80);
  const safeCap = Math.max(0, Math.min(1000, Math.round(capacity)));
  const safeNote = clamp(equipmentNote ?? '', 200);
  const docId = makeSafeId('room');

  try {
    await setDoc(doc(db, CUSTOM_CLASSROOMS_COL, docId), {
      ownerId: uid,
      facilityId,
      name: cleanName,
      category: cleanCat,
      capacity: safeCap,
      status: 'Active',
      equipmentNote: safeNote,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${CUSTOM_CLASSROOMS_COL}/${docId}`);
  }

  return {
    facilityId,
    name: cleanName,
    category: cleanCat,
    defaultCapacity: safeCap,
    capacityIsSpecified: true,
    isVirtual: cleanCat === 'Virtual / Remote Work',
    capacity: safeCap,
    status: 'Active',
    equipmentNote: safeNote,
    hasCustomSetting: false,
    isCustom: true,
  };
}

export async function createOrSaveSubject(
  uid: string,
  subjectName: string,
  department: string,
  customCode?: string
): Promise<SubjectDoc> {
  const cleanName = clamp(subjectName, 140);
  const rawCode =
    customCode?.trim() ||
    cleanName
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .replace(/\s+/g, '')
      .toUpperCase()
      .slice(0, 8) ||
    'MOD';
  const cleanCode = clamp(rawCode, 24).replace(/[^a-zA-Z0-9_\-\s]/g, '') || 'MOD';
  const id = makeSafeId('sub');
  const payload = {
    ownerId: uid,
    subjectCode: cleanCode,
    subjectName: cleanName,
    department: clamp(department, 80),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, SUBJECTS_COL, id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${SUBJECTS_COL}/${id}`);
  }

  return {
    id,
    ownerId: uid,
    subjectCode: cleanCode,
    subjectName: cleanName,
    department: clamp(department, 80),
  };
}

function buildScheduleRecord(params: {
  uid: string;
  dateStr: string;
  payload: ScheduleFormPayload;
  lecturers: Lecturer[];
  classrooms: Classroom[];
  seriesId: string;
  subjectId: string;
  subjectLabel: string;
  statusOverride?: ScheduleDoc['status'];
}) {
  const { uid, dateStr, payload, lecturers, classrooms, seriesId, subjectId, subjectLabel, statusOverride } = params;
  const dt = parseLocalDate(dateStr);
  const { startTime, endTime, totalHours } = getSlotWindow(payload.timeSlotIds);
  const lec = lecturers.find((l) => l.id === payload.lecturerId);
  const coLec = payload.coLecturerId ? lecturers.find((l) => l.id === payload.coLecturerId) : undefined;
  const room = payload.classroomId ? classrooms.find((c) => c.facilityId === payload.classroomId) : undefined;

  return {
    ownerId: uid,
    scheduleDate: dateStr,
    scheduleMonth: dt.getMonth() + 1,
    scheduleYear: dt.getFullYear(),
    weekNumber: weekOfMonth(dateStr),
    dayName: getDayName(dateStr),
    timeSlotIds: payload.timeSlotIds.slice(0, 12),
    startTime,
    endTime,
    totalHours: Math.max(0.1, Math.min(16, totalHours)),
    lecturerId: safeIdStr(payload.lecturerId, 64),
    lecturerName: clamp(lec?.name ?? 'Lecturer', 120),
    coLecturerId: coLec ? safeIdStr(coLec.id, 64) : '',
    coLecturerName: coLec ? clamp(coLec.name, 120) : '',
    department: clamp(lec?.department ?? 'Unassigned', 80),
    subjectId: safeIdStr(subjectId, 128),
    subjectLabel: clamp(subjectLabel, 180),
    batchName: clamp(payload.batchName, 80),
    classroomId: room ? safeIdStr(room.facilityId, 64) : '',
    classroomName: room ? clamp(room.name, 120) : payload.classType === 'Online' ? 'Online Session' : '',
    enrolledStudents: Math.max(0, Math.min(1000, Number(payload.enrolledStudents) || 0)),
    hallCapacity: room ? Math.max(0, Math.min(1000, room.capacity)) : payload.classType === 'Online' ? 200 : 0,
    classType: payload.classType,
    status: statusOverride ?? payload.status,
    notes: clamp(payload.notes, 500),
    seriesId: safeIdStr(seriesId, 80),
  };
}

export async function saveScheduleWithRecurrence(params: {
  uid: string;
  payload: ScheduleFormPayload;
  existingSchedules: ScheduleDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
}): Promise<{ createdCount: number; skippedCount: number; updated: boolean }> {
  const { uid, payload, existingSchedules, lecturers, classrooms } = params;
  const futureWeeks =
    payload.repeatWeekly && (payload.direction === 'future' || payload.direction === 'both')
      ? Math.max(0, Math.min(52, payload.futureWeeks ?? 0))
      : 0;
  const previousWeeks =
    payload.repeatWeekly && (payload.direction === 'prev' || payload.direction === 'both')
      ? Math.max(0, Math.min(52, payload.previousWeeks ?? 0))
      : 0;

  let subjectId = payload.subjectId;
  let subjectLabel = payload.subjectLabel;

  if (!subjectId && payload.newSubjectName && payload.newSubjectName.trim()) {
    const lec = lecturers.find((l) => l.id === payload.lecturerId);
    const savedSub = await createOrSaveSubject(uid, payload.newSubjectName, lec?.department ?? 'Unassigned');
    subjectId = savedSub.id;
    subjectLabel = `${savedSub.subjectCode} - ${savedSub.subjectName}`;
  }

  const seriesId = futureWeeks > 0 || previousWeeks > 0 ? makeSafeId('ser') : '';
  const isDuplicateOrConflict = (dateStr: string, excludeId?: string) => {
    const { startTime, endTime } = getSlotWindow(payload.timeSlotIds);
    return existingSchedules.some((s) => {
      if (s.id === excludeId) return false;
      if (s.scheduleDate !== dateStr) return false;
      if (s.status === 'Cancelled' || s.status === 'Rescheduled') return false;
      const overlap = s.startTime < endTime && s.endTime > startTime;
      if (!overlap) return false;
      if (s.lecturerId === payload.lecturerId || s.coLecturerId === payload.lecturerId) return true;
      if (payload.coLecturerId && (s.lecturerId === payload.coLecturerId || s.coLecturerId === payload.coLecturerId)) return true;
      if (payload.classroomId && s.classroomId === payload.classroomId) return true;
      return false;
    });
  };

  let batch = writeBatch(db);
  let ops = 0;
  let createdCount = 0;
  let skippedCount = 0;
  let updated = false;

  const commitIfNeeded = async () => {
    if (ops >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      ops = 0;
    }
  };

  try {
    if (payload.id) {
      const existingDoc = existingSchedules.find((s) => s.id === payload.id);
      const record = buildScheduleRecord({
        uid,
        dateStr: payload.scheduleDate,
        payload,
        lecturers,
        classrooms,
        seriesId: seriesId || existingDoc?.seriesId || '',
        subjectId,
        subjectLabel,
      });
      const { ownerId: _o, ...mutableFields } = record;
      await updateDoc(doc(db, SCHEDULES_COL, payload.id), {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
      updated = true;
    } else {
      const id = makeSafeId('sch');
      const record = buildScheduleRecord({
        uid,
        dateStr: payload.scheduleDate,
        payload,
        lecturers,
        classrooms,
        seriesId,
        subjectId,
        subjectLabel,
      });
      batch.set(doc(db, SCHEDULES_COL, id), {
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
      createdCount++;
    }

    const extraDates: string[] = [];
    for (let w = 1; w <= futureWeeks; w++) extraDates.push(offsetWeeks(payload.scheduleDate, w));
    for (let w = 1; w <= previousWeeks; w++) extraDates.push(offsetWeeks(payload.scheduleDate, -w));

    for (const dateStr of extraDates) {
      if (isDuplicateOrConflict(dateStr, payload.id)) {
        skippedCount++;
        continue;
      }
      await commitIfNeeded();
      const id = makeSafeId('sch');
      const record = buildScheduleRecord({
        uid,
        dateStr,
        payload,
        lecturers,
        classrooms,
        seriesId,
        subjectId,
        subjectLabel,
        statusOverride: 'Scheduled',
      });
      batch.set(doc(db, SCHEDULES_COL, id), {
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
      createdCount++;
    }

    if (ops > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, payload.id ? OperationType.UPDATE : OperationType.CREATE, SCHEDULES_COL);
  }

  return { createdCount, skippedCount, updated };
}

export async function relocateScheduleHall(params: {
  uid: string;
  target: ScheduleDoc;
  newClassroom: Classroom;
  scope: 'temporary' | 'permanent';
  reason: string;
  allSchedules: ScheduleDoc[];
}): Promise<number> {
  const { uid, target, newClassroom, scope, reason, allSchedules } = params;
  const affected: ScheduleDoc[] = [target];

  if (scope === 'permanent' && target.seriesId) {
    for (const s of allSchedules) {
      if (
        s.id !== target.id &&
        s.seriesId === target.seriesId &&
        s.scheduleDate >= target.scheduleDate &&
        s.status === 'Scheduled'
      ) {
        affected.push(s);
      }
    }
  }

  const batch = writeBatch(db);
  try {
    for (const s of affected) {
      const origRoomId = s.originalClassroomId || s.classroomId;
      const origRoomName = s.originalClassroomName || s.classroomName;
      batch.update(doc(db, SCHEDULES_COL, s.id), {
        classroomId: safeIdStr(newClassroom.facilityId, 64),
        classroomName: clamp(newClassroom.name, 120),
        hallCapacity: Math.max(0, Math.min(1000, newClassroom.capacity)),
        originalClassroomId: safeIdStr(origRoomId, 64),
        originalClassroomName: clamp(origRoomName, 120),
        roomChangeType: scope,
        updatedAt: serverTimestamp(),
      });
    }

    const historyId = makeSafeId('his');
    batch.set(doc(db, HISTORY_COL, historyId), {
      ownerId: uid,
      scheduleId: target.id,
      originalDate: target.scheduleDate,
      originalTimeRange: `${target.startTime}–${target.endTime}`,
      newDate: target.scheduleDate,
      newTimeRange: `${target.startTime}–${target.endTime}`,
      reason: clamp(
        `Hall changed (${scope === 'temporary' ? 'This day only' : 'Permanent'}): ${target.classroomName || 'Unassigned'} → ${newClassroom.name}${reason ? ` · ${reason}` : ''}`,
        400
      ),
      changedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${SCHEDULES_COL}/${target.id}`);
  }

  return affected.length;
}

export async function rescheduleWithHistory(params: {
  uid: string;
  original: ScheduleDoc;
  newDate: string;
  newTimeSlotIds: string[];
  newClassroomId: string;
  reason: string;
  notes: string;
  classrooms: Classroom[];
}): Promise<void> {
  const { uid, original, newDate, newTimeSlotIds, newClassroomId, reason, notes, classrooms } = params;
  const dt = parseLocalDate(newDate);
  const { startTime, endTime, totalHours } = getSlotWindow(newTimeSlotIds);
  const room = newClassroomId ? classrooms.find((c) => c.facilityId === newClassroomId) : undefined;
  const historyId = makeSafeId('his');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, SCHEDULES_COL, original.id), {
      scheduleDate: newDate,
      scheduleMonth: dt.getMonth() + 1,
      scheduleYear: dt.getFullYear(),
      weekNumber: weekOfMonth(newDate),
      dayName: getDayName(newDate),
      timeSlotIds: newTimeSlotIds.slice(0, 12),
      startTime,
      endTime,
      totalHours: Math.max(0.1, Math.min(16, totalHours)),
      classroomId: room ? safeIdStr(room.facilityId, 64) : original.classroomId,
      classroomName: room ? clamp(room.name, 120) : original.classroomName,
      hallCapacity: room ? room.capacity : original.hallCapacity,
      status: 'Scheduled',
      notes: clamp(notes, 500),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, HISTORY_COL, historyId), {
      ownerId: uid,
      scheduleId: original.id,
      originalDate: original.scheduleDate,
      originalTimeRange: `${original.startTime}–${original.endTime}`,
      newDate,
      newTimeRange: `${startTime}–${endTime}`,
      reason: clamp(reason, 400),
      changedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SCHEDULES_COL}/${original.id}`);
  }
}

export async function createRescheduledScheduleWithHistory(params: {
  uid: string;
  originalDate: string;
  originalTimeSlotIds: string[];
  newDate: string;
  newTimeSlotIds: string[];
  lecturerId: string;
  coLecturerId: string;
  subjectLabel: string;
  batchName: string;
  classroomId: string;
  enrolledStudents: number;
  classType: ScheduleDoc['classType'];
  notes: string;
  reason: string;
  lecturers: Lecturer[];
  classrooms: Classroom[];
}): Promise<string> {
  const {
    uid,
    originalDate,
    originalTimeSlotIds,
    newDate,
    newTimeSlotIds,
    lecturerId,
    coLecturerId,
    subjectLabel,
    batchName,
    classroomId,
    enrolledStudents,
    classType,
    notes,
    reason,
    lecturers,
    classrooms,
  } = params;

  const lec = lecturers.find((l) => l.id === lecturerId);
  if (!lec) throw new Error('Selected primary lecturer not found.');
  const coLec = coLecturerId ? lecturers.find((l) => l.id === coLecturerId) : undefined;
  const room = classroomId ? classrooms.find((c) => c.facilityId === classroomId) : undefined;

  const origWin = getSlotWindow(originalTimeSlotIds);
  const newWin = getSlotWindow(newTimeSlotIds);
  const dt = parseLocalDate(newDate);
  const scheduleId = makeSafeId('sch');
  const historyId = makeSafeId('his');

  try {
    // Write schedule FIRST so scheduleHistory create rule exists() check passes
    await setDoc(doc(db, SCHEDULES_COL, scheduleId), {
      ownerId: uid,
      scheduleDate: newDate,
      scheduleMonth: dt.getMonth() + 1,
      scheduleYear: dt.getFullYear(),
      weekNumber: weekOfMonth(newDate),
      dayName: getDayName(newDate),
      timeSlotIds: newTimeSlotIds.slice(0, 12),
      startTime: newWin.startTime,
      endTime: newWin.endTime,
      totalHours: Math.max(0.1, Math.min(16, newWin.totalHours)),
      lecturerId: safeIdStr(lec.id, 64),
      lecturerName: clamp(lec.name, 120),
      coLecturerId: coLec ? safeIdStr(coLec.id, 64) : '',
      coLecturerName: coLec ? clamp(coLec.name, 120) : '',
      department: clamp(lec.department, 80),
      subjectId: '',
      subjectLabel: clamp(subjectLabel, 180),
      batchName: clamp(batchName, 80),
      classroomId: room ? safeIdStr(room.facilityId, 64) : '',
      classroomName: room ? clamp(room.name, 120) : '',
      hallCapacity: room ? room.capacity : 0,
      enrolledStudents: Math.max(0, Math.min(1000, enrolledStudents)),
      classType,
      status: 'Scheduled',
      notes: clamp(notes, 500),
      seriesId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, HISTORY_COL, historyId), {
      ownerId: uid,
      scheduleId,
      originalDate,
      originalTimeRange: `${origWin.startTime}–${origWin.endTime}`,
      newDate,
      newTimeRange: `${newWin.startTime}–${newWin.endTime}`,
      reason: clamp(reason || 'Rescheduled during schedule entry', 400),
      changedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${SCHEDULES_COL}/${scheduleId}`);
  }

  return scheduleId;
}

export async function updateScheduleStatus(id: string, status: ScheduleDoc['status']): Promise<void> {
  try {
    await updateDoc(doc(db, SCHEDULES_COL, id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${SCHEDULES_COL}/${id}`);
  }
}

export async function updateScheduleSeats(params: {
  target: ScheduleDoc;
  allocatedSeats: number;
  applyToFutureSeries?: boolean;
  allSchedules?: ScheduleDoc[];
}): Promise<number> {
  const { target, allocatedSeats, applyToFutureSeries = false, allSchedules = [] } = params;
  const safeSeats = Math.max(0, Math.min(1000, Math.round(Number(allocatedSeats) || 0)));

  const affected: ScheduleDoc[] = [target];
  if (applyToFutureSeries && target.seriesId) {
    for (const s of allSchedules) {
      if (
        s.id !== target.id &&
        s.seriesId === target.seriesId &&
        s.scheduleDate >= target.scheduleDate &&
        s.status === 'Scheduled'
      ) {
        affected.push(s);
      }
    }
  }

  try {
    if (affected.length === 1) {
      await updateDoc(doc(db, SCHEDULES_COL, target.id), {
        enrolledStudents: safeSeats,
        updatedAt: serverTimestamp(),
      });
      return 1;
    }

    let batch = writeBatch(db);
    let ops = 0;
    for (const s of affected) {
      batch.update(doc(db, SCHEDULES_COL, s.id), {
        enrolledStudents: safeSeats,
        updatedAt: serverTimestamp(),
      });
      ops++;
      if (ops >= 450) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }
    if (ops > 0) {
      await batch.commit();
    }
    return affected.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${SCHEDULES_COL}/${target.id}`);
  }
  return 0;
}

export async function deleteSchedule(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, SCHEDULES_COL, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${SCHEDULES_COL}/${id}`);
  }
}

export async function deleteSchedulesBatch(ids: string[]): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  let batch = writeBatch(db);
  let ops = 0;
  let deleted = 0;

  try {
    for (const id of uniqueIds) {
      if (ops >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
      batch.delete(doc(db, SCHEDULES_COL, id));
      ops++;
      deleted++;
    }
    if (ops > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, SCHEDULES_COL);
  }
  return deleted;
}

export async function saveAutoSchedulePlacements(
  uid: string,
  placements: AutoSchedulePlacement[]
): Promise<number> {
  let batch = writeBatch(db);
  let ops = 0;
  let saved = 0;

  try {
    for (const p of placements) {
      if (ops >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
      const dt = parseLocalDate(p.scheduleDate);
      const id = makeSafeId('sch');
      batch.set(doc(db, SCHEDULES_COL, id), {
        ownerId: uid,
        scheduleDate: p.scheduleDate,
        scheduleMonth: dt.getMonth() + 1,
        scheduleYear: dt.getFullYear(),
        weekNumber: weekOfMonth(p.scheduleDate),
        dayName: p.dayName,
        timeSlotIds: p.timeSlotIds.slice(0, 12),
        startTime: p.startTime,
        endTime: p.endTime,
        totalHours: p.totalHours,
        lecturerId: safeIdStr(p.lecturerId, 64),
        lecturerName: clamp(p.lecturerName, 120),
        coLecturerId: safeIdStr(p.coLecturerId, 64),
        coLecturerName: clamp(p.coLecturerName, 120),
        department: clamp(p.department, 80),
        subjectId: '',
        subjectLabel: clamp(p.subjectLabel, 180),
        batchName: clamp(p.batchName, 80),
        classroomId: safeIdStr(p.classroomId, 64),
        classroomName: clamp(p.classroomName, 120),
        enrolledStudents: Math.max(0, Math.min(1000, p.enrolledStudents)),
        hallCapacity: Math.max(0, Math.min(1000, p.hallCapacity)),
        classType: p.classType,
        status: 'Scheduled',
        notes: clamp(p.notes, 500),
        seriesId: safeIdStr(p.seriesId, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
      saved++;
    }
    if (ops > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, SCHEDULES_COL);
  }

  return saved;
}

export async function saveClassroomSetting(params: {
  uid: string;
  facilityId: string;
  capacity: number;
  status: HallStatus;
  equipmentNote: string;
  existingDoc?: ClassroomSettingDoc;
}): Promise<void> {
  const { uid, facilityId, capacity, status, equipmentNote, existingDoc } = params;
  const docId = existingDoc?.id ?? `${uid}_${facilityId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const safeCap = Math.max(0, Math.min(1000, Math.round(capacity)));
  const safeNote = clamp(equipmentNote, 200);

  try {
    if (existingDoc) {
      await updateDoc(doc(db, CLASSROOM_SETTINGS_COL, docId), {
        capacity: safeCap,
        status,
        equipmentNote: safeNote,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, CLASSROOM_SETTINGS_COL, docId), {
        ownerId: uid,
        facilityId: safeIdStr(facilityId, 40),
        capacity: safeCap,
        status,
        equipmentNote: safeNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existingDoc ? OperationType.UPDATE : OperationType.CREATE, `${CLASSROOM_SETTINGS_COL}/${docId}`);
  }
}
