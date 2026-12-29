import ExcelJS from 'exceljs';
import { getDepartmentTone, getGroupedLecturers } from '../data/bcasDirectory';
import {
  formatRosterShiftSummary,
  getLecturerRoster,
  getOffDaysList,
  ORDERED_WEEK_DAYS,
  shortDayName,
} from '../data/lecturerRosters';
import { calculateLecturerMonthlyWorkload } from './schedulerEngine';
import { Lecturer, ScheduleDoc } from '../types';

export interface ExportStaffDirectoryOptions {
  lecturers: Lecturer[]; // Subset (filtered or full) to export
  allLecturers: Lecturer[]; // Full list for accurate workload lookup
  schedules: ScheduleDoc[];
  monthRef: string; // YYYY-MM
  filterLabel?: string; // e.g. "Department: Computing · Internal"
}

const RANK_LABELS: Record<number, string> = {
  1: 'HOD',
  2: 'Deputy HOD',
  3: 'Professor',
  4: 'Senior Lecturer Cum Coordinator',
  5: 'Lecturer Cum Coordinator',
  6: 'Asst. Lecturer Cum Coordinator',
  7: 'Internal Lecturer',
  8: 'Internal Assistant Lecturer',
  9: 'Visiting Lecturer',
};

const PALETTE = {
  navy: 'FF112238',
  navyMid: 'FF1E3A5F',
  navySoft: 'FFEAF0F7',
  white: 'FFFFFFFF',
  zebra: 'FFF8FAFC',
  subtotalBg: 'FFF1F5F9',
  borderLight: 'FFE2E8F0',
  borderMid: 'FFCBD5E1',
  borderDark: 'FF94A3B8',
  textPrimary: 'FF0F172A',
  textSecondary: 'FF475569',
  textMuted: 'FF64748B',
  emeraldBg: 'FFECFDF5',
  emeraldText: 'FF065F46',
  emeraldBorder: 'FFA7F3D0',
  amberBg: 'FFFFFBEB',
  amberText: 'FF92400E',
  amberBorder: 'FFFDE68A',
  roseBg: 'FFFFF1F2',
  roseText: 'FF9F1239',
  roseBorder: 'FFFECDD3',
  skyBg: 'FFF0F9FF',
  skyText: 'FF075985',
  skyBorder: 'FFBAE6FD',
  indigoBg: 'FFEEF2FF',
  indigoText: 'FF3730A3',
};

const FONT_FAMILY = 'Calibri';

function hexToArgb(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase();
  return clean.length === 6 ? `FF${clean}` : 'FF1E3A5F';
}

/** Blends a #RRGGBB hex color with white at the given alpha (0..1) and returns ARGB. */
function tintHex(hex: string, alpha = 0.11): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 30;
  const g = parseInt(clean.slice(2, 4), 16) || 58;
  const b = parseInt(clean.slice(4, 6), 16) || 95;
  const blend = (c: number) => Math.round(c * alpha + 255 * (1 - alpha));
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `FF${toHex(blend(r))}${toHex(blend(g))}${toHex(blend(b))}`;
}

function thinBorder(color = PALETTE.borderLight): ExcelJS.Border {
  return { style: 'thin', color: { argb: color } };
}

function medBorder(color = PALETTE.navy): ExcelJS.Border {
  return { style: 'medium', color: { argb: color } };
}

function boxBorder(color = PALETTE.borderLight): Partial<ExcelJS.Borders> {
  const b = thinBorder(color);
  return { top: b, bottom: b, left: b, right: b };
}

function fillSolid(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function formatMonthTitle(monthRef: string): string {
  const [yStr, mStr] = monthRef.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 1;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function formatExportTimestamp(): string {
  return new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function applyTitleBanner(
  ws: ExcelJS.Worksheet,
  totalCols: number,
  title: string,
  subtitle: string
): void {
  ws.mergeCells(1, 1, 1, totalCols);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: FONT_FAMILY, size: 15, bold: true, color: { argb: PALETTE.white } };
  titleCell.fill = fillSolid(PALETTE.navy);
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 34;

  ws.mergeCells(2, 1, 2, totalCols);
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = { name: FONT_FAMILY, size: 9.5, italic: true, color: { argb: 'FFDBEAFE' } };
  subCell.fill = fillSolid(PALETTE.navyMid);
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 8;
}

function applyFooterRow(ws: ExcelJS.Worksheet, rowIdx: number, totalCols: number): void {
  ws.mergeCells(rowIdx, 1, rowIdx, totalCols);
  const cell = ws.getCell(rowIdx, 1);
  cell.value =
    'BCAS Campus Scheduler  ·  Academic Staff Directory Export  ·  Developed by Kavindu Sangeeth Silpage · © 2026';
  cell.font = { name: FONT_FAMILY, size: 8.5, italic: true, color: { argb: PALETTE.textMuted } };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(rowIdx).height = 20;
}

function configurePrintSetup(ws: ExcelJS.Worksheet, printTitleRows?: string): void {
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    printTitlesRow: printTitleRows,
  };
  ws.views = [{ showGridLines: false }];
}

interface EnrichedStaffRow {
  lecturer: Lecturer;
  officialName: string;
  roleLabel: string;
  workingSummary: string;
  offDaysLabel: string;
  hasRoster: boolean;
  normHours: number;
  scheduledHours: number;
  sessionCount: number;
  percentage: number;
  statusLabel: string;
  dayCells: Record<string, string>; // Monday..Sunday -> "08:30–17:30" or "OFF" or ""
}

function enrichStaff(
  lecturer: Lecturer,
  monthRef: string,
  schedules: ScheduleDoc[],
  allLecturers: Lecturer[]
): EnrichedStaffRow {
  const dateForWorkload = `${monthRef}-01`;
  const wl = calculateLecturerMonthlyWorkload(
    lecturer.id,
    dateForWorkload,
    schedules,
    undefined,
    allLecturers
  );
  const roster = getLecturerRoster(lecturer);
  const isInternal = lecturer.facultyType === 'Internal';
  const offDays = roster ? getOffDaysList(roster).map(shortDayName) : [];

  const dayCells: Record<string, string> = {};
  for (const day of ORDERED_WEEK_DAYS) {
    if (!roster) {
      dayCells[day] = '';
    } else {
      const win = roster.shifts[day];
      dayCells[day] = win ? `${win.start}–${win.end}` : 'OFF';
    }
  }

  let statusLabel = 'Visiting';
  if (isInternal) {
    if (wl.percentage >= 100) statusLabel = 'Norm Met';
    else if (wl.totalHours > 0) statusLabel = 'In Progress';
    else statusLabel = 'No Hours';
  }

  return {
    lecturer,
    officialName: roster?.fullName ?? lecturer.name,
    roleLabel: lecturer.designation || RANK_LABELS[lecturer.rank] || 'Lecturer',
    workingSummary: roster ? formatRosterShiftSummary(roster) : 'Not Assigned',
    offDaysLabel: roster ? (offDays.length > 0 ? offDays.join(', ') : 'None') : '—',
    hasRoster: Boolean(roster),
    normHours: isInternal ? lecturer.normHours : 0,
    scheduledHours: Math.round(wl.totalHours * 100) / 100,
    sessionCount: wl.sessionCount,
    percentage: wl.percentage,
    statusLabel,
    dayCells,
  };
}

function styleTypeCell(cell: ExcelJS.Cell, facultyType: string): void {
  const isInternal = facultyType === 'Internal';
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  cell.fill = fillSolid(isInternal ? PALETTE.indigoBg : PALETTE.subtotalBg);
  cell.font = {
    name: FONT_FAMILY,
    size: 9.5,
    bold: isInternal,
    color: { argb: isInternal ? PALETTE.indigoText : PALETTE.textSecondary },
  };
}

function styleStatusCell(cell: ExcelJS.Cell, status: string): void {
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  if (status === 'Norm Met') {
    cell.fill = fillSolid(PALETTE.emeraldBg);
    cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.emeraldText } };
  } else if (status === 'In Progress') {
    cell.fill = fillSolid(PALETTE.amberBg);
    cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.amberText } };
  } else if (status === 'No Hours') {
    cell.fill = fillSolid(PALETTE.roseBg);
    cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.roseText } };
  } else {
    cell.fill = fillSolid(PALETTE.subtotalBg);
    cell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: PALETTE.textSecondary } };
  }
}

export async function exportStaffDirectoryExcel(options: ExportStaffDirectoryOptions): Promise<string> {
  const { lecturers, allLecturers, schedules, monthRef, filterLabel } = options;
  const grouped = getGroupedLecturers(lecturers);
  const monthLabel = formatMonthTitle(monthRef);
  const exportedAt = formatExportTimestamp();
  const scopeText = filterLabel ? `Scope: ${filterLabel}` : 'Scope: All Academic Staff';
  const subtitle = `Workload Month: ${monthLabel}   |   ${scopeText}   |   Total Staff: ${lecturers.length}   |   Exported: ${exportedAt}`;

  const enrichedGroups = grouped.map((g) => ({
    department: g.department,
    rows: g.lecturers.map((l) => enrichStaff(l, monthRef, schedules, allLecturers)),
  }));
  const allRows = enrichedGroups.flatMap((g) => g.rows);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'BCAS Campus Scheduler';
  wb.lastModifiedBy = 'BCAS Campus Scheduler';
  wb.created = new Date();
  wb.modified = new Date();

  // =========================================================================
  // SHEET 1: Executive Summary
  // =========================================================================
  const wsSum = wb.addWorksheet('Executive Summary', {
    properties: { tabColor: { argb: PALETTE.navy } },
  });
  configurePrintSetup(wsSum);
  const sumCols = 10;
  applyTitleBanner(wsSum, sumCols, 'BCAS CAMPUS — ACADEMIC STAFF DIRECTORY SUMMARY', subtitle);

  wsSum.columns = [
    { width: 5 },  // #
    { width: 32 }, // Department
    { width: 12 }, // Total Staff
    { width: 11 }, // Internal
    { width: 11 }, // Visiting
    { width: 28 }, // Head / Senior Lead
    { width: 16 }, // Monthly Norm (h)
    { width: 16 }, // Scheduled Hrs (h)
    { width: 11 }, // Sessions
    { width: 13 }, // Norm %
  ];

  const totalInternal = allRows.filter((r) => r.lecturer.facultyType === 'Internal').length;
  const totalVisiting = allRows.length - totalInternal;
  const totalNorm = allRows.reduce((s, r) => s + r.normHours, 0);
  const totalSched = Math.round(allRows.reduce((s, r) => s + r.scheduledHours, 0) * 100) / 100;
  const internalSched =
    Math.round(
      allRows
        .filter((r) => r.lecturer.facultyType === 'Internal')
        .reduce((s, r) => s + r.scheduledHours, 0) * 100
    ) / 100;

  // KPI Card Strip (Rows 4..5)
  const kpis: Array<{
    colStart: number;
    colEnd: number;
    label: string;
    value: string | number;
    numFmt?: string;
    accent: string;
    bg: string;
  }> = [
    { colStart: 1, colEnd: 2, label: 'TOTAL STAFF', value: allRows.length, numFmt: '#,##0', accent: PALETTE.navy, bg: PALETTE.navySoft },
    { colStart: 3, colEnd: 4, label: 'DEPARTMENTS', value: enrichedGroups.length, numFmt: '#,##0', accent: 'FF0284C7', bg: PALETTE.skyBg },
    { colStart: 5, colEnd: 5, label: 'INTERNAL', value: totalInternal, numFmt: '#,##0', accent: 'FF3730A3', bg: PALETTE.indigoBg },
    { colStart: 6, colEnd: 6, label: 'VISITING', value: totalVisiting, numFmt: '#,##0', accent: PALETTE.textSecondary, bg: PALETTE.subtotalBg },
    { colStart: 7, colEnd: 8, label: 'INTERNAL NORM (HRS)', value: totalNorm, numFmt: '#,##0.0', accent: PALETTE.amberText, bg: PALETTE.amberBg },
    { colStart: 9, colEnd: 10, label: 'SCHEDULED (HRS)', value: totalSched, numFmt: '#,##0.0', accent: PALETTE.emeraldText, bg: PALETTE.emeraldBg },
  ];

  wsSum.getRow(4).height = 28;
  wsSum.getRow(5).height = 18;
  for (const k of kpis) {
    if (k.colEnd > k.colStart) {
      wsSum.mergeCells(4, k.colStart, 4, k.colEnd);
      wsSum.mergeCells(5, k.colStart, 5, k.colEnd);
    }
    const vCell = wsSum.getCell(4, k.colStart);
    vCell.value = k.value;
    if (k.numFmt) vCell.numFmt = k.numFmt;
    vCell.font = { name: FONT_FAMILY, size: 16, bold: true, color: { argb: k.accent } };
    vCell.fill = fillSolid(k.bg);
    vCell.alignment = { vertical: 'bottom', horizontal: 'center' };

    const lCell = wsSum.getCell(5, k.colStart);
    lCell.value = k.label;
    lCell.font = { name: FONT_FAMILY, size: 8, bold: true, color: { argb: PALETTE.textSecondary } };
    lCell.fill = fillSolid(k.bg);
    lCell.alignment = { vertical: 'top', horizontal: 'center' };

    for (let c = k.colStart; c <= k.colEnd; c++) {
      wsSum.getCell(4, c).border = {
        top: { style: 'medium', color: { argb: k.accent } },
        left: c === k.colStart ? thinBorder(PALETTE.borderMid) : undefined,
        right: c === k.colEnd ? thinBorder(PALETTE.borderMid) : undefined,
      };
      wsSum.getCell(5, c).border = {
        bottom: thinBorder(PALETTE.borderMid),
        left: c === k.colStart ? thinBorder(PALETTE.borderMid) : undefined,
        right: c === k.colEnd ? thinBorder(PALETTE.borderMid) : undefined,
      };
    }
  }

  wsSum.getRow(6).height = 14;

  // Section header
  wsSum.mergeCells(7, 1, 7, sumCols);
  const secCell = wsSum.getCell(7, 1);
  secCell.value = `DEPARTMENT BREAKDOWN  (${monthLabel})`;
  secCell.font = { name: FONT_FAMILY, size: 11, bold: true, color: { argb: PALETTE.navy } };
  secCell.alignment = { vertical: 'middle', horizontal: 'left' };
  wsSum.getRow(7).height = 22;

  // Table Headers (Row 8)
  const sumHeaders = [
    '#',
    'Department',
    'Total Staff',
    'Internal',
    'Visiting',
    'Head / Senior Lead',
    'Internal Norm (h)',
    'Scheduled (h)',
    'Sessions',
    'Internal %',
  ];
  const sumHeaderRow = wsSum.getRow(8);
  sumHeaderRow.height = 28;
  sumHeaders.forEach((h, i) => {
    const cell = sumHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.white } };
    cell.fill = fillSolid(PALETTE.navy);
    cell.alignment = {
      vertical: 'middle',
      horizontal: i === 1 || i === 5 ? 'left' : i === 0 || i === 2 || i === 3 || i === 4 || i === 8 ? 'center' : 'right',
      wrapText: true,
    };
    cell.border = {
      top: medBorder(PALETTE.navy),
      bottom: medBorder(PALETTE.navy),
      left: thinBorder('FF2C4A6E'),
      right: thinBorder('FF2C4A6E'),
    };
  });

  const deptStartRow = 9;
  enrichedGroups.forEach((g, idx) => {
    const rIdx = deptStartRow + idx;
    const row = wsSum.getRow(rIdx);
    row.height = 22;
    const tone = getDepartmentTone(g.department);
    const deptColor = hexToArgb(tone.hex);
    const bg = idx % 2 === 1 ? PALETTE.zebra : PALETTE.white;

    const internalList = g.rows.filter((x) => x.lecturer.facultyType === 'Internal');
    const visitingCount = g.rows.length - internalList.length;
    const deptNorm = internalList.reduce((s, x) => s + x.normHours, 0);
    const deptSched = Math.round(g.rows.reduce((s, x) => s + x.scheduledHours, 0) * 100) / 100;
    const deptInternalSched = internalList.reduce((s, x) => s + x.scheduledHours, 0);
    const deptSessions = g.rows.reduce((s, x) => s + x.sessionCount, 0);
    const lead = g.rows[0]?.lecturer.name ?? '—';
    const pctVal = deptNorm > 0 ? deptInternalSched / deptNorm : null;

    const vals: Array<string | number | null> = [
      idx + 1,
      g.department === 'Unassigned' ? 'Unassigned / No Department' : g.department,
      g.rows.length,
      internalList.length,
      visitingCount,
      lead,
      deptNorm,
      deptSched,
      deptSessions,
      pctVal,
    ];

    vals.forEach((v, ci) => {
      const cell = row.getCell(ci + 1);
      cell.value = v === null ? '—' : v;
      cell.fill = fillSolid(bg);
      cell.border = boxBorder(PALETTE.borderLight);
      cell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: PALETTE.textPrimary } };

      if (ci === 0) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textMuted } };
        cell.border = { ...cell.border, left: { style: 'thick', color: { argb: deptColor } } };
      } else if (ci === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.textPrimary } };
      } else if (ci === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: PALETTE.textSecondary } };
      } else if (ci === 2 || ci === 3 || ci === 4 || ci === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (ci === 6 || ci === 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '#,##0.0';
      } else if (ci === 9) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        if (pctVal !== null) {
          cell.numFmt = '0%';
          if (pctVal >= 1) {
            cell.fill = fillSolid(PALETTE.emeraldBg);
            cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.emeraldText } };
          } else if (pctVal > 0) {
            cell.fill = fillSolid(PALETTE.amberBg);
            cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.amberText } };
          } else {
            cell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: PALETTE.textMuted } };
          }
        }
      }
    });
  });

  // Grand Total row with live Excel formulas
  const deptEndRow = deptStartRow + Math.max(0, enrichedGroups.length - 1);
  const totalRowIdx = deptStartRow + enrichedGroups.length;
  const totalRow = wsSum.getRow(totalRowIdx);
  totalRow.height = 25;

  const hasGroups = enrichedGroups.length > 0;
  totalRow.getCell(1).value = '';
  totalRow.getCell(2).value = 'GRAND TOTAL';
  totalRow.getCell(3).value = hasGroups ? { formula: `SUM(C${deptStartRow}:C${deptEndRow})` } : 0;
  totalRow.getCell(4).value = hasGroups ? { formula: `SUM(D${deptStartRow}:D${deptEndRow})` } : 0;
  totalRow.getCell(5).value = hasGroups ? { formula: `SUM(E${deptStartRow}:E${deptEndRow})` } : 0;
  totalRow.getCell(6).value = `${enrichedGroups.length} Department${enrichedGroups.length === 1 ? '' : 's'}`;
  totalRow.getCell(7).value = hasGroups ? { formula: `SUM(G${deptStartRow}:G${deptEndRow})` } : 0;
  totalRow.getCell(8).value = hasGroups ? { formula: `SUM(H${deptStartRow}:H${deptEndRow})` } : 0;
  totalRow.getCell(9).value = hasGroups ? { formula: `SUM(I${deptStartRow}:I${deptEndRow})` } : 0;
  totalRow.getCell(10).value = totalNorm > 0 ? internalSched / totalNorm : 0;

  for (let c = 1; c <= sumCols; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = fillSolid(PALETTE.navy);
    cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: PALETTE.white } };
    cell.border = { top: medBorder(PALETTE.navy), bottom: medBorder(PALETTE.navy) };
    if (c === 2 || c === 6) cell.alignment = { vertical: 'middle', horizontal: 'left' };
    else if (c === 3 || c === 4 || c === 5 || c === 9) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.numFmt = '#,##0';
    } else if (c === 7 || c === 8) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = '#,##0.0';
    } else if (c === 10) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = '0%';
    }
  }

  // Note explaining Internal % calculation
  wsSum.mergeCells(totalRowIdx + 2, 1, totalRowIdx + 2, sumCols);
  const noteCell = wsSum.getCell(totalRowIdx + 2, 1);
  noteCell.value =
    'Note: "Internal %" measures Internal faculty scheduled hours against their monthly norm hours (excludes flexible Visiting lecturer hours). Visit the "Department Directory", "Filterable Master List", and "Weekly Roster Matrix" tabs for complete staff & shift details.';
  noteCell.font = { name: FONT_FAMILY, size: 9, italic: true, color: { argb: PALETTE.textSecondary } };
  noteCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  wsSum.getRow(totalRowIdx + 2).height = 28;

  applyFooterRow(wsSum, totalRowIdx + 4, sumCols);

  // =========================================================================
  // SHEET 2: Department Directory (Grouped & Print-Ready)
  // =========================================================================
  const wsDept = wb.addWorksheet('Department Directory', {
    properties: { tabColor: { argb: 'FF0284C7' } },
  });
  configurePrintSetup(wsDept, '1:4');
  const deptCols = 14;
  applyTitleBanner(wsDept, deptCols, 'BCAS CAMPUS — ACADEMIC STAFF DIRECTORY (BY DEPARTMENT)', subtitle);

  wsDept.columns = [
    { width: 5 },  // #
    { width: 11 }, // Code
    { width: 22 }, // Display Name
    { width: 32 }, // Official Full Name
    { width: 28 }, // Designation / Role
    { width: 11 }, // Type
    { width: 34 }, // Working Days & Shifts
    { width: 14 }, // Off Days
    { width: 13 }, // Norm (h)
    { width: 13 }, // Scheduled (h)
    { width: 10 }, // Sessions
    { width: 10 }, // Norm %
    { width: 13 }, // Status
    { width: 28 }, // Email
  ];

  const dirHeaders = [
    '#',
    'Code',
    'Display Name',
    'Official Full Name',
    'Designation / Role',
    'Type',
    'Working Days & Shifts',
    'Off Days',
    'Norm (h)',
    'Scheduled (h)',
    'Sessions',
    'Norm %',
    'Status',
    'Email',
  ];

  const dHeaderRow = wsDept.getRow(4);
  dHeaderRow.height = 28;
  dirHeaders.forEach((h, i) => {
    const cell = dHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.white } };
    cell.fill = fillSolid(PALETTE.navy);
    cell.alignment = {
      vertical: 'middle',
      horizontal:
        i === 0 || i === 1 || i === 5 || i === 7 || i === 10 || i === 12
          ? 'center'
          : i === 8 || i === 9 || i === 11
            ? 'right'
            : 'left',
      wrapText: true,
    };
    cell.border = {
      top: medBorder(PALETTE.navy),
      bottom: medBorder(PALETTE.navy),
      left: thinBorder('FF2C4A6E'),
      right: thinBorder('FF2C4A6E'),
    };
  });

  wsDept.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];

  let curRow = 5;
  enrichedGroups.forEach((g) => {
    const tone = getDepartmentTone(g.department);
    const deptColor = hexToArgb(tone.hex);
    const deptTint = tintHex(tone.hex, 0.13);
    const intCount = g.rows.filter((x) => x.lecturer.facultyType === 'Internal').length;
    const visCount = g.rows.length - intCount;

    // Department Header Banner
    wsDept.mergeCells(curRow, 1, curRow, deptCols);
    const grpCell = wsDept.getCell(curRow, 1);
    const deptLabel =
      g.department === 'Unassigned'
        ? 'UNASSIGNED / NO DEPARTMENT'
        : `DEPARTMENT OF ${g.department.toUpperCase()}`;
    grpCell.value = `${deptLabel}   —   ${g.rows.length} Member${g.rows.length === 1 ? '' : 's'} (${intCount} Internal · ${visCount} Visiting)`;
    grpCell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: deptColor } };
    grpCell.fill = fillSolid(deptTint);
    grpCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsDept.getRow(curRow).height = 24;
    for (let c = 1; c <= deptCols; c++) {
      wsDept.getCell(curRow, c).border = {
        top: { style: 'thin', color: { argb: deptColor } },
        bottom: { style: 'thin', color: { argb: deptColor } },
        left: c === 1 ? { style: 'thick', color: { argb: deptColor } } : undefined,
        right: c === deptCols ? thinBorder(PALETTE.borderMid) : undefined,
      };
    }
    curRow++;

    // Staff Rows
    g.rows.forEach((item, idx) => {
      const row = wsDept.getRow(curRow);
      row.height = item.workingSummary.length > 36 ? 29 : 21;
      const bg = idx % 2 === 1 ? PALETTE.zebra : PALETTE.white;
      const isInternal = item.lecturer.facultyType === 'Internal';

      const values: Array<string | number> = [
        idx + 1,
        item.lecturer.id,
        item.lecturer.name,
        item.officialName,
        item.roleLabel,
        item.lecturer.facultyType,
        item.workingSummary,
        item.offDaysLabel,
        isInternal ? item.normHours : 'Flexible',
        item.scheduledHours,
        item.sessionCount,
        isInternal ? item.percentage / 100 : '—',
        item.statusLabel,
        item.lecturer.email || '—',
      ];

      values.forEach((v, ci) => {
        const cell = row.getCell(ci + 1);
        cell.value = v;
        cell.fill = fillSolid(bg);
        cell.border = boxBorder(PALETTE.borderLight);
        cell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: PALETTE.textPrimary } };

        if (ci === 0) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.font = { name: FONT_FAMILY, size: 8.5, color: { argb: PALETTE.textMuted } };
        } else if (ci === 1) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.font = { name: 'Consolas', size: 9, color: { argb: PALETTE.textSecondary } };
        } else if (ci === 2) {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
          cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.textPrimary } };
        } else if (ci === 3 || ci === 4) {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        } else if (ci === 5) {
          styleTypeCell(cell, item.lecturer.facultyType);
        } else if (ci === 6) {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
          cell.font = {
            name: FONT_FAMILY,
            size: 9,
            color: { argb: item.hasRoster ? PALETTE.textPrimary : PALETTE.textMuted },
          };
        } else if (ci === 7) {
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          if (item.hasRoster && item.offDaysLabel !== 'None') {
            cell.fill = fillSolid(PALETTE.roseBg);
            cell.font = { name: FONT_FAMILY, size: 9, bold: true, color: { argb: PALETTE.roseText } };
          } else {
            cell.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textMuted } };
          }
        } else if (ci === 8) {
          cell.alignment = { vertical: 'middle', horizontal: isInternal ? 'right' : 'center' };
          if (isInternal) cell.numFmt = '#,##0';
          else cell.font = { name: FONT_FAMILY, size: 9, italic: true, color: { argb: PALETTE.textMuted } };
        } else if (ci === 9) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '#,##0.0';
          cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.textPrimary } };
        } else if (ci === 10) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.numFmt = '#,##0';
        } else if (ci === 11) {
          cell.alignment = { vertical: 'middle', horizontal: isInternal ? 'right' : 'center' };
          if (isInternal) cell.numFmt = '0%';
          else cell.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textMuted } };
        } else if (ci === 12) {
          styleStatusCell(cell, item.statusLabel);
        } else if (ci === 13) {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
          cell.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textSecondary } };
        }
      });

      curRow++;
    });

    // Department Subtotal Row
    const dNorm = g.rows.reduce((s, x) => s + x.normHours, 0);
    const dSched = Math.round(g.rows.reduce((s, x) => s + x.scheduledHours, 0) * 100) / 100;
    const dIntSched = g.rows
      .filter((x) => x.lecturer.facultyType === 'Internal')
      .reduce((s, x) => s + x.scheduledHours, 0);
    const dSess = g.rows.reduce((s, x) => s + x.sessionCount, 0);

    const subRow = wsDept.getRow(curRow);
    subRow.height = 20;
    wsDept.mergeCells(curRow, 1, curRow, 8);
    subRow.getCell(1).value = `${g.department} Subtotal  (${g.rows.length} staff)`;
    subRow.getCell(9).value = dNorm;
    subRow.getCell(10).value = dSched;
    subRow.getCell(11).value = dSess;
    subRow.getCell(12).value = dNorm > 0 ? dIntSched / dNorm : '—';
    subRow.getCell(13).value = '';
    subRow.getCell(14).value = '';

    for (let c = 1; c <= deptCols; c++) {
      const cell = subRow.getCell(c);
      cell.fill = fillSolid(PALETTE.subtotalBg);
      cell.font = { name: FONT_FAMILY, size: 9, bold: true, color: { argb: PALETTE.textPrimary } };
      cell.border = {
        top: thinBorder(PALETTE.borderMid),
        bottom: thinBorder(PALETTE.borderDark),
        left: c === 1 ? { style: 'thick', color: { argb: deptColor } } : undefined,
        right: c === deptCols ? thinBorder(PALETTE.borderMid) : undefined,
      };
      if (c === 1) cell.alignment = { vertical: 'middle', horizontal: 'right' };
      else if (c === 9 || c === 10) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '#,##0.0';
      } else if (c === 11) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (c === 12) {
        cell.alignment = { vertical: 'middle', horizontal: dNorm > 0 ? 'right' : 'center' };
        if (dNorm > 0) cell.numFmt = '0%';
      }
    }
    curRow++;

    // Spacer row between departments
    wsDept.getRow(curRow).height = 8;
    curRow++;
  });

  // Grand Total row
  const grandRow = wsDept.getRow(curRow);
  grandRow.height = 24;
  wsDept.mergeCells(curRow, 1, curRow, 8);
  grandRow.getCell(1).value = `GRAND TOTAL  (${allRows.length} Academic Staff across ${enrichedGroups.length} Departments)`;
  grandRow.getCell(9).value = totalNorm;
  grandRow.getCell(10).value = totalSched;
  grandRow.getCell(11).value = allRows.reduce((s, x) => s + x.sessionCount, 0);
  grandRow.getCell(12).value = totalNorm > 0 ? internalSched / totalNorm : 0;
  grandRow.getCell(13).value = '';
  grandRow.getCell(14).value = '';

  for (let c = 1; c <= deptCols; c++) {
    const cell = grandRow.getCell(c);
    cell.fill = fillSolid(PALETTE.navy);
    cell.font = { name: FONT_FAMILY, size: 10, bold: true, color: { argb: PALETTE.white } };
    cell.border = { top: medBorder(PALETTE.navy), bottom: medBorder(PALETTE.navy) };
    if (c === 1) cell.alignment = { vertical: 'middle', horizontal: 'right' };
    else if (c === 9 || c === 10) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = '#,##0.0';
    } else if (c === 11) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.numFmt = '#,##0';
    } else if (c === 12) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = '0%';
    }
  }
  applyFooterRow(wsDept, curRow + 2, deptCols);

  // =========================================================================
  // SHEET 3: Filterable Master List (Flat Table + Excel AutoFilter)
  // =========================================================================
  const wsFlat = wb.addWorksheet('Filterable Master List', {
    properties: { tabColor: { argb: 'FF059669' } },
  });
  configurePrintSetup(wsFlat, '1:4');
  const flatCols = 14;
  applyTitleBanner(
    wsFlat,
    flatCols,
    'BCAS CAMPUS — MASTER STAFF LIST (SORT & FILTER READY)',
    subtitle
  );

  wsFlat.columns = [
    { width: 11 }, // Code
    { width: 22 }, // Display Name
    { width: 32 }, // Official Full Name
    { width: 26 }, // Department
    { width: 28 }, // Designation / Role
    { width: 11 }, // Type
    { width: 34 }, // Working Days & Shifts
    { width: 14 }, // Off Days
    { width: 12 }, // Norm (h)
    { width: 13 }, // Scheduled (h)
    { width: 10 }, // Sessions
    { width: 10 }, // Norm %
    { width: 13 }, // Status
    { width: 28 }, // Email
  ];

  const flatHeaders = [
    'Code',
    'Display Name',
    'Official Full Name',
    'Department',
    'Designation / Role',
    'Type',
    'Working Days & Shifts',
    'Off Days',
    'Norm (h)',
    'Scheduled (h)',
    'Sessions',
    'Norm %',
    'Status',
    'Email',
  ];

  const fHeaderRow = wsFlat.getRow(4);
  fHeaderRow.height = 28;
  flatHeaders.forEach((h, i) => {
    const cell = fHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.white } };
    cell.fill = fillSolid(PALETTE.navy);
    cell.alignment = {
      vertical: 'middle',
      horizontal:
        i === 0 || i === 5 || i === 7 || i === 10 || i === 12
          ? 'center'
          : i === 8 || i === 9 || i === 11
            ? 'right'
            : 'left',
      wrapText: true,
    };
    cell.border = boxBorder('FF2C4A6E');
  });

  wsFlat.views = [{ state: 'frozen', xSplit: 2, ySplit: 4, showGridLines: false }];

  allRows.forEach((item, idx) => {
    const rIdx = 5 + idx;
    const row = wsFlat.getRow(rIdx);
    row.height = item.workingSummary.length > 36 ? 29 : 21;
    const bg = idx % 2 === 1 ? PALETTE.zebra : PALETTE.white;
    const isInternal = item.lecturer.facultyType === 'Internal';

    const vals: Array<string | number> = [
      item.lecturer.id,
      item.lecturer.name,
      item.officialName,
      item.lecturer.department,
      item.roleLabel,
      item.lecturer.facultyType,
      item.workingSummary,
      item.offDaysLabel,
      isInternal ? item.normHours : 'Flexible',
      item.scheduledHours,
      item.sessionCount,
      isInternal ? item.percentage / 100 : '—',
      item.statusLabel,
      item.lecturer.email || '—',
    ];

    vals.forEach((v, ci) => {
      const cell = row.getCell(ci + 1);
      cell.value = v;
      cell.fill = fillSolid(bg);
      cell.border = boxBorder(PALETTE.borderLight);
      cell.font = { name: FONT_FAMILY, size: 9.5, color: { argb: PALETTE.textPrimary } };

      if (ci === 0) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.font = { name: 'Consolas', size: 9, color: { argb: PALETTE.textSecondary } };
      } else if (ci === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.textPrimary } };
      } else if (ci === 2 || ci === 3 || ci === 4) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      } else if (ci === 5) {
        styleTypeCell(cell, item.lecturer.facultyType);
      } else if (ci === 6) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        cell.font = {
          name: FONT_FAMILY,
          size: 9,
          color: { argb: item.hasRoster ? PALETTE.textPrimary : PALETTE.textMuted },
        };
      } else if (ci === 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        if (item.hasRoster && item.offDaysLabel !== 'None') {
          cell.fill = fillSolid(PALETTE.roseBg);
          cell.font = { name: FONT_FAMILY, size: 9, bold: true, color: { argb: PALETTE.roseText } };
        } else {
          cell.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textMuted } };
        }
      } else if (ci === 8) {
        cell.alignment = { vertical: 'middle', horizontal: isInternal ? 'right' : 'center' };
        if (isInternal) cell.numFmt = '#,##0';
        else cell.font = { name: FONT_FAMILY, size: 9, italic: true, color: { argb: PALETTE.textMuted } };
      } else if (ci === 9) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '#,##0.0';
      } else if (ci === 10) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '#,##0';
      } else if (ci === 11) {
        cell.alignment = { vertical: 'middle', horizontal: isInternal ? 'right' : 'center' };
        if (isInternal) cell.numFmt = '0%';
      } else if (ci === 12) {
        styleStatusCell(cell, item.statusLabel);
      } else if (ci === 13) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textSecondary } };
      }
    });
  });

  if (allRows.length > 0) {
    wsFlat.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + allRows.length, column: flatCols },
    };
  }
  applyFooterRow(wsFlat, 6 + allRows.length, flatCols);

  // =========================================================================
  // SHEET 4: Weekly Roster Matrix (Mon–Sun Shift & OFF Day Grid)
  // =========================================================================
  const wsRoster = wb.addWorksheet('Weekly Roster Matrix', {
    properties: { tabColor: { argb: 'FFE11D48' } },
  });
  configurePrintSetup(wsRoster, '1:5');
  const rosterCols = 13;
  applyTitleBanner(
    wsRoster,
    rosterCols,
    'BCAS CAMPUS — WEEKLY WORKING DAYS & OFF-DAY MATRIX',
    subtitle
  );

  // Legend row (Row 4)
  wsRoster.getRow(4).height = 20;
  wsRoster.mergeCells(4, 1, 4, 5);
  const legLabel = wsRoster.getCell(4, 1);
  legLabel.value = 'Color Legend:   Use filter arrows below to find staff available on any day.';
  legLabel.font = { name: FONT_FAMILY, size: 9, italic: true, color: { argb: PALETTE.textSecondary } };
  legLabel.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const legends: Array<{ c1: number; c2: number; text: string; bg: string; fg: string; border: string }> = [
    { c1: 6, c2: 7, text: 'Working Shift Hours', bg: PALETTE.skyBg, fg: PALETTE.skyText, border: PALETTE.skyBorder },
    { c1: 8, c2: 9, text: 'OFF (Not Working)', bg: PALETTE.roseBg, fg: PALETTE.roseText, border: PALETTE.roseBorder },
    { c1: 10, c2: 11, text: 'No Roster Registered', bg: PALETTE.subtotalBg, fg: PALETTE.textMuted, border: PALETTE.borderMid },
  ];
  for (const lg of legends) {
    wsRoster.mergeCells(4, lg.c1, 4, lg.c2);
    const cell = wsRoster.getCell(4, lg.c1);
    cell.value = lg.text;
    cell.fill = fillSolid(lg.bg);
    cell.font = { name: FONT_FAMILY, size: 8.5, bold: true, color: { argb: lg.fg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = boxBorder(lg.border);
  }

  wsRoster.columns = [
    { width: 11 }, // Code
    { width: 22 }, // Display Name
    { width: 30 }, // Official Name
    { width: 24 }, // Department
    { width: 10 }, // Type
    { width: 13 }, // Mon
    { width: 13 }, // Tue
    { width: 13 }, // Wed
    { width: 13 }, // Thu
    { width: 13 }, // Fri
    { width: 13 }, // Sat
    { width: 13 }, // Sun
    { width: 15 }, // Off Days
  ];

  const rHeaders = [
    'Code',
    'Display Name',
    'Official Full Name',
    'Department',
    'Type',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
    'Off Days',
  ];

  const rHeaderRow = wsRoster.getRow(5);
  rHeaderRow.height = 26;
  rHeaders.forEach((h, i) => {
    const cell = rHeaderRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.white } };
    cell.fill = fillSolid(PALETTE.navy);
    cell.alignment = {
      vertical: 'middle',
      horizontal: i >= 1 && i <= 3 ? 'left' : 'center',
    };
    cell.border = boxBorder('FF2C4A6E');
  });

  wsRoster.views = [{ state: 'frozen', xSplit: 3, ySplit: 5, showGridLines: false }];

  // Order roster-registered staff first, preserving department/rank ordering inside each group
  const matrixRows = [...allRows].sort((a, b) => {
    if (a.hasRoster !== b.hasRoster) return a.hasRoster ? -1 : 1;
    return 0;
  });

  matrixRows.forEach((item, idx) => {
    const rIdx = 6 + idx;
    const row = wsRoster.getRow(rIdx);
    row.height = 21;
    const bg = idx % 2 === 1 ? PALETTE.zebra : PALETTE.white;

    const cCode = row.getCell(1);
    cCode.value = item.lecturer.id;
    cCode.fill = fillSolid(bg);
    cCode.font = { name: 'Consolas', size: 9, color: { argb: PALETTE.textSecondary } };
    cCode.alignment = { vertical: 'middle', horizontal: 'center' };
    cCode.border = boxBorder(PALETTE.borderLight);

    const cName = row.getCell(2);
    cName.value = item.lecturer.name;
    cName.fill = fillSolid(bg);
    cName.font = { name: FONT_FAMILY, size: 9.5, bold: true, color: { argb: PALETTE.textPrimary } };
    cName.alignment = { vertical: 'middle', horizontal: 'left' };
    cName.border = boxBorder(PALETTE.borderLight);

    const cOfficial = row.getCell(3);
    cOfficial.value = item.officialName;
    cOfficial.fill = fillSolid(bg);
    cOfficial.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textPrimary } };
    cOfficial.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cOfficial.border = boxBorder(PALETTE.borderLight);

    const cDept = row.getCell(4);
    cDept.value = item.lecturer.department;
    cDept.fill = fillSolid(bg);
    cDept.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textSecondary } };
    cDept.alignment = { vertical: 'middle', horizontal: 'left' };
    cDept.border = boxBorder(PALETTE.borderLight);

    const cType = row.getCell(5);
    cType.value = item.lecturer.facultyType;
    styleTypeCell(cType, item.lecturer.facultyType);
    cType.border = boxBorder(PALETTE.borderLight);

    ORDERED_WEEK_DAYS.forEach((day, di) => {
      const cell = row.getCell(6 + di);
      const val = item.dayCells[day];
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      if (!val) {
        cell.value = '—';
        cell.fill = fillSolid(PALETTE.subtotalBg);
        cell.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textMuted } };
        cell.border = boxBorder(PALETTE.borderLight);
      } else if (val === 'OFF') {
        cell.value = 'OFF';
        cell.fill = fillSolid(PALETTE.roseBg);
        cell.font = { name: FONT_FAMILY, size: 9, bold: true, color: { argb: PALETTE.roseText } };
        cell.border = boxBorder(PALETTE.roseBorder);
      } else {
        cell.value = val;
        cell.fill = fillSolid(PALETTE.skyBg);
        cell.font = { name: 'Consolas', size: 8.5, bold: true, color: { argb: PALETTE.skyText } };
        cell.border = boxBorder(PALETTE.skyBorder);
      }
    });

    const cOff = row.getCell(13);
    cOff.value = item.offDaysLabel;
    cOff.alignment = { vertical: 'middle', horizontal: 'center' };
    cOff.border = boxBorder(PALETTE.borderLight);
    if (item.hasRoster && item.offDaysLabel !== 'None') {
      cOff.fill = fillSolid(PALETTE.roseBg);
      cOff.font = { name: FONT_FAMILY, size: 9, bold: true, color: { argb: PALETTE.roseText } };
    } else {
      cOff.fill = fillSolid(bg);
      cOff.font = { name: FONT_FAMILY, size: 9, color: { argb: PALETTE.textMuted } };
    }
  });

  if (matrixRows.length > 0) {
    wsRoster.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5 + matrixRows.length, column: rosterCols },
    };
  }
  applyFooterRow(wsRoster, 7 + matrixRows.length, rosterCols);

  // Trigger browser download
  const suffix = filterLabel ? '-Filtered' : '';
  const filename = `BCAS-Staff-Directory-${monthRef}${suffix}.xlsx`;
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
