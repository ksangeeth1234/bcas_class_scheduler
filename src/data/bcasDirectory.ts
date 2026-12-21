import { ClassroomBase, DayScheduleType, Lecturer, TimeSlot } from '../types';

// Weekdays (Monday – Friday): 9 x 1-hour slots
export const WEEKDAY_TIME_SLOTS: TimeSlot[] = [
  { id: 'wd_0815_0915', label: '08:15 AM – 09:15 AM', startTime: '08:15', endTime: '09:15', durationHrs: 1, period: 'Morning', dayType: 'Weekday' },
  { id: 'wd_0915_1015', label: '09:15 AM – 10:15 AM', startTime: '09:15', endTime: '10:15', durationHrs: 1, period: 'Morning', dayType: 'Weekday' },
  { id: 'wd_1015_1115', label: '10:15 AM – 11:15 AM', startTime: '10:15', endTime: '11:15', durationHrs: 1, period: 'Morning', dayType: 'Weekday' },
  { id: 'wd_1115_1215', label: '11:15 AM – 12:15 PM', startTime: '11:15', endTime: '12:15', durationHrs: 1, period: 'Morning', dayType: 'Weekday' },
  { id: 'wd_1215_1315', label: '12:15 PM – 01:15 PM', startTime: '12:15', endTime: '13:15', durationHrs: 1, period: 'Afternoon', dayType: 'Weekday' },
  { id: 'wd_1315_1415', label: '01:15 PM – 02:15 PM', startTime: '13:15', endTime: '14:15', durationHrs: 1, period: 'Afternoon', dayType: 'Weekday' },
  { id: 'wd_1415_1515', label: '02:15 PM – 03:15 PM', startTime: '14:15', endTime: '15:15', durationHrs: 1, period: 'Afternoon', dayType: 'Weekday' },
  { id: 'wd_1515_1615', label: '03:15 PM – 04:15 PM', startTime: '15:15', endTime: '16:15', durationHrs: 1, period: 'Afternoon', dayType: 'Weekday' },
  { id: 'wd_1615_1715', label: '04:15 PM – 05:15 PM', startTime: '16:15', endTime: '17:15', durationHrs: 1, period: 'Evening', dayType: 'Weekday' },
];

// Saturday: 6 slots
export const SATURDAY_TIME_SLOTS: TimeSlot[] = [
  { id: 'sat_0800_1000', label: '08:00 AM – 10:00 AM', startTime: '08:00', endTime: '10:00', durationHrs: 2, period: 'Morning', dayType: 'Saturday' },
  { id: 'sat_1000_1200', label: '10:00 AM – 12:00 PM', startTime: '10:00', endTime: '12:00', durationHrs: 2, period: 'Morning', dayType: 'Saturday' },
  { id: 'sat_1200_1300', label: '12:00 PM – 01:00 PM', startTime: '12:00', endTime: '13:00', durationHrs: 1, period: 'Afternoon', dayType: 'Saturday' },
  { id: 'sat_1300_1500', label: '01:00 PM – 03:00 PM', startTime: '13:00', endTime: '15:00', durationHrs: 2, period: 'Afternoon', dayType: 'Saturday' },
  { id: 'sat_1500_1700', label: '03:00 PM – 05:00 PM', startTime: '15:00', endTime: '17:00', durationHrs: 2, period: 'Afternoon', dayType: 'Saturday' },
  { id: 'sat_1700_1800', label: '05:00 PM – 06:00 PM', startTime: '17:00', endTime: '18:00', durationHrs: 1, period: 'Evening', dayType: 'Saturday' },
];

// Sunday: 7 x 1.5-hour slots
export const SUNDAY_TIME_SLOTS: TimeSlot[] = [
  { id: 'sun_0800_0930', label: '08:00 AM – 09:30 AM', startTime: '08:00', endTime: '09:30', durationHrs: 1.5, period: 'Morning', dayType: 'Sunday' },
  { id: 'sun_0930_1100', label: '09:30 AM – 11:00 AM', startTime: '09:30', endTime: '11:00', durationHrs: 1.5, period: 'Morning', dayType: 'Sunday' },
  { id: 'sun_1100_1230', label: '11:00 AM – 12:30 PM', startTime: '11:00', endTime: '12:30', durationHrs: 1.5, period: 'Morning', dayType: 'Sunday' },
  { id: 'sun_1230_1400', label: '12:30 PM – 02:00 PM', startTime: '12:30', endTime: '14:00', durationHrs: 1.5, period: 'Afternoon', dayType: 'Sunday' },
  { id: 'sun_1400_1530', label: '02:00 PM – 03:30 PM', startTime: '14:00', endTime: '15:30', durationHrs: 1.5, period: 'Afternoon', dayType: 'Sunday' },
  { id: 'sun_1530_1700', label: '03:30 PM – 05:00 PM', startTime: '15:30', endTime: '17:00', durationHrs: 1.5, period: 'Afternoon', dayType: 'Sunday' },
  { id: 'sun_1700_1830', label: '05:00 PM – 06:30 PM', startTime: '17:00', endTime: '18:30', durationHrs: 1.5, period: 'Evening', dayType: 'Sunday' },
];

// Legacy fallback mapping for previously created schedules
const LEGACY_TIME_SLOTS: TimeSlot[] = [
  { id: 'slot_0830_1030', label: '08:30 AM – 10:30 AM', startTime: '08:30', endTime: '10:30', durationHrs: 2, period: 'Morning', dayType: 'Weekday' },
  { id: 'slot_1030_1230', label: '10:30 AM – 12:30 PM', startTime: '10:30', endTime: '12:30', durationHrs: 2, period: 'Morning', dayType: 'Weekday' },
  { id: 'slot_1300_1500', label: '01:00 PM – 03:00 PM', startTime: '13:00', endTime: '15:00', durationHrs: 2, period: 'Afternoon', dayType: 'Weekday' },
  { id: 'slot_1500_1700', label: '03:00 PM – 05:00 PM', startTime: '15:00', endTime: '17:00', durationHrs: 2, period: 'Afternoon', dayType: 'Weekday' },
  { id: 'slot_1730_1930', label: '05:30 PM – 07:30 PM', startTime: '17:30', endTime: '19:30', durationHrs: 2, period: 'Evening', dayType: 'Weekday' },
  { id: 'slot_1930_2130', label: '07:30 PM – 09:30 PM', startTime: '19:30', endTime: '21:30', durationHrs: 2, period: 'Evening', dayType: 'Weekday' },
];

export const CAMPUS_TIME_SLOTS: TimeSlot[] = WEEKDAY_TIME_SLOTS;

export const ALL_TIME_SLOTS: TimeSlot[] = [
  ...WEEKDAY_TIME_SLOTS,
  ...SATURDAY_TIME_SLOTS,
  ...SUNDAY_TIME_SLOTS,
  ...LEGACY_TIME_SLOTS,
];

export function getDayScheduleType(dateStr: string): DayScheduleType {
  if (!dateStr) return 'Weekday';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay();
  if (day === 6) return 'Saturday';
  if (day === 0) return 'Sunday';
  return 'Weekday';
}

export function getSlotsForDayName(dayName: string): TimeSlot[] {
  if (dayName === 'Saturday') return SATURDAY_TIME_SLOTS;
  if (dayName === 'Sunday') return SUNDAY_TIME_SLOTS;
  return WEEKDAY_TIME_SLOTS;
}

export function getSlotsForDate(dateStr: string): TimeSlot[] {
  const type = getDayScheduleType(dateStr);
  if (type === 'Saturday') return SATURDAY_TIME_SLOTS;
  if (type === 'Sunday') return SUNDAY_TIME_SLOTS;
  return WEEKDAY_TIME_SLOTS;
}

export const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const ROOM_CATEGORIES = [
  'West Wing Lecture Halls',
  'East Wing Lecture Halls',
  'Technology & Computing Labs',
  'Civil / Engineering Labs',
  'Specialized Practical Labs & Kitchen',
  'Digital & Distance Learning Halls',
  'Auditorium & Institutional Facilities',
  'Virtual / Remote Work',
] as const;

// All 83 Academic Staff from BCAS_ACADEMIC_STAFF_AND_CLASSROOMS.md
export const BCAS_LECTURERS: Lecturer[] = [
  // Biomedical Science (3)
  { id: 'LEC0027', name: 'Dr. Anjali', department: 'Biomedical Science', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email28@bcas.lk' },
  { id: 'LEC0028', name: 'Dr. Dulani', department: 'Biomedical Science', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email29@bcas.lk' },
  { id: 'LEC0026', name: 'Ms. Samitha', department: 'Biomedical Science', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email27@bcas.lk' },

  // Business Management (17)
  { id: 'LEC0104', name: 'Dr. Chethana', department: 'Business Management', designation: 'HOD', rank: 1, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'chathana@bcas.lk' },
  { id: 'LEC0017', name: 'Ms. Jadharshani', department: 'Business Management', designation: 'Senior Lecturer Cum Coordinator', rank: 4, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email18@bcas.lk' },
  { id: 'LEC137', name: 'Mr. Dinesh', department: 'Business Management', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email138@gmail.com' },
  { id: 'LEC0101', name: 'Ms. Niluni', department: 'Business Management', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'niluni@bcas.lk' },
  { id: 'LEC0070', name: 'Ms. Shazna', department: 'Business Management', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email71@gmail.com' },
  { id: 'LEC0077', name: 'Ms. Ayesha', department: 'Business Management', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email78@bcas.lk' },
  { id: 'LEC134', name: 'Ms. Tharushika', department: 'Business Management', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email136@bcas.lk' },
  { id: 'LEC0023', name: 'Mr. Dilan', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email24@bcas.lk' },
  { id: 'LEC0025', name: 'Mr. Lasantha', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email26@bcas.lk' },
  { id: 'LEC142', name: 'Mr. Sasanka', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email143@bcas.lk' },
  { id: 'LEC0024', name: 'Mr. Sudesh', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email25@bcas.lk' },
  { id: 'LEC0080', name: 'Mr. Tharaka', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email80@bcas.lk' },
  { id: 'LEC0083', name: 'Mr. Tharaka Soysa', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email83@bcas.lk' },
  { id: 'LEC0082', name: 'Mr. Vinod', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email82@bcas.lk' },
  { id: 'LEC0021', name: 'Mr. Harendra', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email22@bcas.lk' },
  { id: 'LEC0084', name: 'Ms. Nipunika', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email84@bcas.lk' },
  { id: 'LEC0081', name: 'Prof. Thakshila', department: 'Business Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email81@bcas.lk' },

  // Computing (16)
  { id: 'LEC0006', name: 'Mr. Anis', department: 'Computing', designation: 'HOD', rank: 1, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email5@bcas.lk' },
  { id: 'LEC0002', name: 'Mr. Ravindu', department: 'Computing', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email1@bcas.lk' },
  { id: 'LEC0069', name: 'Mr. S. Moulana', department: 'Computing', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email70@bcas.lk' },
  { id: 'LEC0009', name: 'Ms. Ayeshwery Samarakoon', department: 'Computing', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email9@bcas.lk' },
  { id: 'LEC0013', name: 'Ms. Maleesha', department: 'Computing', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email14@bcas.lk' },
  { id: 'LEC0008', name: 'Ms. Menu', department: 'Computing', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email8@bcas.lk' },
  { id: 'LEC0007', name: 'Ms. Pramodi Thilakarathne', department: 'Computing', designation: 'Assistant Lecturer Cum Coordinator', rank: 6, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email7@bcas.lk' },
  { id: 'LEC0010', name: 'Ms. Sandali Bhagya', department: 'Computing', designation: 'Assistant Lecturer Cum Coordinator', rank: 6, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email10@bcas.lk' },
  { id: 'LEC0003', name: 'Mr. Ramesh', department: 'Computing', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'email2@bcas.lk' },
  { id: 'LEC0005', name: 'Mr. Tharinda Kaushalya', department: 'Computing', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'email4@bcas.lk' },
  { id: 'LEC145', name: 'Ms. Kaushani', department: 'Computing', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'email146@bcas.lk' },
  { id: 'LEC0103', name: 'Ms. Bhagya', department: 'Computing', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'bhagya.b@bcas.lk' },
  { id: 'LEC0012', name: 'Ms. Nadeesha Hansani', department: 'Computing', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'email13@bcas.lk' },
  { id: 'LEC0107', name: 'Ms. Mohana', department: 'Computing', designation: 'Internal Assistant Lecturer', rank: 8, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'mohana@bcas.lk' },
  { id: 'LEC0014', name: 'Ms. Uvindya', department: 'Computing', designation: 'Internal Assistant Lecturer', rank: 8, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'email15@bcas.lk' },
  { id: 'LEC130', name: 'Mr. Vinod', department: 'Computing', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email131@bcas.lk' },

  // Construction & Built Environment (16)
  { id: 'LEC0031', name: 'Mr. Kithsiri', department: 'Construction & Built Environment', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email32@bcas.lk' },
  { id: 'LEC0105', name: 'Ms. Hasara', department: 'Construction & Built Environment', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'hasara@bcas.lk' },
  { id: 'LEC0071', name: 'Ms. Hiruni', department: 'Construction & Built Environment', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email72@bcas.lk' },
  { id: 'LEC0032', name: 'Ms. Rushmika Ebenezer', department: 'Construction & Built Environment', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email33@bcas.lk' },
  { id: 'LEC133', name: 'Ms. Shafroon', department: 'Construction & Built Environment', designation: 'Assistant Lecturer Cum Coordinator', rank: 6, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email135@bcas.lk' },
  { id: 'LEC0093', name: 'Mr. Harsha', department: 'Construction & Built Environment', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'email94@bcas.lk' },
  { id: 'LEC0041', name: 'Mr. Chathuranga', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email42@bcas.lk' },
  { id: 'LEC0040', name: 'Mr. Hasni', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email41@bcas.lk' },
  { id: 'LEC139', name: 'Mr. Kusal', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email140@bcas.lk' },
  { id: 'LEC0034', name: 'Mr. Mayuran', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email35@bcas.lk' },
  { id: 'LEC0039', name: 'Mr. Tharindu Dilshan', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email40@bcas.lk' },
  { id: 'LEC0074', name: 'Ms. Anupama Nipuni', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email74@bcas.lk' },
  { id: 'LEC0037', name: 'Ms. Ashcharya', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email38@bcas.lk' },
  { id: 'LEC0038', name: 'Ms. Chamini', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email39@bcas.lk' },
  { id: 'LEC0035', name: 'Ms. Nipuni', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email36@bcas.lk' },
  { id: 'LEC0075', name: 'Ms. Tharangani', department: 'Construction & Built Environment', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email76@bcas.lk' },

  // Early Childhood Development (2)
  { id: 'LEC0048', name: 'Ms. Nayomi', department: 'Early Childhood Development', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email49@bcas.lk' },
  { id: 'LEC0092', name: 'Ms. Shani', department: 'Early Childhood Development', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email93@bcas.lk' },

  // Hotel Management (9)
  { id: 'LEC0108', name: 'Mr. Tashen', department: 'Hotel Management', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'tashen@bcas.lk' },
  { id: 'LEC0058', name: 'Ms. Alokani', department: 'Hotel Management', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email59@bcas.lk' },
  { id: 'LEC0054', name: 'Ms. Semini', department: 'Hotel Management', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email55@bcas.lk' },
  { id: 'LEC0059', name: 'Chef Nandasri', department: 'Hotel Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email60@bcas.lk' },
  { id: 'LEC0060', name: 'Chef Piyadasa', department: 'Hotel Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email61@bcas.lk' },
  { id: 'LEC0061', name: 'Chef Randeniya', department: 'Hotel Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email62@bcas.lk' },
  { id: 'LEC0022', name: 'Mr. Amesh Neran', department: 'Hotel Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email23@bcas.lk' },
  { id: 'LEC0064', name: 'Mr. Sujeewa', department: 'Hotel Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email65@bcas.lk' },
  { id: 'LEC0062', name: 'Mr. Thilakasiri', department: 'Hotel Management', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email63@bcas.lk' },

  // Languages (7)
  { id: 'LEC0047', name: 'Mr. Chinthaka', department: 'Languages', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email48@bcas.lk' },
  { id: 'LEC0046', name: 'Ms. Disara', department: 'Languages', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email47@bcas.lk' },
  { id: 'LEC0049', name: 'Ms. Chanuki Anjana', department: 'Languages', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'email50@bcas.lk' },
  { id: 'LEC0050', name: 'Mr. Akila', department: 'Languages', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email51@bcas.lk' },
  { id: 'LEC0051', name: 'Ms. Navithma', department: 'Languages', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email52@bcas.lk' },
  { id: 'LEC0086', name: 'Ms. Shobica', department: 'Languages', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email87@bcas.lk' },
  { id: 'LEC0052', name: 'Ms. Shobika', department: 'Languages', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email53@bcas.lk' },

  // Law (7)
  { id: 'LEC0042', name: 'Ms. Rashmi', department: 'Law', designation: 'Deputy HOD', rank: 2, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email43@bcas.lk' },
  { id: 'LEC0044', name: 'Mr. Pranawan', department: 'Law', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email45@bcas.lk' },
  { id: 'LEC0043', name: 'Ms. Sajini', department: 'Law', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email44@bcas.lk' },
  { id: 'EXM001', name: 'Examiner 01', department: 'Law', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'examiner01@bcas.lk' },
  { id: 'EXM002', name: 'Examiner 02', department: 'Law', designation: 'Internal Lecturer', rank: 7, facultyType: 'Internal', normHours: 80, status: 'Active', email: 'examiner02@bcas.lk' },
  { id: 'LEC0045', name: 'Mr. Melwin', department: 'Law', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email46@bcas.lk' },
  { id: 'LEC0076', name: 'Ms. Chathurya', department: 'Law', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email77@bcas.lk' },

  // Nursing (1)
  { id: 'LEC0068', name: 'Ms. Chavika', department: 'Nursing', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email69@bcas.lk' },

  // Psychology (4)
  { id: 'LEC0065', name: 'Ms. Indrachapa', department: 'Psychology', designation: 'Lecturer Cum Coordinator', rank: 5, facultyType: 'Internal', normHours: 64, status: 'Active', email: 'email66@bcas.lk' },
  { id: 'LEC140', name: 'Mr. Sandev', department: 'Psychology', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email141@bcas.lk' },
  { id: 'LEC0067', name: 'Ms. Nethmi', department: 'Psychology', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email68@bcas.lk' },
  { id: 'LEC141', name: 'Ms. Radshwary', department: 'Psychology', designation: 'Visiting Lecturer', rank: 9, facultyType: 'Visiting', normHours: 80, status: 'Active', email: 'email142@bcas.lk' },

  // Unassigned / No Department (1)
  { id: 'LEC136', name: 'Prof. Ruvan', department: 'Unassigned', designation: 'Professor', rank: 3, facultyType: 'Internal', normHours: 48, status: 'Active', email: 'email137@bcas.lk' },
];

// All 39 Classrooms & Lecture Facilities from BCAS_ACADEMIC_STAFF_AND_CLASSROOMS.md
export const BCAS_CLASSROOMS_BASE: ClassroomBase[] = [
  // Civil / Engineering Labs
  { facilityId: 'CR-001', name: 'CIVIL LAB BASE 001 [20]', category: 'Civil / Engineering Labs', defaultCapacity: 20, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-002', name: 'CIVIL LAB BASE 002 [20]', category: 'Civil / Engineering Labs', defaultCapacity: 20, capacityIsSpecified: true, isVirtual: false },

  // West Wing Lecture Halls
  { facilityId: 'CR-003', name: 'WEST 101 (15)', category: 'West Wing Lecture Halls', defaultCapacity: 15, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-004', name: 'WEST 102 (40)', category: 'West Wing Lecture Halls', defaultCapacity: 40, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-005', name: 'WEST 103 (9)', category: 'West Wing Lecture Halls', defaultCapacity: 9, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-006', name: 'WEST 104 (21)', category: 'West Wing Lecture Halls', defaultCapacity: 21, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-007', name: 'WEST 105 (39)', category: 'West Wing Lecture Halls', defaultCapacity: 39, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-008', name: 'WEST 002 (40)', category: 'West Wing Lecture Halls', defaultCapacity: 40, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-009', name: 'WEST 003 (19)', category: 'West Wing Lecture Halls', defaultCapacity: 19, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-010', name: 'WEST 004 (27)', category: 'West Wing Lecture Halls', defaultCapacity: 27, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-011', name: 'WEST 005 (40)', category: 'West Wing Lecture Halls', defaultCapacity: 40, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-025', name: 'WEST 106 (New)', category: 'West Wing Lecture Halls', defaultCapacity: 30, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-026', name: 'WEST 107 (New)', category: 'West Wing Lecture Halls', defaultCapacity: 30, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-027', name: 'WEST 108 (New)', category: 'West Wing Lecture Halls', defaultCapacity: 30, capacityIsSpecified: false, isVirtual: false },

  // Technology & Computing Labs
  { facilityId: 'CR-012', name: 'TECH 001 (30)', category: 'Technology & Computing Labs', defaultCapacity: 30, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-013', name: 'TECH 002 (30)', category: 'Technology & Computing Labs', defaultCapacity: 30, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-014', name: 'TECH 003 (54)', category: 'Technology & Computing Labs', defaultCapacity: 54, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-015', name: 'TECH 004 (40)', category: 'Technology & Computing Labs', defaultCapacity: 40, capacityIsSpecified: true, isVirtual: false },

  // Specialized Practical Labs & Kitchen
  { facilityId: 'CR-016', name: 'EAST 302 (20) Bio medical Lab', category: 'Specialized Practical Labs & Kitchen', defaultCapacity: 20, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-017', name: 'EAST 303 Nursing Lab', category: 'Specialized Practical Labs & Kitchen', defaultCapacity: 24, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-023', name: 'KITCHEN', category: 'Specialized Practical Labs & Kitchen', defaultCapacity: 20, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-032', name: 'Hotel Management room', category: 'Specialized Practical Labs & Kitchen', defaultCapacity: 25, capacityIsSpecified: false, isVirtual: false },

  // East Wing Lecture Halls
  { facilityId: 'CR-018', name: 'EAST 304 (64)', category: 'East Wing Lecture Halls', defaultCapacity: 64, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-019', name: 'EAST 305 (30)', category: 'East Wing Lecture Halls', defaultCapacity: 30, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-020', name: 'EAST 306 (30)', category: 'East Wing Lecture Halls', defaultCapacity: 30, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-021', name: 'EAST 307 (42)', category: 'East Wing Lecture Halls', defaultCapacity: 42, capacityIsSpecified: true, isVirtual: false },
  { facilityId: 'CR-039', name: 'EAST 301', category: 'East Wing Lecture Halls', defaultCapacity: 35, capacityIsSpecified: false, isVirtual: false },

  // Auditorium & Institutional Facilities
  { facilityId: 'CR-022', name: 'Next to Prof. Cabin', category: 'Auditorium & Institutional Facilities', defaultCapacity: 12, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-024', name: 'AUDITORIUM', category: 'Auditorium & Institutional Facilities', defaultCapacity: 180, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-028', name: 'Mini Board Room', category: 'Auditorium & Institutional Facilities', defaultCapacity: 14, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-029', name: 'Main Board Room', category: 'Auditorium & Institutional Facilities', defaultCapacity: 24, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-030', name: 'Counseling Room 01 (Online)', category: 'Auditorium & Institutional Facilities', defaultCapacity: 6, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-031', name: 'Library', category: 'Auditorium & Institutional Facilities', defaultCapacity: 45, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-034', name: 'Chairman office (2nd Floor)', category: 'Auditorium & Institutional Facilities', defaultCapacity: 10, capacityIsSpecified: false, isVirtual: false },

  // Digital & Distance Learning Halls
  { facilityId: 'CR-035', name: 'DL 204 (Study abroad)', category: 'Digital & Distance Learning Halls', defaultCapacity: 25, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-036', name: 'DL next to mini board rm (202)', category: 'Digital & Distance Learning Halls', defaultCapacity: 20, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-037', name: 'DL 203 (TR)', category: 'Digital & Distance Learning Halls', defaultCapacity: 25, capacityIsSpecified: false, isVirtual: false },
  { facilityId: 'CR-038', name: 'DL 205', category: 'Digital & Distance Learning Halls', defaultCapacity: 25, capacityIsSpecified: false, isVirtual: false },

  // Virtual / Remote Work
  { facilityId: 'CR-033', name: 'WFH', category: 'Virtual / Remote Work', defaultCapacity: 200, capacityIsSpecified: false, isVirtual: true },
];

export const ALL_DEPARTMENTS: string[] = [
  'Biomedical Science',
  'Business Management',
  'Computing',
  'Construction & Built Environment',
  'Early Childhood Development',
  'Hotel Management',
  'Languages',
  'Law',
  'Nursing',
  'Psychology',
  'Unassigned',
];

export const DEFAULT_SUBJECT_SUGGESTIONS: Array<{ code: string; name: string; department: string }> = [
  { code: 'COM101', name: 'Software Engineering Fundamentals', department: 'Computing' },
  { code: 'COM204', name: 'Database Systems & Cloud Architecture', department: 'Computing' },
  { code: 'COM305', name: 'Web Application Development', department: 'Computing' },
  { code: 'COM310', name: 'Data Structures & Algorithms', department: 'Computing' },
  { code: 'BMS102', name: 'Human Anatomy & Physiology', department: 'Biomedical Science' },
  { code: 'BMS208', name: 'Clinical Microbiology Lab', department: 'Biomedical Science' },
  { code: 'BUS101', name: 'Principles of Management', department: 'Business Management' },
  { code: 'BUS205', name: 'Financial Accounting & Reporting', department: 'Business Management' },
  { code: 'CVE104', name: 'Structural Mechanics & Materials', department: 'Construction & Built Environment' },
  { code: 'CVE212', name: 'Quantity Surveying Practice', department: 'Construction & Built Environment' },
  { code: 'HTM103', name: 'Culinary Arts & Kitchen Operations', department: 'Hotel Management' },
  { code: 'LAW101', name: 'Constitutional & Administrative Law', department: 'Law' },
  { code: 'LNG101', name: 'Academic English & Communication', department: 'Languages' },
  { code: 'NUR105', name: 'Fundamentals of Nursing Practice', department: 'Nursing' },
  { code: 'PSY102', name: 'Introduction to Cognitive Psychology', department: 'Psychology' },
  { code: 'ECD101', name: 'Child Growth & Development', department: 'Early Childhood Development' },
];

export function getDepartmentPreferredRoomCategory(department: string): string {
  switch (department) {
    case 'Computing':
      return 'Technology & Computing Labs';
    case 'Construction & Built Environment':
      return 'Civil / Engineering Labs';
    case 'Biomedical Science':
    case 'Nursing':
    case 'Hotel Management':
      return 'Specialized Practical Labs & Kitchen';
    default:
      return 'Any';
  }
}

export function getGroupedLecturers(sourceList?: Lecturer[]): Array<{ department: string; lecturers: Lecturer[] }> {
  const list = sourceList ?? BCAS_LECTURERS;
  const map = new Map<string, Lecturer[]>();
  for (const lec of list) {
    const arr = map.get(lec.department) ?? [];
    arr.push(lec);
    map.set(lec.department, arr);
  }
  const allDepts = Array.from(new Set([...ALL_DEPARTMENTS, ...Array.from(map.keys())]));
  return allDepts.filter((d) => map.has(d)).map((department) => ({
    department,
    lecturers: (map.get(department) ?? []).sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.facultyType !== b.facultyType) return a.facultyType === 'Internal' ? -1 : 1;
      return a.name.localeCompare(b.name);
    }),
  }));
}

export interface DepartmentTone {
  text: string;
  bg: string;
  border: string;
  headerBg: string;
  headerText: string;
  bar: string;
  hex: string;
}

export function getDepartmentTone(department: string): DepartmentTone {
  const map: Record<string, DepartmentTone> = {
    'Computing': {
      text: 'text-sky-900',
      bg: 'bg-sky-50',
      border: 'border-sky-200',
      headerBg: 'bg-sky-700',
      headerText: 'text-white',
      bar: 'bg-sky-600',
      hex: '#0284c7',
    },
    'Business Management': {
      text: 'text-indigo-900',
      bg: 'bg-indigo-50',
      border: 'border-indigo-200',
      headerBg: 'bg-indigo-700',
      headerText: 'text-white',
      bar: 'bg-indigo-600',
      hex: '#4f46e5',
    },
    'Biomedical Science': {
      text: 'text-emerald-900',
      bg: 'bg-emerald-50',
      border: 'border-emerald-200',
      headerBg: 'bg-emerald-700',
      headerText: 'text-white',
      bar: 'bg-emerald-600',
      hex: '#059669',
    },
    'Construction & Built Environment': {
      text: 'text-amber-900',
      bg: 'bg-amber-50',
      border: 'border-amber-200',
      headerBg: 'bg-amber-700',
      headerText: 'text-white',
      bar: 'bg-amber-600',
      hex: '#d97706',
    },
    'Hotel Management': {
      text: 'text-orange-900',
      bg: 'bg-orange-50',
      border: 'border-orange-200',
      headerBg: 'bg-orange-700',
      headerText: 'text-white',
      bar: 'bg-orange-600',
      hex: '#ea580c',
    },
    'Law': {
      text: 'text-slate-900',
      bg: 'bg-slate-100',
      border: 'border-slate-300',
      headerBg: 'bg-slate-700',
      headerText: 'text-white',
      bar: 'bg-slate-700',
      hex: '#334155',
    },
    'Languages': {
      text: 'text-cyan-900',
      bg: 'bg-cyan-50',
      border: 'border-cyan-200',
      headerBg: 'bg-cyan-700',
      headerText: 'text-white',
      bar: 'bg-cyan-600',
      hex: '#0891b2',
    },
    'Nursing': {
      text: 'text-teal-900',
      bg: 'bg-teal-50',
      border: 'border-teal-200',
      headerBg: 'bg-teal-700',
      headerText: 'text-white',
      bar: 'bg-teal-600',
      hex: '#0d9488',
    },
    'Psychology': {
      text: 'text-blue-900',
      bg: 'bg-blue-50',
      border: 'border-blue-200',
      headerBg: 'bg-blue-700',
      headerText: 'text-white',
      bar: 'bg-blue-600',
      hex: '#2563eb',
    },
    'Early Childhood Development': {
      text: 'text-rose-900',
      bg: 'bg-rose-50',
      border: 'border-rose-200',
      headerBg: 'bg-rose-700',
      headerText: 'text-white',
      bar: 'bg-rose-600',
      hex: '#e11d48',
    },
  };
  return (
    map[department] ?? {
      text: 'text-slate-800',
      bg: 'bg-slate-50',
      border: 'border-slate-200',
      headerBg: 'bg-slate-600',
      headerText: 'text-white',
      bar: 'bg-slate-600',
      hex: '#475569',
    }
  );
}
