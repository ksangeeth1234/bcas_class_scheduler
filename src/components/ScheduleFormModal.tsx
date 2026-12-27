import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Search,
  X,
  Save,
  Calendar,
  Armchair,
  UserPlus,
  Plus,
} from 'lucide-react';
import {
  ALL_DEPARTMENTS,
  DEFAULT_SUBJECT_SUGGESTIONS,
  ROOM_CATEGORIES,
  getDayScheduleType,
  getDepartmentTone,
  getGroupedLecturers,
  getSlotsForDate,
} from '../data/bcasDirectory';
import {
  Classroom,
  ClassType,
  FacultyType,
  Lecturer,
  ScheduleDoc,
  ScheduleFormPayload,
  ScheduleStatus,
  SubjectDoc,
} from '../types';
import {
  addDays,
  calculateLecturerMonthlyWorkload,
  checkScheduleConflict,
  formatDateDisplay,
  formatDurationCompact,
  getDayName,
  getHallAvailabilityForSlot,
  getSlotWindow,
  isCustomSlotId,
  offsetWeeks,
  parseCustomSlotId,
  suggestFreeHallsForSlot,
  timeToMinutes,
  todayISO,
  weekOfMonth,
} from '../lib/schedulerEngine';
import {
  createCustomClassroom,
  createCustomLecturer,
  createRescheduledScheduleWithHistory,
  rescheduleWithHistory,
  saveScheduleWithRecurrence,
} from '../lib/firestoreService';
import { ComboboxOption, SearchableCombobox } from './SearchableCombobox';
import {
  ManualSlotDraft,
  ManualTimeSlotEditor,
  createManualSlotDraft,
  draftsToCustomSlotIds,
} from './ManualTimeSlotEditor';

export type ScheduleModalMode = 'add' | 'edit' | 'reschedule';

interface ScheduleFormModalProps {
  open: boolean;
  mode: ScheduleModalMode;
  initialSchedule?: ScheduleDoc | null;
  prefill?: { date?: string; slotId?: string; classroomId?: string; lecturerId?: string };
  uid: string;
  schedules: ScheduleDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
  subjects: SubjectDoc[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onDirectoryUpdated: () => Promise<void>;
}

const WEEK_OPTIONS = [0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 52];

const DESIGNATION_OPTIONS = [
  'Internal Lecturer',
  'Internal Assistant Lecturer',
  'Lecturer Cum Coordinator',
  'Senior Lecturer Cum Coordinator',
  'Assistant Lecturer Cum Coordinator',
  'Deputy HOD',
  'HOD',
  'Professor',
  'Visiting Lecturer',
];

export function ScheduleFormModal({
  open,
  mode,
  initialSchedule,
  prefill,
  uid,
  schedules,
  lecturers,
  classrooms,
  subjects,
  onClose,
  onSaved,
  onDirectoryUpdated,
}: ScheduleFormModalProps) {
  const [scheduleDate, setScheduleDate] = useState(todayISO());
  const [timeSlotIds, setTimeSlotIds] = useState<string[]>([]);
  const [lecturerId, setLecturerId] = useState('');
  const [coLecturerId, setCoLecturerId] = useState('');
  const [subjectText, setSubjectText] = useState('');
  const [batchName, setBatchName] = useState('');
  const [classType, setClassType] = useState<ClassType>('Physical');
  const [classroomId, setClassroomId] = useState('');
  const [enrolledStudents, setEnrolledStudents] = useState(25);
  const [status, setStatus] = useState<ScheduleStatus>('Scheduled');
  const [notes, setNotes] = useState('');

  // Recurrence
  const [repeatWeekly, setRepeatWeekly] = useState(false);
  const [direction, setDirection] = useState<'future' | 'prev' | 'both'>('future');
  const [futureWeeks, setFutureWeeks] = useState(4);
  const [previousWeeks, setPreviousWeeks] = useState(0);

  // Reschedule
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleToDate, setRescheduleToDate] = useState(() => addDays(todayISO(), 1));
  const [rescheduleToSlotIds, setRescheduleToSlotIds] = useState<string[]>([]);
  const [rescheduleToClassroomId, setRescheduleToClassroomId] = useState('');

  // Manual Time Slots
  const [manualSlotsOpen, setManualSlotsOpen] = useState(false);
  const [manualSlots, setManualSlots] = useState<ManualSlotDraft[]>([]);
  const [rescheduleManualOpen, setRescheduleManualOpen] = useState(false);
  const [rescheduleManualSlots, setRescheduleManualSlots] = useState<ManualSlotDraft[]>([]);

  // Inline Add New Lecturer
  const [showAddLecturer, setShowAddLecturer] = useState(false);
  const [newLecName, setNewLecName] = useState('');
  const [newLecCode, setNewLecCode] = useState('');
  const [newLecDept, setNewLecDept] = useState(ALL_DEPARTMENTS[2]); // Computing default
  const [newLecType, setNewLecType] = useState<FacultyType>('Internal');
  const [newLecDesig, setNewLecDesig] = useState('Internal Lecturer');
  const [addingLec, setAddingLec] = useState(false);

  // Inline Add New Lecture Hall
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomCat, setNewRoomCat] = useState<string>(ROOM_CATEGORIES[0]);
  const [newRoomCap, setNewRoomCap] = useState(30);
  const [newRoomNote, setNewRoomNote] = useState('');
  const [addingRoom, setAddingRoom] = useState(false);

  // Hierarchy Drawer
  const [hierarchyOpen, setHierarchyOpen] = useState(false);
  const [hierarchySearch, setHierarchySearch] = useState('');

  // Confirm modal & submission
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Day-specific slots (Weekday / Saturday / Sunday)
  const daySlots = useMemo(() => getSlotsForDate(scheduleDate), [scheduleDate]);
  const dayType = useMemo(() => getDayScheduleType(scheduleDate), [scheduleDate]);
  const isStatusRescheduled = mode !== 'reschedule' && status === 'Rescheduled';
  const rescheduleTargetSlots = useMemo(
    () => getSlotsForDate(rescheduleToDate || scheduleDate),
    [rescheduleToDate, scheduleDate]
  );
  const rescheduleTargetDayType = useMemo(
    () => getDayScheduleType(rescheduleToDate || scheduleDate),
    [rescheduleToDate, scheduleDate]
  );

  const groupedLecturers = useMemo(() => getGroupedLecturers(lecturers), [lecturers]);

  const subjectCatalog = useMemo(() => {
    const items: Array<{ id: string; label: string }> = [];
    const existingLabels = new Set<string>();
    for (const s of subjects) {
      const label = `${s.subjectCode} - ${s.subjectName}`.trim();
      const key = label.toLowerCase();
      if (!label || existingLabels.has(key)) continue;
      existingLabels.add(key);
      items.push({ id: s.id, label });
    }
    for (const d of DEFAULT_SUBJECT_SUGGESTIONS) {
      const label = `${d.code} - ${d.name}`.trim();
      const key = label.toLowerCase();
      if (!label || existingLabels.has(key)) continue;
      existingLabels.add(key);
      items.push({ id: '', label });
    }
    return items;
  }, [subjects]);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setShowConfirm(false);
    setHierarchyOpen(false);
    setHierarchySearch('');
    setRescheduleReason('');
    setRescheduleToClassroomId('');
    setRepeatWeekly(false);
    setDirection('future');
    setFutureWeeks(4);
    setPreviousWeeks(0);
    setShowAddLecturer(false);
    setShowAddRoom(false);

    if ((mode === 'edit' || mode === 'reschedule') && initialSchedule) {
      const targetSlots = getSlotsForDate(initialSchedule.scheduleDate);
      setScheduleDate(initialSchedule.scheduleDate);
      const validPresetIds = initialSchedule.timeSlotIds.filter((id) =>
        targetSlots.some((ts) => ts.id === id)
      );
      const savedManualDrafts: ManualSlotDraft[] = [];
      for (const id of initialSchedule.timeSlotIds) {
        if (isCustomSlotId(id)) {
          const parsed = parseCustomSlotId(id);
          if (parsed) {
            savedManualDrafts.push(createManualSlotDraft(parsed.startTime, parsed.endTime));
          }
        }
      }
      setManualSlots(savedManualDrafts);
      setManualSlotsOpen(savedManualDrafts.length > 0);
      setRescheduleManualSlots([]);
      setRescheduleManualOpen(false);
      setTimeSlotIds(
        validPresetIds.length > 0 || savedManualDrafts.length > 0
          ? validPresetIds
          : [targetSlots[0].id]
      );
      setLecturerId(initialSchedule.lecturerId);
      setCoLecturerId(initialSchedule.coLecturerId || '');
      setSubjectText(initialSchedule.subjectLabel || '');
      setBatchName(initialSchedule.batchName || '');
      setClassType(initialSchedule.classType);
      setClassroomId(initialSchedule.classroomId || '');
      setEnrolledStudents(initialSchedule.enrolledStudents || 0);
      setStatus(initialSchedule.status);
      setNotes(initialSchedule.notes || '');
      setRescheduleToDate(addDays(initialSchedule.scheduleDate || todayISO(), 1));
    } else {
      const date = prefill?.date || todayISO();
      const targetSlots = getSlotsForDate(date);
      setScheduleDate(date);
      setManualSlots([]);
      setManualSlotsOpen(false);
      setRescheduleManualSlots([]);
      setRescheduleManualOpen(false);
      setTimeSlotIds(
        prefill?.slotId && targetSlots.some((ts) => ts.id === prefill.slotId)
          ? [prefill.slotId]
          : [targetSlots[0].id]
      );
      setLecturerId(prefill?.lecturerId || '');
      setCoLecturerId('');
      setSubjectText('');
      setBatchName('');
      setClassType('Physical');
      setClassroomId(prefill?.classroomId || '');
      setEnrolledStudents(25);
      setStatus('Scheduled');
      setNotes('');
      setRescheduleToDate(addDays(date, 1));
    }
  }, [open, mode, initialSchedule, prefill]);

  const customSlotIds = useMemo(() => draftsToCustomSlotIds(manualSlots), [manualSlots]);
  const rescheduleCustomSlotIds = useMemo(
    () => draftsToCustomSlotIds(rescheduleManualSlots),
    [rescheduleManualSlots]
  );

  const effectiveTimeSlotIds = useMemo(
    () => Array.from(new Set([...timeSlotIds, ...customSlotIds])).slice(0, 12),
    [timeSlotIds, customSlotIds]
  );
  const effectiveRescheduleSlotIds = useMemo(
    () => Array.from(new Set([...rescheduleToSlotIds, ...rescheduleCustomSlotIds])).slice(0, 12),
    [rescheduleToSlotIds, rescheduleCustomSlotIds]
  );

  // Reset slot selections if user switches between Weekday / Saturday / Sunday
  useEffect(() => {
    if (!open) return;
    setTimeSlotIds((prev) => {
      const valid = prev.filter((id) => daySlots.some((s) => s.id === id));
      if (valid.length > 0 || customSlotIds.length > 0) return valid;
      return [daySlots[0].id];
    });
  }, [daySlots, open, customSlotIds.length]);

  // Keep reschedule target date & slots valid when toggling Rescheduled status
  useEffect(() => {
    if (!open) return;
    if (!rescheduleToDate) {
      setRescheduleToDate(addDays(scheduleDate || todayISO(), 1));
    }
  }, [open, rescheduleToDate, scheduleDate]);

  useEffect(() => {
    if (!open) return;
    setRescheduleToSlotIds((prev) => {
      const valid = prev.filter((id) => rescheduleTargetSlots.some((s) => s.id === id));
      if (valid.length > 0 || rescheduleCustomSlotIds.length > 0) return valid;
      return [rescheduleTargetSlots[0].id];
    });
  }, [rescheduleTargetSlots, open, rescheduleCustomSlotIds.length]);

  const presetSlotWindow = useMemo(() => getSlotWindow(timeSlotIds), [timeSlotIds]);
  const reschedulePresetWindow = useMemo(
    () => getSlotWindow(rescheduleToSlotIds),
    [rescheduleToSlotIds]
  );
  const slotWindow = useMemo(
    () => getSlotWindow(effectiveTimeSlotIds),
    [effectiveTimeSlotIds]
  );
  const dayName = useMemo(() => getDayName(scheduleDate), [scheduleDate]);
  const weekNum = useMemo(() => weekOfMonth(scheduleDate), [scheduleDate]);

  const selectedLecturer = useMemo(
    () => lecturers.find((l) => l.id === lecturerId),
    [lecturers, lecturerId]
  );

  const lecturerWorkload = useMemo(() => {
    if (!lecturerId) return null;
    return calculateLecturerMonthlyWorkload(
      lecturerId,
      scheduleDate,
      schedules,
      initialSchedule?.id,
      lecturers
    );
  }, [lecturerId, scheduleDate, schedules, initialSchedule?.id, lecturers]);

  const selectedRoom = useMemo(
    () => classrooms.find((c) => c.facilityId === classroomId),
    [classrooms, classroomId]
  );

  const availableSeatsAfterBooking = useMemo(() => {
    if (!selectedRoom) return null;
    return selectedRoom.capacity - enrolledStudents;
  }, [selectedRoom, enrolledStudents]);

  const roomAvailabilityMap = useMemo(() => {
    const list = getHallAvailabilityForSlot(classrooms, schedules, scheduleDate, effectiveTimeSlotIds);
    const map = new Map<string, (typeof list)[number]>();
    for (const r of list) map.set(r.classroom.facilityId, r);
    return map;
  }, [classrooms, schedules, scheduleDate, effectiveTimeSlotIds]);

  const lecturerOptions: ComboboxOption[] = useMemo(() => {
    const opts: ComboboxOption[] = [];
    for (const g of groupedLecturers) {
      const tone = getDepartmentTone(g.department);
      for (const l of g.lecturers) {
        opts.push({
          value: l.id,
          label: l.name,
          sublabel: `${l.designation} · ${l.facultyType}${l.isCustom ? ' · Added' : ''}`,
          meta: l.id,
          group: `Department of ${g.department}`,
          accentHex: tone.hex,
        });
      }
    }
    return opts;
  }, [groupedLecturers]);

  const classroomOptions: ComboboxOption[] = useMemo(() => {
    return classrooms.map((room) => {
      const avail = roomAvailabilityMap.get(room.facilityId);
      const isSelf =
        initialSchedule?.classroomId === room.facilityId &&
        initialSchedule?.scheduleDate === scheduleDate;
      const stateTag =
        avail?.status === 'Maintenance'
          ? 'Maintenance'
          : avail?.status === 'Occupied' && !isSelf
            ? 'Booked'
            : `${room.capacity} seats · Free`;
      return {
        value: room.facilityId,
        label: room.name,
        sublabel: `${room.facilityId} · ${room.category}${room.isCustom ? ' · Added' : ''}`,
        meta: stateTag,
        group: room.category,
        accentHex:
          avail?.status === 'Maintenance'
            ? '#dc2626'
            : avail?.status === 'Occupied' && !isSelf
              ? '#d97706'
              : '#059669',
      };
    });
  }, [classrooms, roomAvailabilityMap, initialSchedule, scheduleDate]);

  const conflict = useMemo(
    () =>
      checkScheduleConflict({
        schedules,
        date: scheduleDate,
        timeSlotIds: effectiveTimeSlotIds,
        lecturerId,
        coLecturerId: coLecturerId && coLecturerId !== lecturerId ? coLecturerId : undefined,
        classroomId: classType === 'Online' && !classroomId ? undefined : classroomId || undefined,
        enrolledStudents,
        classrooms,
        excludeId: initialSchedule?.id,
      }),
    [
      schedules,
      scheduleDate,
      effectiveTimeSlotIds,
      lecturerId,
      coLecturerId,
      classroomId,
      classType,
      enrolledStudents,
      classrooms,
      initialSchedule?.id,
    ]
  );

  const rescheduleConflict = useMemo(
    () =>
      checkScheduleConflict({
        schedules,
        date: rescheduleToDate,
        timeSlotIds: effectiveRescheduleSlotIds,
        lecturerId,
        coLecturerId: coLecturerId && coLecturerId !== lecturerId ? coLecturerId : undefined,
        classroomId:
          classType === 'Online' && !(rescheduleToClassroomId || classroomId)
            ? undefined
            : rescheduleToClassroomId || classroomId || undefined,
        enrolledStudents,
        classrooms,
        excludeId: initialSchedule?.id,
      }),
    [
      schedules,
      rescheduleToDate,
      effectiveRescheduleSlotIds,
      lecturerId,
      coLecturerId,
      rescheduleToClassroomId,
      classroomId,
      classType,
      enrolledStudents,
      classrooms,
      initialSchedule?.id,
    ]
  );

  const suggestedFreeHalls = useMemo(() => {
    if (classType === 'Online' || (!conflict.classroomConflict && !conflict.capacityWarning)) {
      return [];
    }
    return suggestFreeHallsForSlot(
      classrooms,
      schedules,
      scheduleDate,
      effectiveTimeSlotIds,
      enrolledStudents,
      selectedLecturer?.department,
      initialSchedule?.id
    ).slice(0, 4);
  }, [
    classType,
    conflict.classroomConflict,
    conflict.capacityWarning,
    classrooms,
    schedules,
    scheduleDate,
    effectiveTimeSlotIds,
    enrolledStudents,
    selectedLecturer?.department,
    initialSchedule?.id,
  ]);

  const effectiveFutureWeeks =
    repeatWeekly && (direction === 'future' || direction === 'both') ? futureWeeks : 0;
  const effectivePrevWeeks =
    repeatWeekly && (direction === 'prev' || direction === 'both') ? previousWeeks : 0;
  const totalAffectedDates = 1 + effectiveFutureWeeks + effectivePrevWeeks;

  const matchedSubject = useMemo(
    () =>
      subjectCatalog.find(
        (s) => s.label.toLowerCase() === subjectText.trim().toLowerCase()
      ),
    [subjectCatalog, subjectText]
  );

  const filteredHierarchy = useMemo(() => {
    const q = hierarchySearch.trim().toLowerCase();
    if (!q) return groupedLecturers;
    return groupedLecturers
      .map((g) => ({
        department: g.department,
        lecturers: g.lecturers.filter((l) =>
          `${g.department} ${l.name} ${l.id} ${l.designation} ${l.facultyType}`
            .toLowerCase()
            .includes(q)
        ),
      }))
      .filter((g) => g.lecturers.length > 0);
  }, [groupedLecturers, hierarchySearch]);

  if (!open) return null;

  const toggleSlot = (slotId: string) => {
    setTimeSlotIds((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
    );
  };

  const handleSaveNewLecturer = async () => {
    if (!newLecName.trim()) {
      setFormError('Please enter the new lecturer name.');
      return;
    }
    setAddingLec(true);
    setFormError('');
    try {
      const created = await createCustomLecturer({
        uid,
        name: newLecName.trim(),
        department: newLecDept,
        designation: newLecDesig,
        facultyType: newLecType,
        lecturerCode: newLecCode.trim() || undefined,
      });
      await onDirectoryUpdated();
      setLecturerId(created.id);
      setShowAddLecturer(false);
      setNewLecName('');
      setNewLecCode('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save new lecturer.');
    } finally {
      setAddingLec(false);
    }
  };

  const handleSaveNewRoom = async () => {
    if (!newRoomName.trim()) {
      setFormError('Please enter the new lecture hall name.');
      return;
    }
    setAddingRoom(true);
    setFormError('');
    try {
      const created = await createCustomClassroom({
        uid,
        name: newRoomName.trim(),
        category: newRoomCat,
        capacity: newRoomCap,
        equipmentNote: newRoomNote.trim(),
      });
      await onDirectoryUpdated();
      setClassroomId(created.facilityId);
      setShowAddRoom(false);
      setNewRoomName('');
      setNewRoomNote('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save new lecture hall.');
    } finally {
      setAddingRoom(false);
    }
  };

  const toggleRescheduleSlot = (slotId: string) => {
    setRescheduleToSlotIds((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
    );
  };

  const validateBeforeSave = (): boolean => {
    setFormError('');
    if (!scheduleDate) {
      setFormError('Please select a schedule date.');
      return false;
    }
    const hasInvalidManual = manualSlots.some(
      (d) => !d.startTime || !d.endTime || timeToMinutes(d.endTime) <= timeToMinutes(d.startTime)
    );
    if (manualSlots.length > 0 && hasInvalidManual) {
      setFormError('Each manual time slot must have an end time later than its start time.');
      return false;
    }
    if (effectiveTimeSlotIds.length === 0) {
      setFormError('Please select at least one preset time slot or add a manual time slot.');
      return false;
    }
    if (slotWindow.totalHours > 16) {
      setFormError('Total scheduled duration cannot exceed 16 hours per session.');
      return false;
    }
    if (!lecturerId) {
      setFormError('Please select or add a primary lecturer.');
      return false;
    }
    if (classType !== 'Online' && !classroomId) {
      setFormError('A classroom / lecture hall is required for Physical and Hybrid classes.');
      return false;
    }
    if (isStatusRescheduled) {
      if (!rescheduleToDate) {
        setFormError('Please choose the new reschedule date.');
        return false;
      }
      const hasInvalidRescheduleManual = rescheduleManualSlots.some(
        (d) => !d.startTime || !d.endTime || timeToMinutes(d.endTime) <= timeToMinutes(d.startTime)
      );
      if (rescheduleManualSlots.length > 0 && hasInvalidRescheduleManual) {
        setFormError('Each manual time slot on the rescheduled date must have a valid start and end time.');
        return false;
      }
      if (effectiveRescheduleSlotIds.length === 0) {
        setFormError('Please select at least one time slot for the new reschedule date.');
        return false;
      }
      const reWin = getSlotWindow(effectiveRescheduleSlotIds);
      if (reWin.totalHours > 16) {
        setFormError('Total duration on the rescheduled date cannot exceed 16 hours.');
        return false;
      }
      if (rescheduleConflict.hasConflict) {
        setFormError('Resolve the conflict on the new rescheduled date before saving.');
        return false;
      }
      return true;
    }
    if (conflict.hasConflict) {
      setFormError('Resolve the detected scheduling conflict before saving.');
      return false;
    }
    return true;
  };

  const executeSave = async () => {
    setSubmitting(true);
    setFormError('');
    try {
      if (mode === 'reschedule' && initialSchedule) {
        await rescheduleWithHistory({
          uid,
          original: initialSchedule,
          newDate: scheduleDate,
          newTimeSlotIds: effectiveTimeSlotIds,
          newClassroomId: classroomId || initialSchedule.classroomId,
          reason: rescheduleReason,
          notes,
          classrooms,
        });
        await onSaved('Class rescheduled and logged to Reschedule History.');
      } else if (isStatusRescheduled && mode === 'edit' && initialSchedule) {
        await rescheduleWithHistory({
          uid,
          original: initialSchedule,
          newDate: rescheduleToDate,
          newTimeSlotIds: effectiveRescheduleSlotIds,
          newClassroomId: rescheduleToClassroomId || classroomId || initialSchedule.classroomId,
          reason: rescheduleReason || 'Rescheduled by administrator',
          notes,
          classrooms,
        });
        await onSaved(
          `Rescheduled to ${formatDateDisplay(rescheduleToDate)} and logged to Reschedule History.`
        );
      } else if (isStatusRescheduled && mode === 'add') {
        await createRescheduledScheduleWithHistory({
          uid,
          originalDate: scheduleDate,
          originalTimeSlotIds: effectiveTimeSlotIds,
          newDate: rescheduleToDate,
          newTimeSlotIds: effectiveRescheduleSlotIds,
          lecturerId,
          coLecturerId: coLecturerId && coLecturerId !== lecturerId ? coLecturerId : '',
          subjectLabel: subjectText.trim(),
          batchName: batchName.trim(),
          classroomId: rescheduleToClassroomId || classroomId || '',
          enrolledStudents: Math.max(0, enrolledStudents),
          classType,
          notes: notes.trim(),
          reason: rescheduleReason || 'Rescheduled during schedule creation',
          lecturers,
          classrooms,
        });
        await onSaved(
          `Scheduled on ${formatDateDisplay(rescheduleToDate)} and logged to Reschedule History.`
        );
      } else {
        const payload: ScheduleFormPayload = {
          id: mode === 'edit' ? initialSchedule?.id : undefined,
          scheduleDate,
          timeSlotIds: effectiveTimeSlotIds,
          lecturerId,
          coLecturerId: coLecturerId && coLecturerId !== lecturerId ? coLecturerId : '',
          subjectId: matchedSubject?.id || '',
          subjectLabel: subjectText.trim(),
          newSubjectName: !matchedSubject && subjectText.trim() ? subjectText.trim() : undefined,
          batchName: batchName.trim(),
          classroomId: classroomId || '',
          enrolledStudents: Math.max(0, enrolledStudents),
          classType,
          status,
          notes: notes.trim(),
          repeatWeekly: mode === 'add' || mode === 'edit' ? repeatWeekly : false,
          direction,
          futureWeeks: effectiveFutureWeeks,
          previousWeeks: effectivePrevWeeks,
        };

        const res = await saveScheduleWithRecurrence({
          uid,
          payload,
          existingSchedules: schedules,
          lecturers,
          classrooms,
        });

        let msg = res.updated ? 'Schedule updated in Firebase.' : 'Schedule saved to Firebase.';
        if (res.createdCount > 1 || (res.updated && res.createdCount > 0)) {
          msg += ` Created ${res.createdCount} recurring date${res.createdCount !== 1 ? 's' : ''}.`;
        }
        if (res.skippedCount > 0) {
          msg += ` Skipped ${res.skippedCount} conflicting/duplicate date${res.skippedCount !== 1 ? 's' : ''}.`;
        }
        await onSaved(msg);
      }
      setShowConfirm(false);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save schedule to Firebase.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateBeforeSave()) return;
    if ((mode === 'add' || mode === 'edit') && !isStatusRescheduled && repeatWeekly && totalAffectedDates > 1) {
      setShowConfirm(true);
      return;
    }
    void executeSave();
  };

  const title =
    mode === 'add'
      ? 'Add Class Schedule'
      : mode === 'edit'
        ? 'Edit Schedule'
        : 'Reschedule Class';

  const lecTone = selectedLecturer ? getDepartmentTone(selectedLecturer.department) : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl my-4 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#112238] text-white flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">{title}</h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {dayType} slots ({daySlots.length} available) · Searchable staff & halls · Add new inline
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Original schedule summary in Reschedule mode */}
          {mode === 'reschedule' && initialSchedule && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 mb-3">
                <History className="w-4 h-4 text-[#1e3a5f]" />
                Original Schedule
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Original Date</div>
                  <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {formatDateDisplay(initialSchedule.scheduleDate)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Original Time</div>
                  <div className="font-semibold text-slate-900 mt-0.5 font-mono tabular-nums">
                    {initialSchedule.startTime}–{initialSchedule.endTime}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Lecturer</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {initialSchedule.lecturerName}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Hall</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {initialSchedule.classroomName || 'Online'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section 1: Date & Day-Specific Time Slots */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-2 pb-2 border-b border-slate-200">
              <Calendar className="w-4 h-4 text-[#1e3a5f]" />
              Date & {dayType} Time Slots
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Schedule Date <span className="text-red-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Day ({dayType} Schedule)
                </label>
                <input
                  type="text"
                  readOnly
                  value={dayName}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Week #</label>
                <input
                  type="text"
                  readOnly
                  value={`Week ${weekNum}`}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-600 tabular-nums"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700">
                  {dayType} Time Slots <span className="text-red-600">*</span>
                  <span className="font-normal text-slate-500 ml-1.5">
                    Select one or more consecutive slots
                  </span>
                </label>
                <span className="text-xs font-semibold text-[#1e3a5f] font-mono tabular-nums">
                  Total: {slotWindow.totalHours.toFixed(2).replace(/\.00$/, '.0')} hrs
                  {slotWindow.totalHours > 0 ? ` (${formatDurationCompact(slotWindow.totalHours)})` : ''}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {daySlots.map((sl) => {
                  const checked = timeSlotIds.includes(sl.id);
                  return (
                    <label
                      key={sl.id}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs cursor-pointer select-none transition-colors ${
                        checked
                          ? 'border-[#1e3a5f] bg-sky-50 text-[#1e3a5f]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSlot(sl.id)}
                        className="accent-[#1e3a5f] w-4 h-4 shrink-0"
                      />
                      <span className="font-mono font-semibold tabular-nums truncate">
                        {sl.label}
                      </span>
                      <span className="ml-auto text-slate-500 shrink-0">{sl.durationHrs}h</span>
                    </label>
                  );
                })}
              </div>

              <ManualTimeSlotEditor
                open={manualSlotsOpen}
                onToggleOpen={() => setManualSlotsOpen((v) => !v)}
                drafts={manualSlots}
                onChange={setManualSlots}
                presetHours={presetSlotWindow.totalHours}
                maxSlotsAllowed={Math.max(1, 12 - timeSlotIds.length)}
              />
            </div>
          </div>

          {/* Section 2: Searchable Lecturer & Inline Add New */}
          {mode !== 'reschedule' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <h3 className="text-xs font-bold text-slate-900">
                  Lecturer Details (Search or Add New)
                </h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAddLecturer((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {showAddLecturer ? 'Hide Add Lecturer' : 'Add New Lecturer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHierarchyOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1e3a5f] hover:underline whitespace-nowrap"
                  >
                    {hierarchyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    {hierarchyOpen ? 'Hide Hierarchy' : 'Browse Hierarchy'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary Lecturer <span className="text-red-600">*</span>
                  </label>
                  <SearchableCombobox
                    options={lecturerOptions}
                    value={lecturerId}
                    onChange={(val) => {
                      setLecturerId(val);
                      if (coLecturerId === val) setCoLecturerId('');
                    }}
                    placeholder="Search lecturer name, code, or department..."
                    emptyText="Lecturer not found in directory."
                    addNewLabel="Add new lecturer"
                    onAddNew={(typed) => {
                      setNewLecName(typed);
                      setShowAddLecturer(true);
                    }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Co-Lecturer <span className="font-normal text-slate-500">(Optional)</span>
                  </label>
                  <SearchableCombobox
                    options={lecturerOptions.filter((o) => o.value !== lecturerId)}
                    value={coLecturerId}
                    onChange={setCoLecturerId}
                    placeholder="Search co-lecturer..."
                    emptyText="No matching lecturer."
                  />
                </div>
              </div>

              {/* Inline Add New Lecturer Panel */}
              {showAddLecturer && (
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900">
                      Add New Lecturer to Firebase
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddLecturer(false)}
                      className="text-emerald-800 hover:text-emerald-950"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Full Name <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={newLecName}
                        onChange={(e) => setNewLecName(e.target.value)}
                        placeholder="e.g., Mr. Kasun Perera"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Department <span className="text-red-600">*</span>
                      </label>
                      <select
                        value={newLecDept}
                        onChange={(e) => setNewLecDept(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        {ALL_DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Faculty Type
                      </label>
                      <select
                        value={newLecType}
                        onChange={(e) => {
                          const t = e.target.value as FacultyType;
                          setNewLecType(t);
                          if (t === 'Visiting') setNewLecDesig('Visiting Lecturer');
                          else if (newLecDesig === 'Visiting Lecturer') setNewLecDesig('Internal Lecturer');
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Internal">Internal</option>
                        <option value="Visiting">Visiting</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Designation
                      </label>
                      <select
                        value={newLecDesig}
                        onChange={(e) => setNewLecDesig(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        {DESIGNATION_OPTIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Staff Code (Optional)
                      </label>
                      <input
                        type="text"
                        value={newLecCode}
                        onChange={(e) => setNewLecCode(e.target.value)}
                        placeholder="Auto-generated if empty"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={addingLec}
                        onClick={() => void handleSaveNewLecturer()}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {addingLec ? 'Adding...' : 'Save & Select'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Collapsible Department Hierarchy Drawer */}
              {hierarchyOpen && (
                <div className="border border-slate-200 rounded-xl bg-slate-50 overflow-hidden">
                  <div className="p-3 bg-white border-b border-slate-200 flex items-center gap-2">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={hierarchySearch}
                      onChange={(e) => setHierarchySearch(e.target.value)}
                      placeholder="Quick search staff name, code, role, or department..."
                      className="flex-1 text-xs outline-none bg-transparent"
                    />
                  </div>
                  <div className="max-h-64 overflow-y-auto p-3 space-y-3">
                    {filteredHierarchy.map((group) => {
                      const tone = getDepartmentTone(group.department);
                      return (
                        <div key={group.department} className={`bg-white border ${tone.border} rounded-lg overflow-hidden`}>
                          <div className={`px-3 py-1.5 ${tone.bg} text-[11px] font-bold ${tone.text} flex justify-between`}>
                            <span>{group.department}</span>
                            <span>{group.lecturers.length} staff</span>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {group.lecturers.map((lec) => (
                              <div
                                key={lec.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-900">{lec.name}</span>
                                  <span className="text-slate-400 mx-1.5">·</span>
                                  <span className="font-mono text-slate-500">{lec.id}</span>
                                  <span className="text-slate-400 mx-1.5">·</span>
                                  <span className="text-slate-600">{lec.designation}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLecturerId(lec.id);
                                    setHierarchyOpen(false);
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[#1e3a5f] border border-slate-200 rounded hover:bg-sky-50 shrink-0"
                                >
                                  Select
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Live Lecturer Workload Card (Department color tinted) */}
              {selectedLecturer && lecturerWorkload && lecTone && (
                <div className={`${lecTone.bg} border ${lecTone.border} rounded-xl p-4 space-y-3`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className={`text-sm font-bold ${lecTone.text}`}>
                        {selectedLecturer.name}
                        <span className="ml-2 text-xs font-mono font-normal opacity-75">
                          {selectedLecturer.id}
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 mt-0.5">
                        {selectedLecturer.department} · {selectedLecturer.designation} · {selectedLecturer.facultyType}
                      </div>
                    </div>
                    <div className="text-right text-xs font-mono tabular-nums">
                      <span className="font-bold text-slate-900">
                        {lecturerWorkload.totalHours.toFixed(1)}h
                      </span>
                      <span className="text-slate-600">
                        {' '}/ {selectedLecturer.facultyType === 'Internal' ? `${lecturerWorkload.normHours}h` : 'Flexible'} ({lecturerWorkload.monthLabel})
                      </span>
                    </div>
                  </div>
                  {selectedLecturer.facultyType === 'Internal' && (
                    <div className="h-1.5 bg-white/80 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${lecturerWorkload.targetMet ? 'bg-emerald-600' : lecTone.bar}`}
                        style={{ width: `${Math.min(100, lecturerWorkload.percentage)}%` }}
                      />
                    </div>
                  )}
                  {lecturerWorkload.recentSubjects.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-600">Recent modules:</span>
                      {lecturerWorkload.recentSubjects.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => setSubjectText(sub)}
                          className="text-[11px] font-medium text-[#1e3a5f] hover:underline"
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 3: Subject, Class Type, Searchable Hall & Add New Hall */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <h3 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                <Armchair className="w-4 h-4 text-[#1e3a5f]" />
                Module, Lecture Hall & Available Seats
              </h3>
              <button
                type="button"
                onClick={() => setShowAddRoom((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {showAddRoom ? 'Hide Add Hall' : 'Add New Hall'}
              </button>
            </div>

            {mode !== 'reschedule' && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subject / Module
                    <span className="font-normal text-slate-500 ml-1">(type new to save)</span>
                  </label>
                  <input
                    list="bcas-subjects-datalist"
                    value={subjectText}
                    onChange={(e) => setSubjectText(e.target.value)}
                    placeholder="Search existing or type new module name..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <datalist id="bcas-subjects-datalist">
                    {subjectCatalog.map((s) => (
                      <option key={s.label} value={s.label} />
                    ))}
                  </datalist>
                  {subjectText.trim() && !matchedSubject && (
                    <div className="text-[11px] text-sky-700 mt-1">
                      New module will be automatically saved to Firebase.
                    </div>
                  )}
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Batch / Cohort
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={batchName}
                    onChange={(e) => setBatchName(e.target.value)}
                    placeholder="e.g., CSD-26A"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Class Type <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={classType}
                    onChange={(e) => setClassType(e.target.value as ClassType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Physical">Physical</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Online">Online</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Classroom / Lecture Hall {classType !== 'Online' && <span className="text-red-600">*</span>}
                  {classType === 'Online' && (
                    <span className="font-normal text-slate-500 ml-1">(Optional for Online)</span>
                  )}
                </label>
                <SearchableCombobox
                  options={classroomOptions}
                  value={classroomId}
                  onChange={setClassroomId}
                  placeholder="Search hall name, CR code, or category..."
                  emptyText="Lecture hall not found."
                  addNewLabel="Add new lecture hall"
                  onAddNew={(typed) => {
                    setNewRoomName(typed);
                    setShowAddRoom(true);
                  }}
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Expected Students
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={enrolledStudents}
                  onChange={(e) => setEnrolledStudents(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>

              {mode !== 'reschedule' && (
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => {
                      const next = e.target.value as ScheduleStatus;
                      setStatus(next);
                      if (next === 'Rescheduled' && (!rescheduleToDate || rescheduleToDate === scheduleDate)) {
                        setRescheduleToDate(addDays(scheduleDate || todayISO(), 1));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Scheduled">Scheduled</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                    <option value="Rescheduled">Rescheduled</option>
                  </select>
                </div>
              )}
            </div>

            {/* Inline Reschedule Target Date & Slot Picker when Status === 'Rescheduled' */}
            {isStatusRescheduled && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-4">
                <div className="flex items-start gap-2.5">
                  <History className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-amber-950">
                      Reschedule To New Date &amp; Time Slot
                    </div>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Pick the new date the lecturer requested. The move will be logged to <strong>Reschedule History</strong> where you can tick it as conducted later.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      New Rescheduled Date <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={rescheduleToDate}
                      onChange={(e) => setRescheduleToDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg bg-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      New Lecture Hall <span className="font-normal text-slate-500">(optional — defaults to same)</span>
                    </label>
                    <select
                      value={rescheduleToClassroomId}
                      onChange={(e) => setRescheduleToClassroomId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg bg-white"
                    >
                      <option value="">Keep same hall ({selectedRoom?.name || 'Online'})</option>
                      {classrooms.map((c) => (
                        <option key={c.facilityId} value={c.facilityId}>
                          {c.name} ({c.capacity} seats)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-2">
                    New {rescheduleTargetDayType} Time Slot(s) <span className="text-red-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {rescheduleTargetSlots.map((sl) => {
                      const checked = rescheduleToSlotIds.includes(sl.id);
                      return (
                        <label
                          key={`re_${sl.id}`}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer select-none transition-colors ${
                            checked
                              ? 'border-amber-700 bg-amber-100 text-amber-950 font-semibold'
                              : 'border-amber-200 bg-white text-slate-700 hover:bg-amber-50/70'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRescheduleSlot(sl.id)}
                            className="accent-amber-700 w-3.5 h-3.5 shrink-0"
                          />
                          <span className="font-mono tabular-nums truncate">{sl.label}</span>
                        </label>
                      );
                    })}
                  </div>

                  <ManualTimeSlotEditor
                    open={rescheduleManualOpen}
                    onToggleOpen={() => setRescheduleManualOpen((v) => !v)}
                    drafts={rescheduleManualSlots}
                    onChange={setRescheduleManualSlots}
                    presetHours={reschedulePresetWindow.totalHours}
                    maxSlotsAllowed={Math.max(1, 12 - rescheduleToSlotIds.length)}
                    accent="amber"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Reason for Reschedule
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={rescheduleReason}
                    onChange={(e) => setRescheduleReason(e.target.value)}
                    placeholder="e.g., Lecturer requested moving class to next Friday"
                    className="w-full px-3 py-2 text-xs border border-amber-300 rounded-lg bg-white"
                  />
                </div>

                {lecturerId && effectiveRescheduleSlotIds.length > 0 && rescheduleToDate && (
                  rescheduleConflict.hasConflict ? (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800 space-y-1">
                      {rescheduleConflict.messages.map((m, idx) => (
                        <div key={idx}>{m}</div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      New date ({formatDateDisplay(rescheduleToDate)}) has no conflicts!
                    </div>
                  )
                )}
              </div>
            )}

            {/* Inline Add New Lecture Hall Panel */}
            {showAddRoom && (
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-900">
                    Add New Lecture Hall to Firebase
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddRoom(false)}
                    className="text-emerald-800 hover:text-emerald-950"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Hall / Room Name <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      placeholder="e.g., WEST 201 (45)"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={newRoomCat}
                      onChange={(e) => setNewRoomCat(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      {ROOM_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Seat Capacity
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={newRoomCap}
                      onChange={(e) => setNewRoomCap(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={addingRoom}
                      onClick={() => void handleSaveNewRoom()}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {addingRoom ? 'Adding...' : 'Save & Select'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Live Seat Calculation Bar */}
            {selectedRoom && !selectedRoom.isVirtual && availableSeatsAfterBooking !== null && (
              <div
                className={`p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs ${
                  availableSeatsAfterBooking < 0
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div>
                  <strong>{selectedRoom.name}</strong> · Total capacity:{' '}
                  <span className="font-mono font-bold tabular-nums">{selectedRoom.capacity}</span> seats · Students:{' '}
                  <span className="font-mono font-bold tabular-nums">{enrolledStudents}</span>
                </div>
                <div className="font-mono font-bold tabular-nums">
                  {availableSeatsAfterBooking < 0
                    ? `${Math.abs(availableSeatsAfterBooking)} seats short (over capacity)`
                    : `${availableSeatsAfterBooking} seats remaining`}
                </div>
              </div>
            )}
          </div>

          {/* Section 4: Recurrence (Add / Edit) */}
          {(mode === 'add' || mode === 'edit') && !isStatusRescheduled && (
            <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-bold text-slate-900">Schedule Duration</div>
              <div className="flex flex-wrap gap-6 text-xs">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    checked={!repeatWeekly}
                    onChange={() => setRepeatWeekly(false)}
                    className="accent-[#1e3a5f]"
                  />
                  <span>This date only</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    checked={repeatWeekly}
                    onChange={() => setRepeatWeekly(true)}
                    className="accent-[#1e3a5f]"
                  />
                  <span>Apply schedule to multiple weeks</span>
                </label>
              </div>

              {repeatWeekly && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap gap-5 text-xs">
                    {(
                      [
                        ['future', 'Future Dates Only'],
                        ['both', 'Previous + Current + Future'],
                        ['prev', 'Previous Dates Only'],
                      ] as const
                    ).map(([val, label]) => (
                      <label key={val} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          checked={direction === val}
                          onChange={() => setDirection(val)}
                          className="accent-[#1e3a5f]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(direction === 'future' || direction === 'both') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Future Weeks
                        </label>
                        <select
                          value={futureWeeks}
                          onChange={(e) => setFutureWeeks(Number(e.target.value))}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          {WEEK_OPTIONS.map((w) => (
                            <option key={w} value={w}>
                              {w === 0 ? 'None' : w === 52 ? '52 weeks (1 year)' : `${w} week${w > 1 ? 's' : ''}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {(direction === 'prev' || direction === 'both') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Previous Weeks
                        </label>
                        <select
                          value={previousWeeks}
                          onChange={(e) => setPreviousWeeks(Number(e.target.value))}
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          {WEEK_OPTIONS.map((w) => (
                            <option key={w} value={w}>
                              {w === 0 ? 'None' : w === 52 ? '52 weeks (1 year)' : `${w} week${w > 1 ? 's' : ''}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-3">
                    Total dates affected:{' '}
                    <strong className="font-mono text-slate-900">{totalAffectedDates}</strong>{' '}
                    ({effectivePrevWeeks > 0 ? `from ${formatDateDisplay(offsetWeeks(scheduleDate, -effectivePrevWeeks))} · ` : ''}
                    selected {formatDateDisplay(scheduleDate)}
                    {effectiveFutureWeeks > 0 ? ` · until ${formatDateDisplay(offsetWeeks(scheduleDate, effectiveFutureWeeks))}` : ''}).
                    Existing conflicting dates will be skipped automatically.
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Reschedule Reason */}
          {mode === 'reschedule' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason for Reschedule
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="Optional: Lecturer unavailable, hall maintenance, batch request..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional session notes..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {/* Live Conflict Result */}
          {!isStatusRescheduled && lecturerId && effectiveTimeSlotIds.length > 0 && scheduleDate && (
            conflict.hasConflict ? (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-2.5">
                <div className="flex items-start gap-2 text-xs font-semibold text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    {conflict.messages.map((m, i) => (
                      <div key={i}>{m}</div>
                    ))}
                  </div>
                </div>
                {suggestedFreeHalls.length > 0 && (
                  <div className="pt-2 border-t border-red-200/70">
                    <div className="text-[11px] font-medium text-red-700 mb-1.5">
                      Available conflict-free halls fitting {enrolledStudents} students:
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {suggestedFreeHalls.map((h) => (
                        <button
                          key={h.facilityId}
                          type="button"
                          onClick={() => setClassroomId(h.facilityId)}
                          className="px-2.5 py-1 text-xs font-semibold bg-white border border-red-200 rounded-md text-slate-800 hover:bg-emerald-50 hover:border-emerald-300"
                        >
                          Use {h.name} ({h.capacity} seats)
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                No lecturer or classroom conflicts detected for this {dayType.toLowerCase()} slot.
              </div>
            )
          )}

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {formError}
            </div>
          )}

          {/* Actions */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (isStatusRescheduled ? rescheduleConflict.hasConflict : conflict.hasConflict)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {submitting
                ? 'Saving...'
                : isStatusRescheduled
                  ? 'Confirm Reschedule'
                  : mode === 'add'
                    ? 'Save Schedule'
                    : mode === 'edit'
                      ? 'Update Schedule'
                      : 'Confirm Reschedule'}
            </button>
          </div>
        </form>
      </div>

      {/* Multi-Week Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 bg-[#112238] text-white">
              <h3 className="text-base font-bold">Confirm Multi-Week Schedule</h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Conflicting or duplicate dates will be automatically skipped.
              </p>
            </div>
            <div className="p-6 text-xs">
              <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2 px-3 bg-slate-50 text-slate-500 w-40">Selected Date</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{formatDateDisplay(scheduleDate)} ({dayType})</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 bg-slate-50 text-slate-500">Time Slot(s)</td>
                    <td className="py-2 px-3 font-mono font-medium text-slate-900">
                      {slotWindow.startTime}–{slotWindow.endTime} ({slotWindow.totalHours}h)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 bg-slate-50 text-slate-500">Lecturer</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{selectedLecturer?.name || '—'}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 bg-slate-50 text-slate-500">Hall & Seats</td>
                    <td className="py-2 px-3 font-medium text-slate-900">
                      {selectedRoom
                        ? `${selectedRoom.name} (${enrolledStudents}/${selectedRoom.capacity} seats)`
                        : 'Online'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 bg-slate-50 text-slate-500">Previous / Future</td>
                    <td className="py-2 px-3 font-medium text-slate-900">
                      {effectivePrevWeeks} prev · {effectiveFutureWeeks} future
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 bg-slate-50 font-semibold text-slate-700">Total Dates</td>
                    <td className="py-2 px-3 font-bold text-[#1e3a5f] font-mono">{totalAffectedDates}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeSave()}
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Confirm & Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
