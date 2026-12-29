export type FacultyType = 'Internal' | 'Visiting';
export type ClassType = 'Physical' | 'Hybrid' | 'Online';
export type ScheduleStatus = 'Scheduled' | 'Completed' | 'Cancelled' | 'Rescheduled';
export type HallStatus = 'Active' | 'Maintenance';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface Lecturer {
  id: string; // e.g., LEC0006
  name: string;
  department: string;
  designation: string;
  rank: number; // 1 (HOD) to 9 (Visiting)
  facultyType: FacultyType;
  normHours: number;
  status: 'Active' | 'Inactive';
  email: string;
  isCustom?: boolean;
}

export interface CustomLecturerDoc {
  id: string;
  ownerId: string;
  lecturerCode: string;
  name: string;
  department: string;
  designation: string;
  rank: number;
  facultyType: FacultyType;
  normHours: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassroomBase {
  facilityId: string; // CR-001 .. CR-039
  name: string;
  category: string;
  defaultCapacity: number;
  capacityIsSpecified: boolean; // true if number appeared in BCAS markdown
  isVirtual: boolean;
}

export interface Classroom extends ClassroomBase {
  capacity: number; // effective capacity (override or default)
  status: HallStatus;
  equipmentNote: string;
  hasCustomSetting: boolean;
  isCustom?: boolean;
}

export interface CustomClassroomDoc {
  id: string;
  ownerId: string;
  facilityId: string;
  name: string;
  category: string;
  capacity: number;
  status: HallStatus;
  equipmentNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassroomSettingDoc {
  id: string;
  ownerId: string;
  facilityId: string;
  capacity: number;
  status: HallStatus;
  equipmentNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DayScheduleType = 'Weekday' | 'Saturday' | 'Sunday';

export interface TimeSlot {
  id: string;
  label: string;
  startTime: string; // "08:15"
  endTime: string; // "09:15"
  durationHrs: number;
  period: 'Morning' | 'Afternoon' | 'Evening';
  dayType: DayScheduleType;
}

export interface SubjectDoc {
  id: string;
  ownerId: string;
  subjectCode: string;
  subjectName: string;
  department: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RoomChangeType = '' | 'temporary' | 'permanent';

export interface ScheduleDoc {
  id: string;
  ownerId: string;
  scheduleDate: string; // YYYY-MM-DD
  scheduleMonth: number;
  scheduleYear: number;
  weekNumber: number;
  dayName: string;
  timeSlotIds: string[];
  startTime: string;
  endTime: string;
  totalHours: number;
  lecturerId: string;
  lecturerName: string;
  coLecturerId: string;
  coLecturerName: string;
  department: string;
  subjectId: string;
  subjectLabel: string;
  batchName: string;
  classroomId: string;
  classroomName: string;
  originalClassroomId?: string;
  originalClassroomName?: string;
  roomChangeType?: RoomChangeType;
  enrolledStudents: number;
  hallCapacity: number;
  classType: ClassType;
  status: ScheduleStatus;
  notes: string;
  seriesId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScheduleHistoryDoc {
  id: string;
  ownerId: string;
  scheduleId: string;
  originalDate: string;
  originalTimeRange: string;
  newDate: string;
  newTimeRange: string;
  reason: string;
  changedAt?: unknown;
}

export interface ScheduleFormPayload {
  id?: string;
  scheduleDate: string;
  timeSlotIds: string[];
  lecturerId: string;
  coLecturerId: string;
  subjectId: string;
  subjectLabel: string;
  newSubjectName?: string;
  batchName: string;
  classroomId: string;
  enrolledStudents: number;
  classType: ClassType;
  status: ScheduleStatus;
  notes: string;
  repeatWeekly?: boolean;
  direction?: 'future' | 'prev' | 'both';
  futureWeeks?: number;
  previousWeeks?: number;
  rescheduleReason?: string;
}

export interface ConflictResult {
  hasConflict: boolean;
  messages: string[];
  lecturerConflict?: ScheduleDoc;
  coLecturerConflict?: ScheduleDoc;
  classroomConflict?: ScheduleDoc;
  capacityWarning?: string;
}

export interface AutoScheduleRequest {
  id: string;
  subjectLabel: string;
  batchName: string;
  lecturerId: string;
  coLecturerId: string;
  classType: ClassType;
  enrolledStudents: number;
  durationSlots: number; // 1..4 consecutive slots
  preferredCategory: string; // 'Any' or specific category
  preferredPeriod: 'Any' | 'Morning' | 'Afternoon' | 'Evening';
  preferredDays: string[]; // ['Monday', ...]
  repeatWeeks: number; // 1 = single occurrence, >1 repeats weekly
  notes: string;
}

export interface AutoSchedulePlacement {
  requestId: string;
  subjectLabel: string;
  batchName: string;
  lecturerId: string;
  lecturerName: string;
  coLecturerId: string;
  coLecturerName: string;
  department: string;
  classType: ClassType;
  scheduleDate: string;
  dayName: string;
  timeSlotIds: string[];
  startTime: string;
  endTime: string;
  totalHours: number;
  classroomId: string;
  classroomName: string;
  hallCapacity: number;
  enrolledStudents: number;
  availableSeats: number;
  seriesId: string;
  notes: string;
}

export interface AutoScheduleUnplaced {
  requestId: string;
  subjectLabel: string;
  batchName: string;
  lecturerName: string;
  dateHint: string;
  reason: string;
}

export type UserRole = 'admin' | 'viewer';

export interface UserRoleDoc {
  id: string;
  uid: string;
  username?: string;
  label: string;
  role: UserRole;
  assignedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppView =
  | 'dashboard'
  | 'tracker'
  | 'timetable'
  | 'schedules'
  | 'halls'
  | 'hall-forecast'
  | 'lecturer-finder'
  | 'display'
  | 'auto-scheduler'
  | 'import-timetable'
  | 'reschedules'
  | 'reports'
  | 'utilization'
  | 'backup'
  | 'staff'
  | 'user-manual'
  | 'sitemap';
