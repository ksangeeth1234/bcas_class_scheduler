import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  Classroom,
  Lecturer,
  ScheduleDoc,
  ScheduleHistoryDoc,
} from '../types';
import {
  getDayScheduleType,
  getDepartmentTone,
  getSlotsForDate,
} from '../data/bcasDirectory';
import {
  currentTimeHHMM,
  formatDateDisplay,
  formatTime12h,
  getLiveClassState,
  timesOverlap,
  todayISO,
} from './schedulerEngine';

export const REPORT_AGENT_NAME = 'ChronoBCAS';

export type ReportType = 'daily' | 'audit' | 'department' | 'halls';
export type ExportFormat = 'pdf' | 'xlsx';

export interface ReportContext {
  reportType: ReportType;
  selectedDate: string; // YYYY-MM-DD (used for daily report)
  rangeStart: string; // YYYY-MM-DD (used for audit/dept/halls)
  rangeEnd: string; // YYYY-MM-DD
  schedules: ScheduleDoc[];
  history: ScheduleHistoryDoc[];
  lecturers: Lecturer[];
  classrooms: Classroom[];
}

export interface ReportStats {
  totalSessions: number;
  completed: number;
  cancelled: number;
  scheduled: number;
  rescheduled: number;
  overdue: number;
  relocated: number;
  totalHours: number;
  totalStudents: number;
  completionRate: number;
  overCapacityCount: number;
  activeHallsCount: number;
  unusedHallsCount: number;
}

const REPORT_TITLES: Record<ReportType, string> = {
  daily: 'Daily Class Schedule Report',
  audit: 'Classes Compliance & Audit Report',
  department: 'Department & Lecturer Utilization Report',
  halls: 'Lecture Hall Capacity & Seat Usage Report',
};

function safeSheetText(val: unknown): string {
  const s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
}

function hexToSoftRgb(hex: string, strength = 0.14): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [241, 245, 249];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Math.round(255 - (255 - r) * strength),
    Math.round(255 - (255 - g) * strength),
    Math.round(255 - (255 - b) * strength),
  ];
}

function getScopedSchedules(ctx: ReportContext): ScheduleDoc[] {
  if (ctx.reportType === 'daily') {
    return ctx.schedules
      .filter((s) => s.scheduleDate === ctx.selectedDate)
      .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.department.localeCompare(b.department));
  }
  return ctx.schedules
    .filter((s) => {
      if (ctx.rangeStart && s.scheduleDate < ctx.rangeStart) return false;
      if (ctx.rangeEnd && s.scheduleDate > ctx.rangeEnd) return false;
      return true;
    })
    .sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate) || a.startTime.localeCompare(b.startTime));
}

export function computeReportStats(ctx: ReportContext): ReportStats {
  const scoped = getScopedSchedules(ctx);
  const today = todayISO();
  const now = currentTimeHHMM();

  let completed = 0;
  let cancelled = 0;
  let scheduled = 0;
  let rescheduled = 0;
  let overdue = 0;
  let relocated = 0;
  let totalHours = 0;
  let totalStudents = 0;
  let overCapacityCount = 0;
  const usedRoomIds = new Set<string>();

  for (const s of scoped) {
    if (s.status === 'Completed') completed++;
    else if (s.status === 'Cancelled') cancelled++;
    else if (s.status === 'Rescheduled') rescheduled++;
    else scheduled++;

    if (getLiveClassState(s, today, now) === 'overdue') overdue++;
    if (s.roomChangeType && s.originalClassroomName) relocated++;
    if (s.status !== 'Cancelled' && s.status !== 'Rescheduled') {
      totalHours += s.totalHours;
      totalStudents += s.enrolledStudents;
      if (s.classType !== 'Online' && s.hallCapacity > 0 && s.enrolledStudents > s.hallCapacity) {
        overCapacityCount++;
      }
      if (s.classroomId) usedRoomIds.add(s.classroomId);
    }
  }

  const actionable = completed + scheduled + rescheduled;
  const completionRate = actionable > 0 ? Math.round((completed / actionable) * 100) : 0;
  const physicalRooms = ctx.classrooms.filter((c) => !c.isVirtual);
  const unusedHallsCount = physicalRooms.filter((r) => !usedRoomIds.has(r.facilityId)).length;

  return {
    totalSessions: scoped.length,
    completed,
    cancelled,
    scheduled,
    rescheduled,
    overdue,
    relocated,
    totalHours: Math.round(totalHours * 10) / 10,
    totalStudents,
    completionRate,
    overCapacityCount,
    activeHallsCount: usedRoomIds.size,
    unusedHallsCount,
  };
}

function buildPeriodLabel(ctx: ReportContext): string {
  if (ctx.reportType === 'daily') {
    return formatDateDisplay(ctx.selectedDate);
  }
  const start = ctx.rangeStart ? formatDateDisplay(ctx.rangeStart) : 'All start';
  const end = ctx.rangeEnd ? formatDateDisplay(ctx.rangeEnd) : 'Latest';
  return `${start}  to  ${end}`;
}

function getFileBaseName(ctx: ReportContext): string {
  const tag = ctx.reportType === 'daily' ? ctx.selectedDate : `${ctx.rangeStart || 'all'}_${ctx.rangeEnd || todayISO()}`;
  return `BCAS_${ctx.reportType}_report_${tag}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function drawPdfHeader(doc: jsPDF, title: string, periodLabel: string, stats: ReportStats) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(17, 34, 56);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('BCAS City Campus Colombo', 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`${title}  ·  ${periodLabel}`, 14, 18.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(125, 211, 252);
  doc.text(`Prepared by ${REPORT_AGENT_NAME}`, pageWidth - 14, 11, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const stamp = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  doc.text(`Generated: ${stamp}`, pageWidth - 14, 18.5, { align: 'right' });

  // Compact KPI summary strip
  const boxY = 32;
  const kpis = [
    { label: 'Total Classes', value: String(stats.totalSessions) },
    { label: 'Completed', value: `${stats.completed} (${stats.completionRate}%)` },
    { label: 'Cancelled', value: String(stats.cancelled) },
    { label: 'Hall Changes', value: String(stats.relocated) },
    { label: 'Teaching Hours', value: `${stats.totalHours}h` },
    { label: 'Over-Capacity', value: String(stats.overCapacityCount) },
  ];
  const gap = 3;
  const boxW = (pageWidth - 28 - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, i) => {
    const x = 14 + i * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, boxY, boxW, 13, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, x + 3, boxY + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(k.value, x + 3, boxY + 10.2);
  });
}

function drawPdfFooters(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Developed by Kavindu Sangeeth Silpage · © 2026  |  ${REPORT_AGENT_NAME} Automated Academic Report`,
      14,
      pageHeight - 6.5
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 6.5, { align: 'right' });
  }
}

function buildDeptRows(scoped: ScheduleDoc[], lecturers: Lecturer[]) {
  const map = new Map<
    string,
    { dept: string; sessions: number; completed: number; cancelled: number; hours: number; staff: number; relocated: number }
  >();
  for (const l of lecturers) {
    if (l.department === 'Unassigned') continue;
    const cur = map.get(l.department) ?? {
      dept: l.department,
      sessions: 0,
      completed: 0,
      cancelled: 0,
      hours: 0,
      staff: 0,
      relocated: 0,
    };
    cur.staff++;
    map.set(l.department, cur);
  }
  for (const s of scoped) {
    const cur = map.get(s.department) ?? {
      dept: s.department,
      sessions: 0,
      completed: 0,
      cancelled: 0,
      hours: 0,
      staff: 0,
      relocated: 0,
    };
    cur.sessions++;
    if (s.status === 'Completed') cur.completed++;
    if (s.status === 'Cancelled') cur.cancelled++;
    if (s.roomChangeType) cur.relocated++;
    if (s.status !== 'Cancelled' && s.status !== 'Rescheduled') cur.hours += s.totalHours;
    map.set(s.department, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.hours - a.hours || a.dept.localeCompare(b.dept));
}

function buildLecturerRows(scoped: ScheduleDoc[], lecturers: Lecturer[]) {
  return lecturers
    .map((l) => {
      const assigned = scoped.filter((s) => s.lecturerId === l.id || s.coLecturerId === l.id);
      const active = assigned.filter((s) => s.status !== 'Cancelled' && s.status !== 'Rescheduled');
      const completed = assigned.filter((s) => s.status === 'Completed').length;
      const cancelled = assigned.filter((s) => s.status === 'Cancelled').length;
      const hours = active.reduce((sum, s) => sum + s.totalHours, 0);
      return {
        code: l.id,
        name: l.name,
        department: l.department,
        type: l.facultyType,
        sessions: assigned.length,
        completed,
        cancelled,
        hours: Math.round(hours * 10) / 10,
        normHours: l.normHours,
      };
    })
    .filter((r) => r.sessions > 0)
    .sort((a, b) => b.hours - a.hours);
}

function buildHallRows(scoped: ScheduleDoc[], classrooms: Classroom[]) {
  return classrooms
    .filter((c) => !c.isVirtual)
    .map((room) => {
      const bookings = scoped.filter(
        (s) => s.classroomId === room.facilityId && s.status !== 'Cancelled' && s.status !== 'Rescheduled'
      );
      const totalHours = bookings.reduce((sum, s) => sum + s.totalHours, 0);
      const totalStudents = bookings.reduce((sum, s) => sum + s.enrolledStudents, 0);
      const avgStudents = bookings.length > 0 ? Math.round(totalStudents / bookings.length) : 0;
      const avgFill =
        bookings.length > 0 && room.capacity > 0 ? Math.round((avgStudents / room.capacity) * 100) : 0;
      const overCap = bookings.filter((s) => s.enrolledStudents > room.capacity).length;
      return {
        id: room.facilityId,
        name: room.name,
        category: room.category,
        capacity: room.capacity,
        status: room.status,
        bookings: bookings.length,
        totalHours: Math.round(totalHours * 10) / 10,
        avgStudents,
        avgFill,
        overCap,
      };
    })
    .sort((a, b) => b.bookings - a.bookings || b.capacity - a.capacity);
}

export function exportReportAsPdf(ctx: ReportContext): string {
  const scoped = getScopedSchedules(ctx);
  const stats = computeReportStats(ctx);
  const title = REPORT_TITLES[ctx.reportType];
  const periodLabel = buildPeriodLabel(ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  drawPdfHeader(doc, title, periodLabel, stats);
  let startY = 50;

  if (ctx.reportType === 'daily') {
    const slots = getSlotsForDate(ctx.selectedDate);
    const dayType = getDayScheduleType(ctx.selectedDate);
    const pageWidth = doc.internal.pageSize.getWidth();
    const marginX = 10;
    const usableW = pageWidth - marginX * 2;
    const hallColW = 38;
    const slotColW = (usableW - hallColW) / Math.max(1, slots.length);

    // Compact legend line above the grid
    const legendY = startY + 1;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${dayType} Schedule Grid  ·  Halls (Top → Bottom) × Time Slots (Left → Right)  ·  Cells are tinted by department`,
      marginX,
      legendY
    );

    const legendItems: Array<{ label: string; color: [number, number, number] }> = [
      { label: 'Free', color: [255, 255, 255] },
      { label: 'Completed', color: [220, 252, 231] },
      { label: 'Cancelled', color: [254, 226, 226] },
      { label: 'Maintenance', color: [226, 232, 240] },
    ];
    let lx = pageWidth - marginX;
    for (let i = legendItems.length - 1; i >= 0; i--) {
      const item = legendItems[i];
      const textW = doc.getTextWidth(item.label);
      lx -= textW;
      doc.setTextColor(51, 65, 85);
      doc.text(item.label, lx, legendY);
      lx -= 4.2;
      doc.setFillColor(item.color[0], item.color[1], item.color[2]);
      doc.setDrawColor(148, 163, 184);
      doc.rect(lx, legendY - 2.3, 3.2, 2.6, 'FD');
      lx -= 4.5;
    }

    // Build rows: all physical lecture halls + Online row if any online sessions exist
    const physicalRooms = ctx.classrooms.filter((c) => !c.isVirtual);
    const onlineSessions = scoped.filter((s) => s.classType === 'Online' || !s.classroomId);

    interface GridRowMeta {
      isMaintenance: boolean;
      cells: Array<{
        text: string;
        fill: [number, number, number];
        textColor: [number, number, number];
        isBold: boolean;
      }>;
    }

    const rowMetas: GridRowMeta[] = [];
    const bodyRows: string[][] = [];

    const buildCell = (
      matching: ScheduleDoc[],
      isMaintenance: boolean
    ): GridRowMeta['cells'][number] => {
      if (isMaintenance) {
        return {
          text: 'Maintenance',
          fill: [226, 232, 240],
          textColor: [71, 85, 105],
          isBold: false,
        };
      }
      if (matching.length === 0) {
        return {
          text: '—',
          fill: [255, 255, 255],
          textColor: [148, 163, 184],
          isBold: false,
        };
      }

      // Prefer non-cancelled, non-rescheduled active sessions first
      const sorted = [...matching].sort((a, b) => {
        const aRank = a.status === 'Cancelled' || a.status === 'Rescheduled' ? 1 : 0;
        const bRank = b.status === 'Cancelled' || b.status === 'Rescheduled' ? 1 : 0;
        return aRank - bRank;
      });
      const primary = sorted[0];

      const lines = sorted.map((s) => {
        const subject = s.subjectLabel || 'Untitled';
        const batch = s.batchName ? ` (${s.batchName})` : '';
        const lec = s.coLecturerName ? `${s.lecturerName} / ${s.coLecturerName}` : s.lecturerName;
        const seats =
          s.classType === 'Online'
            ? 'Virtual'
            : `${s.enrolledStudents}/${s.hallCapacity} seats`;
        const tags: string[] = [];
        if (s.status === 'Completed') tags.push('Done');
        else if (s.status === 'Cancelled') tags.push('CANCELLED');
        else if (s.status === 'Rescheduled') tags.push('Moved slot');
        if (s.roomChangeType && s.originalClassroomName) {
          tags.push(s.roomChangeType === 'temporary' ? 'Temp room' : 'Perm room');
        }
        const tagLine = tags.length > 0 ? `\n[${tags.join(' · ')}]` : '';
        return `${subject}${batch}\n${lec}\n${seats}${tagLine}`;
      });

      let fill: [number, number, number];
      let textColor: [number, number, number] = [15, 23, 42];
      if (primary.status === 'Cancelled') {
        fill = [254, 226, 226];
        textColor = [153, 27, 27];
      } else if (primary.status === 'Completed') {
        fill = [220, 252, 231];
        textColor = [20, 83, 45];
      } else {
        const tone = getDepartmentTone(primary.department);
        fill = hexToSoftRgb(tone.hex, 0.14);
        textColor = [15, 23, 42];
      }

      return {
        text: lines.join('\n---\n'),
        fill,
        textColor,
        isBold: true,
      };
    };

    for (const room of physicalRooms) {
      const isMaint = room.status === 'Maintenance';
      const roomLabel = `${room.name}\n${room.facilityId} · ${room.capacity} seats${isMaint ? ' (Maint.)' : ''}`;
      const cells = slots.map((slot) => {
        const matches = scoped.filter(
          (s) =>
            s.classroomId === room.facilityId &&
            timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime)
        );
        return buildCell(matches, isMaint);
      });
      rowMetas.push({ isMaintenance: isMaint, cells });
      bodyRows.push([roomLabel, ...cells.map((c) => c.text)]);
    }

    if (onlineSessions.length > 0) {
      const cells = slots.map((slot) => {
        const matches = onlineSessions.filter((s) =>
          timesOverlap(s.startTime, s.endTime, slot.startTime, slot.endTime)
        );
        return buildCell(matches, false);
      });
      rowMetas.push({ isMaintenance: false, cells });
      bodyRows.push(['Online / Virtual\nRemote Classes', ...cells.map((c) => c.text)]);
    }

    const headRow = [
      `Lecture Hall\n(${dayType} Slots)`,
      ...slots.map(
        (sl) => `${formatTime12h(sl.startTime)}\n– ${formatTime12h(sl.endTime)}`
      ),
    ];

    const colStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' }> = {
      0: { cellWidth: hallColW, halign: 'left' },
    };
    slots.forEach((_, idx) => {
      colStyles[idx + 1] = { cellWidth: slotColW, halign: 'center' };
    });

    autoTable(doc, {
      startY: legendY + 3,
      head: [headRow],
      body: bodyRows,
      theme: 'grid',
      columnStyles: colStyles,
      headStyles: {
        fillColor: [17, 34, 56],
        textColor: 255,
        fontSize: slots.length >= 9 ? 5.8 : 6.4,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        cellPadding: 1.8,
        lineColor: [30, 58, 95],
        lineWidth: 0.2,
      },
      bodyStyles: {
        fontSize: slots.length >= 9 ? 5.1 : 5.6,
        cellPadding: 1.4,
        valign: 'middle',
        lineColor: [203, 213, 225],
        lineWidth: 0.18,
        overflow: 'linebreak',
      },
      margin: { left: marginX, right: marginX, bottom: 14 },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index === 0) {
          data.cell.styles.halign = 'left';
        }
        if (data.section !== 'body') return;
        const meta = rowMetas[data.row.index];
        if (!meta) return;

        if (data.column.index === 0) {
          data.cell.styles.fillColor = meta.isMaintenance ? [226, 232, 240] : [241, 245, 249];
          data.cell.styles.textColor = [15, 23, 42];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 5.6;
        } else {
          const cellMeta = meta.cells[data.column.index - 1];
          if (cellMeta) {
            data.cell.styles.fillColor = cellMeta.fill;
            data.cell.styles.textColor = cellMeta.textColor;
            data.cell.styles.halign = cellMeta.text === '—' || cellMeta.text === 'Maintenance' ? 'center' : 'left';
            data.cell.styles.fontStyle = cellMeta.text === 'Maintenance' ? 'italic' : 'normal';
          }
        }
      },
    });
  } else if (ctx.reportType === 'audit') {
    const today = todayISO();
    const now = currentTimeHHMM();
    autoTable(doc, {
      startY,
      head: [['Date & Time', 'Module / Batch', 'Lecturer', 'Department', 'Hall / Original', 'Seats', 'Status', 'Audit Flag']],
      body:
        scoped.length > 0
          ? scoped.map((s) => {
              const live = getLiveClassState(s, today, now);
              const flags: string[] = [];
              if (live === 'overdue') flags.push('Unmarked / Overdue');
              if (s.roomChangeType && s.originalClassroomName) {
                flags.push(`Hall Changed (${s.roomChangeType === 'temporary' ? 'Today' : 'Perm'})`);
              }
              if (s.classType !== 'Online' && s.hallCapacity > 0 && s.enrolledStudents > s.hallCapacity) {
                flags.push(`Over Capacity (+${s.enrolledStudents - s.hallCapacity})`);
              }
              if (s.status === 'Cancelled') flags.push('Cancelled');
              return [
                `${s.scheduleDate}\n${formatTime12h(s.startTime)}–${formatTime12h(s.endTime)}`,
                `${s.subjectLabel || 'Untitled'}\n${s.batchName || s.classType}`,
                s.lecturerName,
                s.department,
                s.originalClassroomName
                  ? `${s.classroomName}\n(was ${s.originalClassroomName})`
                  : s.classroomName || 'Online',
                s.classType === 'Online' ? 'Virtual' : `${s.enrolledStudents}/${s.hallCapacity}`,
                s.status,
                flags.length > 0 ? flags.join('; ') : 'Compliant',
              ];
            })
          : [['—', 'No class records found in selected date range.', '—', '—', '—', '—', '—', '—']],
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 7.5 },
      bodyStyles: { fontSize: 7, cellPadding: 2.2, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 14, right: 14, bottom: 16 },
    });

    const filteredHistory = ctx.history.filter((h) => {
      if (ctx.rangeStart && h.originalDate < ctx.rangeStart && h.newDate < ctx.rangeStart) return false;
      if (ctx.rangeEnd && h.originalDate > ctx.rangeEnd && h.newDate > ctx.rangeEnd) return false;
      return true;
    });

    if (filteredHistory.length > 0) {
      const nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY;
      startY = nextY + 8;
      if (startY > 170) {
        doc.addPage();
        startY = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(`Reschedule & Hall Relocation Audit Trail (${filteredHistory.length})`, 14, startY);

      autoTable(doc, {
        startY: startY + 3,
        head: [['Schedule ID', 'Original Date & Time', 'New Date & Time', 'Change Reason / Details']],
        body: filteredHistory.map((h) => [
          h.scheduleId,
          `${h.originalDate} · ${h.originalTimeRange}`,
          `${h.newDate} · ${h.newTimeRange}`,
          h.reason || '—',
        ]),
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.5 },
        bodyStyles: { fontSize: 7, cellPadding: 2, textColor: [30, 41, 59] },
        margin: { left: 14, right: 14, bottom: 16 },
      });
    }
  } else if (ctx.reportType === 'department') {
    const deptRows = buildDeptRows(scoped, ctx.lecturers);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Department Summary', 14, startY);
    autoTable(doc, {
      startY: startY + 3,
      head: [['Department', 'Staff Count', 'Total Classes', 'Completed', 'Cancelled', 'Hall Changes', 'Active Hours']],
      body: deptRows.map((d) => [
        d.dept,
        String(d.staff),
        String(d.sessions),
        String(d.completed),
        String(d.cancelled),
        String(d.relocated),
        `${Math.round(d.hours * 10) / 10}h`,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.4, cellPadding: 2.3 },
      margin: { left: 14, right: 14, bottom: 16 },
    });

    const lecRows = buildLecturerRows(scoped, ctx.lecturers);
    const nextY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY;
    startY = nextY + 8;
    if (startY > 170) {
      doc.addPage();
      startY = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`Lecturer Workload Breakdown (${lecRows.length} active)`, 14, startY);
    autoTable(doc, {
      startY: startY + 3,
      head: [['Code', 'Lecturer', 'Department', 'Type', 'Classes', 'Completed', 'Cancelled', 'Hours', 'Monthly Norm']],
      body:
        lecRows.length > 0
          ? lecRows.map((l) => [
              l.code,
              l.name,
              l.department,
              l.type,
              String(l.sessions),
              String(l.completed),
              String(l.cancelled),
              `${l.hours}h`,
              l.type === 'Internal' ? `${l.normHours}h` : 'Flexible',
            ])
          : [['—', 'No lecturer activity found in this period.', '—', '—', '—', '—', '—', '—', '—']],
      theme: 'striped',
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.5 },
      bodyStyles: { fontSize: 7.1, cellPadding: 2 },
      margin: { left: 14, right: 14, bottom: 16 },
    });
  } else {
    const hallRows = buildHallRows(scoped, ctx.classrooms);
    autoTable(doc, {
      startY,
      head: [['Facility ID', 'Lecture Hall / Lab', 'Category', 'Capacity', 'Status', 'Bookings', 'Hours Used', 'Avg Students', 'Avg Fill %', 'Over-Cap']],
      body: hallRows.map((h) => [
        h.id,
        h.name,
        h.category,
        String(h.capacity),
        h.status,
        String(h.bookings),
        `${h.totalHours}h`,
        String(h.avgStudents),
        `${h.avgFill}%`,
        String(h.overCap),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 7.5 },
      bodyStyles: { fontSize: 7.1, cellPadding: 2.1 },
      margin: { left: 14, right: 14, bottom: 16 },
    });
  }

  drawPdfFooters(doc);
  const fileName = `${getFileBaseName(ctx)}.pdf`;
  doc.save(fileName);
  return fileName;
}

export function exportReportAsExcel(ctx: ReportContext): string {
  const scoped = getScopedSchedules(ctx);
  const stats = computeReportStats(ctx);
  const wb = XLSX.utils.book_new();
  const title = REPORT_TITLES[ctx.reportType];
  const periodLabel = buildPeriodLabel(ctx);

  // Sheet 1: Summary
  const summaryRows = [
    ['Report Title', title],
    ['Generated By', REPORT_AGENT_NAME],
    ['Period', periodLabel],
    ['Generated At', new Date().toLocaleString('en-GB')],
    [''],
    ['Metric', 'Value'],
    ['Total Classes', stats.totalSessions],
    ['Scheduled', stats.scheduled],
    ['Completed', stats.completed],
    ['Cancelled', stats.cancelled],
    ['Rescheduled', stats.rescheduled],
    ['Overdue / Unmarked', stats.overdue],
    ['Hall Relocations', stats.relocated],
    ['Completion Rate (%)', stats.completionRate],
    ['Total Active Teaching Hours', stats.totalHours],
    ['Total Student Seatings', stats.totalStudents],
    ['Over-Capacity Sessions', stats.overCapacityCount],
    ['Physical Halls Used', stats.activeHallsCount],
    ['Unused Physical Halls', stats.unusedHallsCount],
    [''],
    ['Credit', 'Developed by Kavindu Sangeeth Silpage · © 2026'],
  ];
  const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
  summaryWs['!cols'] = [{ wch: 30 }, { wch: 46 }];
  XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary');

  if (ctx.reportType === 'daily' || ctx.reportType === 'audit') {
    const today = todayISO();
    const now = currentTimeHHMM();
    const rows = scoped.map((s) => {
      const live = getLiveClassState(s, today, now);
      const flags: string[] = [];
      if (live === 'overdue') flags.push('Unmarked / Overdue');
      if (s.roomChangeType && s.originalClassroomName) {
        flags.push(`Hall Changed (${s.roomChangeType === 'temporary' ? 'This day only' : 'Permanent'})`);
      }
      if (s.classType !== 'Online' && s.hallCapacity > 0 && s.enrolledStudents > s.hallCapacity) {
        flags.push('Over Capacity');
      }
      return {
        Date: s.scheduleDate,
        Day: s.dayName,
        'Start Time': formatTime12h(s.startTime),
        'End Time': formatTime12h(s.endTime),
        Hours: s.totalHours,
        'Module / Subject': safeSheetText(s.subjectLabel),
        Batch: safeSheetText(s.batchName),
        Lecturer: safeSheetText(s.lecturerName),
        'Co-Lecturer': safeSheetText(s.coLecturerName),
        Department: safeSheetText(s.department),
        'Class Type': s.classType,
        'Current Hall': safeSheetText(s.classroomName || 'Online'),
        'Original Hall': safeSheetText(s.originalClassroomName || ''),
        'Hall Change Scope': s.roomChangeType || '',
        'Enrolled Students': s.enrolledStudents,
        'Hall Capacity': s.hallCapacity,
        'Seats Free': s.classType === 'Online' ? 'Virtual' : Math.max(0, s.hallCapacity - s.enrolledStudents),
        Status: s.status,
        'Audit Flags': flags.length > 0 ? flags.join('; ') : 'Compliant',
        Notes: safeSheetText(s.notes),
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Message: 'No scheduled classes in selected period.' }]);
    ws['!cols'] = Array(20).fill({ wch: 18 });
    XLSX.utils.book_append_sheet(wb, ws, ctx.reportType === 'daily' ? 'Daily Schedules' : 'Class Audit');

    if (ctx.reportType === 'audit') {
      const filteredHistory = ctx.history.filter((h) => {
        if (ctx.rangeStart && h.originalDate < ctx.rangeStart && h.newDate < ctx.rangeStart) return false;
        if (ctx.rangeEnd && h.originalDate > ctx.rangeEnd && h.newDate > ctx.rangeEnd) return false;
        return true;
      });
      const hRows = filteredHistory.map((h) => ({
        'Schedule ID': h.scheduleId,
        'Original Date': h.originalDate,
        'Original Time': h.originalTimeRange,
        'New Date': h.newDate,
        'New Time': h.newTimeRange,
        Reason: safeSheetText(h.reason),
      }));
      const hWs = XLSX.utils.json_to_sheet(hRows.length > 0 ? hRows : [{ Message: 'No reschedule or relocation logs.' }]);
      hWs['!cols'] = [{ wch: 24 }, { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 18 }, { wch: 44 }];
      XLSX.utils.book_append_sheet(wb, hWs, 'Audit History');
    }
  } else if (ctx.reportType === 'department') {
    const deptRows = buildDeptRows(scoped, ctx.lecturers).map((d) => ({
      Department: safeSheetText(d.dept),
      'Staff Count': d.staff,
      'Total Classes': d.sessions,
      Completed: d.completed,
      Cancelled: d.cancelled,
      'Hall Changes': d.relocated,
      'Active Hours': Math.round(d.hours * 10) / 10,
    }));
    const dWs = XLSX.utils.json_to_sheet(deptRows);
    dWs['!cols'] = [{ wch: 32 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, dWs, 'Departments');

    const lecRows = buildLecturerRows(scoped, ctx.lecturers).map((l) => ({
      Code: l.code,
      Lecturer: safeSheetText(l.name),
      Department: safeSheetText(l.department),
      Type: l.type,
      Classes: l.sessions,
      Completed: l.completed,
      Cancelled: l.cancelled,
      'Hours Scheduled': l.hours,
      'Monthly Norm': l.type === 'Internal' ? l.normHours : 'Flexible',
    }));
    const lWs = XLSX.utils.json_to_sheet(lecRows.length > 0 ? lecRows : [{ Message: 'No active lecturer records.' }]);
    lWs['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 28 }, { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, lWs, 'Lecturers');
  } else {
    const hallRows = buildHallRows(scoped, ctx.classrooms).map((h) => ({
      'Facility ID': h.id,
      Name: safeSheetText(h.name),
      Category: safeSheetText(h.category),
      'Seat Capacity': h.capacity,
      Status: h.status,
      Bookings: h.bookings,
      'Total Hours': h.totalHours,
      'Avg Students': h.avgStudents,
      'Avg Fill %': h.avgFill,
      'Over-Capacity Alerts': h.overCap,
    }));
    const hWs = XLSX.utils.json_to_sheet(hallRows);
    hWs['!cols'] = [{ wch: 12 }, { wch: 32 }, { wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, hWs, 'Hall Usage');
  }

  const fileName = `${getFileBaseName(ctx)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
