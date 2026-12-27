import type { RawExtractResponse, RawExtractedEntry } from './timetableImportEngine';
import { parseCellTextHeuristic, parseTimeRangeFromText } from './timetableImportEngine';
import { DAYS_OF_WEEK } from '../data/bcasDirectory';

interface TextRun {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

interface FilledRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
  h: number;
  color: string;
}

interface HorizSegment {
  x1: number;
  x2: number;
  y: number;
  w: number;
}

interface SlotColumn {
  label: string;
  startTime: string;
  endTime: string;
  x1: number;
  x2: number;
  cx: number;
}

interface HallRowBand {
  hallRaw: string;
  y1: number;
  y2: number;
  cy: number;
  rectX1?: number;
  rectX2?: number;
}

interface PdfJsLike {
  OPS: Record<string, number>;
  getDocument: (src: { data: Uint8Array; verbosity?: number }) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getViewport: (params: { scale: number }) => { width: number; height: number };
        getTextContent: () => Promise<{ items: Array<unknown> }>;
        getOperatorList: () => Promise<{ fnArray: number[]; argsArray: Array<unknown> }>;
      }>;
    }>;
  };
}

function mulMatrix(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyPoint(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function normalizeForMerge(str: string): string {
  return str
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, '')
    .trim();
}

function isLegendLabel(text: string): boolean {
  return /\b(smart\s*tv|legend|available|note\s*:|color\s*code)\b/i.test(text);
}

function isWhiteOrNearWhite(color: string): boolean {
  const c = (color || '').trim().toLowerCase();
  if (!c) return true;
  if (c === '#fff' || c === '#ffffff' || c === 'rgb(255,255,255)') return true;
  const hex = /^#([0-9a-f]{6})$/.exec(c);
  if (hex) {
    const r = parseInt(hex[1].slice(0, 2), 16);
    const g = parseInt(hex[1].slice(2, 4), 16);
    const b = parseInt(hex[1].slice(4, 6), 16);
    return r >= 250 && g >= 250 && b >= 250;
  }
  return false;
}

function joinRunsIntoLines(runs: TextRun[]): string {
  if (runs.length === 0) return '';
  const sorted = [...runs].sort((a, b) => {
    if (Math.abs(a.cy - b.cy) > 3.2) return b.cy - a.cy; // top to bottom in PDF user space
    return a.x - b.x;
  });

  const lines: TextRun[][] = [];
  for (const run of sorted) {
    const prevLine = lines[lines.length - 1];
    if (!prevLine || Math.abs(prevLine[0].cy - run.cy) > 3.2) {
      lines.push([run]);
    } else {
      prevLine.push(run);
    }
  }

  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x);
      let out = '';
      let prevEnd = -Infinity;
      for (const r of line) {
        const piece = r.str;
        if (!piece) continue;
        if (out && piece.trim()) {
          const gap = r.x - prevEnd;
          if (gap > 1.2 && !out.endsWith(' ') && !piece.startsWith(' ')) {
            out += ' ';
          }
        }
        out += piece;
        prevEnd = Math.max(prevEnd, r.x + r.w);
      }
      return out.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractGeometry(
  opList: { fnArray: number[]; argsArray: Array<unknown> },
  OPS: Record<string, number>
): { filledRects: FilledRect[]; horizSegments: HorizSegment[] } {
  const filledRects: FilledRect[] = [];
  const horizSegments: HorizSegment[] = [];

  let mat = [1, 0, 0, 1, 0, 0];
  const stack: Array<{ mat: number[]; fill: string }> = [];
  let curFill = '#ffffff';

  const fillOps = new Set<number>([
    OPS.fill,
    OPS.eoFill,
    OPS.fillStroke,
    OPS.eoFillStroke,
    OPS.closeFillStroke,
    OPS.closeEOFillStroke,
  ]);
  const strokeOps = new Set<number>([OPS.stroke, OPS.closeStroke]);

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];

    if (fn === OPS.save) {
      stack.push({ mat: [...mat], fill: curFill });
    } else if (fn === OPS.restore) {
      const prev = stack.pop();
      if (prev) {
        mat = prev.mat;
        curFill = prev.fill;
      }
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      mat = mulMatrix(mat, args as number[]);
    } else if (fn === OPS.setFillRGBColor && Array.isArray(args)) {
      if (typeof args[0] === 'string') {
        curFill = args[0];
      } else if (args.length >= 3) {
        const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v > 1 ? v : v * 255)));
        curFill = `#${toByte(Number(args[0])).toString(16).padStart(2, '0')}${toByte(
          Number(args[1])
        )
          .toString(16)
          .padStart(2, '0')}${toByte(Number(args[2])).toString(16).padStart(2, '0')}`;
      }
    } else if (fn === OPS.constructPath && Array.isArray(args)) {
      // pdfjs-dist v5 signature: [paintOp, [Float32Array of DrawOPS], Float32Array bbox]
      const paintOp = args[0] as number;
      const bbox = args[2] as ArrayLike<number> | undefined;

      if (bbox && bbox.length >= 4 && (fillOps.has(paintOp) || strokeOps.has(paintOp))) {
        const [tx1, ty1] = applyPoint(mat, bbox[0], bbox[1]);
        const [tx2, ty2] = applyPoint(mat, bbox[2], bbox[3]);
        const x1 = Math.min(tx1, tx2);
        const x2 = Math.max(tx1, tx2);
        const y1 = Math.min(ty1, ty2);
        const y2 = Math.max(ty1, ty2);
        const w = x2 - x1;
        const h = y2 - y1;

        if (fillOps.has(paintOp)) {
          if (w >= 14 && h >= 7 && h <= 120) {
            filledRects.push({ x1, y1, x2, y2, w, h, color: curFill });
          } else if (h <= 2.4 && w >= 6) {
            // Thin filled horizontal bar (some PDF generators draw strikethrough as a thin rect)
            horizSegments.push({ x1, x2, y: (y1 + y2) / 2, w });
          }
        } else if (strokeOps.has(paintOp)) {
          if (h <= 1.8 && w >= 6) {
            horizSegments.push({ x1, x2, y: (y1 + y2) / 2, w });
          }
        }
      } else if (Array.isArray(args[0]) && Array.isArray(args[1])) {
        // Fallback for older pdfjs-dist constructPath format: [ops[], coords[]]
        const ops = args[0] as number[];
        const coords = args[1] as number[];
        let ci = 0;
        let cx = 0;
        let cy = 0;
        for (const op of ops) {
          if (op === OPS.moveTo) {
            [cx, cy] = applyPoint(mat, coords[ci], coords[ci + 1]);
            ci += 2;
          } else if (op === OPS.lineTo) {
            const [nx, ny] = applyPoint(mat, coords[ci], coords[ci + 1]);
            ci += 2;
            if (Math.abs(ny - cy) <= 1.8 && Math.abs(nx - cx) >= 6) {
              horizSegments.push({
                x1: Math.min(cx, nx),
                x2: Math.max(cx, nx),
                y: (cy + ny) / 2,
                w: Math.abs(nx - cx),
              });
            }
            cx = nx;
            cy = ny;
          } else if (op === OPS.rectangle) {
            const [rx1, ry1] = applyPoint(mat, coords[ci], coords[ci + 1]);
            const [rx2, ry2] = applyPoint(
              mat,
              coords[ci] + coords[ci + 2],
              coords[ci + 1] + coords[ci + 3]
            );
            ci += 4;
            const x1 = Math.min(rx1, rx2);
            const x2 = Math.max(rx1, rx2);
            const y1 = Math.min(ry1, ry2);
            const y2 = Math.max(ry1, ry2);
            const w = x2 - x1;
            const h = y2 - y1;
            if (w >= 14 && h >= 7 && h <= 120) {
              filledRects.push({ x1, y1, x2, y2, w, h, color: curFill });
            } else if (h <= 2.4 && w >= 6) {
              horizSegments.push({ x1, x2, y: (y1 + y2) / 2, w });
            }
          } else if (op === OPS.curveTo) {
            ci += 6;
          } else if (op === OPS.curveTo2 || op === OPS.curveTo3) {
            ci += 4;
          }
        }
      }
    }
  }

  return { filledRects, horizSegments };
}

function isRunStruckThrough(
  run: TextRun,
  horizSegments: HorizSegment[],
  rowY1: number,
  rowY2: number
): boolean {
  if (run.w < 2) return false;
  // Strikethrough passes horizontally through the vertical middle of glyphs (~0.30–0.55 of cap height),
  // never along cell top/bottom borders or text baselines/underlines.
  const bandMinY = run.y + run.h * 0.24;
  const bandMaxY = run.y + run.h * 0.62;

  for (const seg of horizSegments) {
    // Skip table row top/bottom border lines
    if (Math.abs(seg.y - rowY1) <= 1.8 || Math.abs(seg.y - rowY2) <= 1.8) continue;
    if (seg.y < bandMinY || seg.y > bandMaxY) continue;
    const overlap = Math.min(run.x + run.w, seg.x2) - Math.max(run.x, seg.x1);
    const minNeeded = Math.min(run.w * 0.55, 8);
    if (overlap >= minNeeded) return true;
  }
  return false;
}

function detectSlotColumns(
  runs: TextRun[],
  filledRects: FilledRect[]
): {
  headerY: number;
  headerBottomY: number;
  dayName: string;
  slotCols: SlotColumn[];
} | null {
  // Cluster runs into horizontal lines by cy within 3.5pt
  const lines: TextRun[][] = [];
  for (const r of [...runs].sort((a, b) => b.cy - a.cy)) {
    const prev = lines[lines.length - 1];
    if (!prev || Math.abs(prev[0].cy - r.cy) > 3.5) {
      lines.push([r]);
    } else {
      prev.push(r);
    }
  }

  let bestHeaderLine: TextRun[] | null = null;
  let bestTimeHits = 0;

  for (const line of lines) {
    const hits = line.filter((r) => parseTimeRangeFromText(r.str) !== null).length;
    if (hits > bestTimeHits) {
      bestTimeHits = hits;
      bestHeaderLine = line;
    }
  }

  if (!bestHeaderLine || bestTimeHits < 2) return null;

  const sortedHeader = [...bestHeaderLine].sort((a, b) => a.x - b.x);
  const headerY = sortedHeader.reduce((s, r) => s + r.cy, 0) / sortedHeader.length;
  const timeRuns = sortedHeader.filter((r) => parseTimeRangeFromText(r.str) !== null);
  const firstTimeRun = timeRuns[0];

  // Detect day name from runs to the left of the first slot time header
  const leftRuns = sortedHeader.filter((r) => r.x + r.w <= firstTimeRun.x + 2);
  const leftText = leftRuns.map((r) => r.str).join(' ').trim();
  const matchedDay =
    DAYS_OF_WEEK.find((d) => leftText.toLowerCase().includes(d.toLowerCase())) || '';

  // Map each header time run to its exact filled rectangle column bounds when available
  const headerRects = filledRects.filter(
    (rc) => headerY >= rc.y1 - 2 && headerY <= rc.y2 + 2 && rc.h <= 38
  );

  const rawCols: SlotColumn[] = timeRuns.map((tr) => {
    const parsed = parseTimeRangeFromText(tr.str)!;
    const matchRect = headerRects
      .filter((rc) => tr.cx >= rc.x1 - 1 && tr.cx <= rc.x2 + 1)
      .sort((a, b) => a.w - b.w)[0];

    return {
      label: tr.str.replace(/\s+/g, ' ').trim(),
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      x1: matchRect ? matchRect.x1 : tr.x - 10,
      x2: matchRect ? matchRect.x2 : tr.x + tr.w + 10,
      cx: tr.cx,
    };
  });

  // Ensure monotonic non-overlapping fallback column edges if any header lacked a filled rect
  for (let i = 0; i < rawCols.length; i++) {
    const prev = rawCols[i - 1];
    const next = rawCols[i + 1];
    if (prev && rawCols[i].x1 < prev.x2 - 2) {
      const mid = (prev.cx + rawCols[i].cx) / 2;
      prev.x2 = mid;
      rawCols[i].x1 = mid;
    }
    if (next && rawCols[i].x2 > next.x1 + 2) {
      const mid = (rawCols[i].cx + next.cx) / 2;
      rawCols[i].x2 = mid;
      next.x1 = mid;
    }
  }

  const headerBottomY =
    headerRects.length > 0
      ? Math.min(...headerRects.map((r) => r.y1))
      : Math.min(...sortedHeader.map((r) => r.y)) - 3;

  return {
    headerY,
    headerBottomY,
    dayName: matchedDay,
    slotCols: rawCols,
  };
}

function detectHallRows(
  runs: TextRun[],
  filledRects: FilledRect[],
  firstColX1: number,
  headerBottomY: number
): HallRowBand[] {
  // All text runs in the left hall column below the header row
  const leftRuns = runs.filter(
    (r) => r.cx < firstColX1 + 1 && r.cy < headerBottomY - 0.5 && !isLegendLabel(r.str)
  );
  if (leftRuns.length === 0) return [];

  // Prefer exact filled rects in the left hall column (handles multi-line hall names accurately)
  const hallRects = filledRects
    .filter((rc) => rc.x2 <= firstColX1 + 3 && rc.y2 <= headerBottomY + 2 && rc.h >= 8 && rc.h <= 65)
    .sort((a, b) => b.y2 - a.y2);

  // Deduplicate overlapping identical rects (keep last painted)
  const uniqueHallRects: FilledRect[] = [];
  for (const rc of hallRects) {
    const existingIdx = uniqueHallRects.findIndex(
      (u) => Math.abs(u.y1 - rc.y1) < 2 && Math.abs(u.y2 - rc.y2) < 2
    );
    if (existingIdx >= 0) uniqueHallRects[existingIdx] = rc;
    else uniqueHallRects.push(rc);
  }

  const bands: HallRowBand[] = [];
  const used = new Set<TextRun>();

  if (uniqueHallRects.length >= 2) {
    for (const rc of uniqueHallRects) {
      const inside = leftRuns.filter((r) => r.cy >= rc.y1 - 1 && r.cy <= rc.y2 + 1);
      if (inside.length === 0) continue;
      inside.forEach((r) => used.add(r));
      const hallRaw = joinRunsIntoLines(inside);
      if (!hallRaw || isLegendLabel(hallRaw)) continue;
      bands.push({
        hallRaw,
        y1: rc.y1,
        y2: rc.y2,
        cy: (rc.y1 + rc.y2) / 2,
        rectX1: rc.x1,
        rectX2: rc.x2,
      });
    }
  }

  // Fallback / catch any hall labels without filled rects
  const leftover = leftRuns.filter((r) => !used.has(r)).sort((a, b) => b.cy - a.cy);
  const clusters: TextRun[][] = [];
  for (const r of leftover) {
    const prev = clusters[clusters.length - 1];
    if (!prev || Math.abs(prev[0].cy - r.cy) > 5.5) {
      clusters.push([r]);
    } else {
      prev.push(r);
    }
  }
  for (const cl of clusters) {
    const hallRaw = joinRunsIntoLines(cl);
    if (!hallRaw || isLegendLabel(hallRaw)) continue;
    const cy = cl.reduce((s, r) => s + r.cy, 0) / cl.length;
    bands.push({ hallRaw, y1: cy - 6, y2: cy + 6, cy });
  }

  bands.sort((a, b) => b.cy - a.cy);

  // Fill row vertical bounds using midpoints for any band lacking exact rect bounds
  for (let i = 0; i < bands.length; i++) {
    if (bands[i].rectX1 !== undefined) continue;
    const above = bands[i - 1];
    const below = bands[i + 1];
    bands[i].y2 = above ? Math.min(headerBottomY, (above.cy + bands[i].cy) / 2) : headerBottomY;
    bands[i].y1 = below ? (bands[i].cy + below.cy) / 2 : bands[i].cy - 8;
  }

  return bands;
}

export async function extractPdfMatrixWithModule(
  buffer: ArrayBuffer | Uint8Array,
  pdfjs: PdfJsLike,
  dayHint?: string
): Promise<RawExtractResponse | null> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const doc = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;

  let totalTextItems = 0;
  let detectedDay = '';
  let detectedSlotHeaders: Array<{ label: string; startTime: string; endTime: string }> = [];
  const allEntries: RawExtractedEntry[] = [];

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const runs: TextRun[] = [];

    for (const rawItem of textContent.items) {
      const it = rawItem as {
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
      };
      if (!it || typeof it.str !== 'string') continue;
      const trimmed = it.str.trim();
      if (!trimmed) continue;
      const t = it.transform ?? [1, 0, 0, 1, 0, 0];
      const fontH = Math.max(Math.abs(it.height || 0), Math.abs(t[3] || 0), 5);
      const w = Math.max(0, Number(it.width || 0));
      const x = Number(t[4] || 0);
      const y = Number(t[5] || 0);
      runs.push({
        str: it.str,
        x,
        y,
        w,
        h: fontH,
        cx: x + w / 2,
        cy: y + fontH * 0.42,
      });
    }

    totalTextItems += runs.length;
    if (runs.length < 5) continue;

    const opList = await page.getOperatorList();
    const { filledRects, horizSegments } = extractGeometry(opList, pdfjs.OPS);

    const header = detectSlotColumns(runs, filledRects);
    if (!header) continue;

    if (!detectedDay && header.dayName) detectedDay = header.dayName;
    if (detectedSlotHeaders.length === 0) {
      detectedSlotHeaders = header.slotCols.map(({ label, startTime, endTime }) => ({
        label,
        startTime,
        endTime,
      }));
    }

    const firstColX1 = header.slotCols[0].x1;
    const lastColX2 = header.slotCols[header.slotCols.length - 1].x2;
    const hallRows = detectHallRows(runs, filledRects, firstColX1, header.headerBottomY);
    if (hallRows.length === 0) continue;

    const gridBottomY = Math.min(...hallRows.map((b) => b.y1)) - 2;

    // Collect grid cell filled rects inside the data area (excluding header & hall column)
    const dataRects = filledRects.filter(
      (rc) =>
        rc.x1 >= firstColX1 - 3 &&
        rc.x2 <= lastColX2 + 4 &&
        rc.y2 <= header.headerBottomY + 2.5 &&
        rc.y1 >= gridBottomY - 2.5 &&
        rc.h >= 7.5 &&
        rc.h <= 65
    );

    const spanColumnsForRange = (x1: number, x2: number): [number, number] | null => {
      const cols = header.slotCols;
      let startCol = -1;
      let endCol = -1;
      for (let ci = 0; ci < cols.length; ci++) {
        const c = cols[ci];
        const colW = Math.max(1, c.x2 - c.x1);
        const overlap = Math.min(x2, c.x2) - Math.max(x1, c.x1);
        if (overlap >= colW * 0.35 || (c.cx >= x1 && c.cx <= x2)) {
          if (startCol < 0) startCol = ci;
          endCol = ci;
        }
      }
      if (startCol < 0) return null;
      return [startCol, endCol];
    };

    for (const row of hallRows) {
      const rowH = Math.max(6, row.y2 - row.y1);
      const rowRuns = runs.filter(
        (r) =>
          r.cx >= firstColX1 - 2 &&
          r.cx <= lastColX2 + 3 &&
          r.cy >= row.y1 - 1.2 &&
          r.cy <= row.y2 + 1.2
      );
      if (rowRuns.length === 0) continue;

      // Deduplicate rects belonging to this row (keep non-white / topmost painted rect when overlapping)
      const rowRectsRaw = dataRects.filter((rc) => {
        const ov = Math.min(rc.y2, row.y2) - Math.max(rc.y1, row.y1);
        return ov >= rowH * 0.45;
      });
      const rowRects: FilledRect[] = [];
      for (const rc of rowRectsRaw) {
        const idx = rowRects.findIndex(
          (u) => Math.abs(u.x1 - rc.x1) < 2 && Math.abs(u.x2 - rc.x2) < 2
        );
        if (idx >= 0) {
          // Prefer colored cell over white background
          if (!isWhiteOrNearWhite(rc.color) || isWhiteOrNearWhite(rowRects[idx].color)) {
            rowRects[idx] = rc;
          }
        } else {
          rowRects.push(rc);
        }
      }

      interface CellBucket {
        startCol: number;
        endCol: number;
        runs: TextRun[];
        key: string;
      }

      const buckets = new Map<string, CellBucket>();

      for (const run of rowRuns) {
        // Match to a painted cell rect containing this text run's center
        const containing = rowRects
          .filter((rc) => run.cx >= rc.x1 - 1.5 && run.cx <= rc.x2 + 1.5)
          .sort((a, b) => {
            // Prefer colored cell or narrower exact cell
            const ac = isWhiteOrNearWhite(a.color) ? 1 : 0;
            const bc = isWhiteOrNearWhite(b.color) ? 1 : 0;
            if (ac !== bc) return ac - bc;
            return a.w - b.w;
          })[0];

        if (containing) {
          const span = spanColumnsForRange(containing.x1, containing.x2);
          if (!span) continue;
          const key = `rect_${span[0]}_${span[1]}`;
          const existing = buckets.get(key);
          if (existing) existing.runs.push(run);
          else buckets.set(key, { startCol: span[0], endCol: span[1], runs: [run], key });
        } else {
          // Fallback: snap directly to single slot column containing center
          let colIdx = header.slotCols.findIndex((c) => run.cx >= c.x1 - 1 && run.cx <= c.x2 + 1);
          if (colIdx < 0) {
            let bestDist = Infinity;
            header.slotCols.forEach((c, ci) => {
              const d = Math.abs(run.cx - c.cx);
              if (d < bestDist) {
                bestDist = d;
                colIdx = ci;
              }
            });
          }
          if (colIdx < 0) continue;
          const key = `col_${colIdx}_${colIdx}`;
          const existing = buckets.get(key);
          if (existing) existing.runs.push(run);
          else buckets.set(key, { startCol: colIdx, endCol: colIdx, runs: [run], key });
        }
      }

      const sortedCells = [...buckets.values()]
        .map((b) => {
          const struckRuns = b.runs.filter((r) =>
            isRunStruckThrough(r, horizSegments, row.y1, row.y2)
          );
          const cleanRuns = b.runs.filter((r) => !struckRuns.includes(r));
          const allStruck = cleanRuns.length === 0 && struckRuns.length > 0;
          const partialStruckText =
            !allStruck && struckRuns.length > 0 ? joinRunsIntoLines(struckRuns) : '';
          const rawText = joinRunsIntoLines(allStruck ? struckRuns : cleanRuns);

          return {
            startCol: b.startCol,
            endCol: b.endCol,
            rawText,
            allStruck,
            partialStruckText,
          };
        })
        .filter((c) => c.rawText.length > 0)
        .sort((a, b) => a.startCol - b.startCol || a.endCol - b.endCol);

      // Merge identical consecutive adjacent cells in the same hall row
      const merged: typeof sortedCells = [];
      for (const cell of sortedCells) {
        const prev = merged[merged.length - 1];
        if (
          prev &&
          cell.startCol <= prev.endCol + 1 &&
          prev.allStruck === cell.allStruck &&
          normalizeForMerge(prev.rawText) === normalizeForMerge(cell.rawText)
        ) {
          prev.endCol = Math.max(prev.endCol, cell.endCol);
          if (cell.partialStruckText && !prev.partialStruckText) {
            prev.partialStruckText = cell.partialStruckText;
          }
        } else {
          merged.push({ ...cell });
        }
      }

      const isOnlineRow = /online|wfh/i.test(row.hallRaw);

      for (const cell of merged) {
        const gridStartTime = header.slotCols[cell.startCol].startTime;
        const gridEndTime = header.slotCols[cell.endCol].endTime;
        const parsed = parseCellTextHeuristic(cell.rawText, gridStartTime);

        const excluded = cell.allStruck || parsed.excluded;
        const excludeReason = cell.allStruck ? 'strikethrough' : parsed.excludeReason;
        const excludeDetail = cell.allStruck
          ? 'Crossed out / struck through in PDF'
          : cell.partialStruckText
            ? `${parsed.excludeDetail ? `${parsed.excludeDetail} · ` : ''}Skipped crossed-out text: "${cell.partialStruckText}"`
            : parsed.excludeDetail;

        allEntries.push({
          hallRaw: row.hallRaw,
          rawText: cell.rawText,
          program: parsed.program,
          batch: parsed.batch,
          module: parsed.module,
          lecturerRaw: parsed.lecturerRaw,
          gridStartTime,
          gridEndTime,
          explicitStartTime: parsed.explicitStartTime,
          explicitEndTime: parsed.explicitEndTime,
          classType: isOnlineRow || parsed.isOnline ? 'Online' : 'Physical',
          notes: parsed.notes,
          excluded,
          excludeReason,
          excludeDetail,
        });
      }
    }
  }

  // If the PDF has almost no selectable text, signal caller it is a scanned/image PDF
  if (totalTextItems < 5) {
    return null;
  }

  if (allEntries.length === 0) {
    // Still return null if no grid could be detected so caller can try fallback or report cleanly
    return null;
  }

  return {
    dayName: detectedDay || dayHint || '',
    slotHeaders: detectedSlotHeaders,
    entries: allEntries,
  };
}

let workerInitialized = false;

export async function parseTimetablePdfMatrix(
  file: File,
  dayHint?: string
): Promise<RawExtractResponse | null> {
  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  if (!workerInitialized) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
    workerInitialized = true;
  }

  const buffer = await file.arrayBuffer();
  return extractPdfMatrixWithModule(buffer, pdfjsLib as unknown as PdfJsLike, dayHint);
}
