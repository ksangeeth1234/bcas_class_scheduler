import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable PDF timetable extraction.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    dayName: {
      type: 'string',
      description: 'Day of the week shown in the top-left header (e.g. Monday, Tuesday, ..., Sunday). Empty string if unclear.',
    },
    slotHeaders: {
      type: 'array',
      description: 'Ordered time slot headers read from left to right along the top row.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          startTime: { type: 'string', description: '24-hour HH:MM format, e.g. 08:15' },
          endTime: { type: 'string', description: '24-hour HH:MM format, e.g. 09:15' },
        },
        required: ['label', 'startTime', 'endTime'],
      },
    },
    entries: {
      type: 'array',
      description: 'All class blocks extracted from the timetable grid, merging identical adjacent cells in the same row.',
      items: {
        type: 'object',
        properties: {
          hallRaw: { type: 'string', description: 'Exact lecture hall name from the left column.' },
          rawText: { type: 'string', description: 'Exact visible text inside the cell block.' },
          program: { type: 'string', description: 'Program code such as DHM, HND BM, HND CSD, FBIT, CCDT, Access.' },
          batch: { type: 'string', description: 'Combined program + batch number, e.g. DHM B21, HND BM 74, HND CSD B102, FBIT 18, CCDT 11, Access 328.' },
          module: { type: 'string', description: 'Module/subject name or abbreviation, e.g. OHS, French, AP, BL, LM, MPP, HRM, FIT, BPM, CS, FR, IOT, DA, ACC, PCS, BDA.' },
          lecturerRaw: { type: 'string', description: 'Lecturer name with honorific if present, e.g. Ms. Semini, Dr. Chethana, Mr. Chaturanga.' },
          gridStartTime: { type: 'string', description: 'Start time from the top-row column span in 24-hour HH:MM format.' },
          gridEndTime: { type: 'string', description: 'End time from the top-row column span in 24-hour HH:MM format.' },
          explicitStartTime: { type: 'string', description: 'If the cell text itself states a time like (9am-12pm) or (4.00-7.00), return start in 24-hour HH:MM. Otherwise empty string.' },
          explicitEndTime: { type: 'string', description: 'If the cell text itself states a time like (9am-12pm) or (4.00-7.00), return end in 24-hour HH:MM. Otherwise empty string.' },
          classType: { type: 'string', description: 'Online if hall is ONLINE LECTURES or WFH, else Physical.' },
          notes: { type: 'string', description: 'Extra date hints or descriptors such as Starts on Dec 14th, Only on 28th Dec, Drawing Technique.' },
          excluded: { type: 'boolean', description: 'True if the entry is crossed out / struck through, is an exam/examination, or says rescheduled/re-scheduled.' },
          excludeReason: { type: 'string', description: 'One of: none, exam, rescheduled, strikethrough, other.' },
          excludeDetail: { type: 'string', description: 'Short explanation if excluded or if any struck-through words were skipped.' },
        },
        required: [
          'hallRaw',
          'rawText',
          'program',
          'batch',
          'module',
          'lecturerRaw',
          'gridStartTime',
          'gridEndTime',
          'explicitStartTime',
          'explicitEndTime',
          'classType',
          'notes',
          'excluded',
          'excludeReason',
          'excludeDetail',
        ],
      },
    },
  },
  required: ['dayName', 'slotHeaders', 'entries'],
};

const SYSTEM_INSTRUCTION = `You are a precision academic timetable extractor for BCAS Campus.
You receive a matrix-style daily timetable PDF or image:
- The top-left cell shows the Day Name (e.g., MONDAY, TUESDAY, ..., SUNDAY).
- The top row lists time slots from left to right (e.g., 08.15 AM - 9.15 AM).
- The left column lists lecture halls from top to bottom (e.g., WEST 101 (15), TECH 001 (30), EAST 306(30), AUDITORIUM, ONLINE LECTURES).

STRICT EXTRACTION RULES:
1. MERGE DUPLICATES: If the SAME class block text is repeated across adjacent horizontal cells in the same hall row (for example, "DHM B21 - OHS- Ms. Semini (9am-12pm)" appearing in 3 consecutive columns), emit ONE merged entry spanning from the first column's startTime to the last column's endTime.
2. PARSE EVERY CLASS ACCURATELY:
   Example: "DHM B21 - OHS- Ms. Semini (9am-12pm)"
   - program: "DHM"
   - batch: "DHM B21"
   - module: "OHS"
   - lecturerRaw: "Ms. Semini"
   - explicitStartTime: "09:00", explicitEndTime: "12:00"
   - gridStartTime / gridEndTime: from the column header span in 24-hour HH:MM format.
   Handles inconsistent dashes/spaces like "HND BM 74-AP-Ms.Ayesha-Starts on Dec 14th", "Access 328 -FR& W- Ms.Anjana", "CCDT 11-CS– Mr.Chaturanga (4.00-7.00-Drawing Technique)", "FBIT 16-PCS-Mr.Chinthaka".
   Note: For afternoon times like "(4.00-7.00)" or "(1pm-4pm)" or "(9.00-12.30)", infer 24-hour HH:MM accurately using the column position (e.g., 4.00-7.00 in an afternoon block is 16:00-19:00).
3. CLASS TYPE: If hallRaw contains "ONLINE" or "WFH", OR the cell ends with "-DL" / "(DL)" / "-Online" (for example, "HND DL B04-SC-Mr.Ravindu-DL"), set classType to "Online". Do NOT remove "DL" when it is part of the program/batch code like "HND DL B04". Otherwise set classType to "Physical".
4. EXCLUSIONS (VERY IMPORTANT — DO NOT OMIT, FLAG THEM!):
   - If a cell is crossed out / has a strikethrough line drawn through the text: set excluded=true, excludeReason="strikethrough".
   - If a cell mentions "EXAM" or "EXAMINATION" (e.g. "EXAM-Access 322,324 -Only on 28th Dec"): set excluded=true, excludeReason="exam".
   - If a cell mentions "RESCHEDULED", "RE-SCHEDULED", or "RESCHEDULE": set excluded=true, excludeReason="rescheduled".
   - If only a specific word/phrase inside a cell is crossed out while the rest is active, keep the active class and record the crossed-out text in excludeDetail.
5. DO NOT invent classes for empty cells or legend swatches at the bottom (like "Smart TV Available").
6. Normalize all times to strict 24-hour HH:MM format (two-digit hour, colon, two-digit minute).`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.post('/api/timetable/parse', async (req, res) => {
    try {
      const body = req.body as {
        base64Data?: unknown;
        mimeType?: unknown;
        fileName?: unknown;
        dayHint?: unknown;
      };

      const base64Data = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 120) : 'timetable';
      const dayHint = typeof body.dayHint === 'string' ? body.dayHint.trim().slice(0, 20) : '';

      if (!base64Data) {
        res.status(400).json({ error: 'Missing file payload for timetable extraction.' });
        return;
      }
      if (base64Data.length > 22 * 1024 * 1024) {
        res.status(413).json({ error: 'File is too large. Please upload a PDF or image under 15 MB.' });
        return;
      }
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: `Unsupported file type (${mimeType || 'unknown'}). Upload a PDF, PNG, JPEG, or WebP timetable.`,
        });
        return;
      }

      const ai = getGeminiClient();
      const inputBlock =
        mimeType === 'application/pdf'
          ? { type: 'document' as const, mime_type: 'application/pdf' as const, data: base64Data }
          : { type: 'image' as const, mime_type: mimeType, data: base64Data };

      const userPrompt = [
        `Extract the full timetable matrix from "${fileName}".`,
        dayHint ? `The admin expects this sheet to be for: ${dayHint}.` : '',
        'Return every lecture hall row block accurately, merging consecutive identical cells in the same row, and flagging any exam, rescheduled, or crossed-out/strikethrough entries with excluded=true.',
      ]
        .filter(Boolean)
        .join(' ');

      const runInteraction = () =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: SYSTEM_INSTRUCTION,
          generation_config: { thinking_level: 'medium' },
          input: [inputBlock, { type: 'text', text: userPrompt }],
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: EXTRACT_SCHEMA,
          },
        });

      let interaction;
      try {
        interaction = await runInteraction();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (msg.includes('503') || msg.toLowerCase().includes('unavailable')) {
          await new Promise((r) => setTimeout(r, 900));
          interaction = await runInteraction();
        } else {
          throw firstErr;
        }
      }

      const rawText = interaction.output_text?.trim() ?? '';
      if (!rawText) {
        res.status(502).json({ error: 'The extraction engine returned an empty response. Please try again.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        parsed = JSON.parse(cleaned);
      }

      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected extraction error.';
      console.error('Timetable parse error:', msg);
      if (msg.includes('GEMINI_API_KEY')) {
        res.status(500).json({ error: msg });
        return;
      }
      if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        if (msg.toLowerCase().includes('free tier') || msg.toLowerCase().includes('billing')) {
          res.status(403).json({
            error:
              'Gemini API billing is required for scanned image extraction on this project. Digital PDF and Excel timetables parse locally with no API key needed — or enable billing at https://aistudio.google.com/billing.',
          });
          return;
        }
        res.status(403).json({
          error: `Permission or API key error while analyzing timetable: ${msg}`,
        });
        return;
      }
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Rate limit reached while analyzing the timetable. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({ error: `Unable to parse timetable: ${msg}` });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BCAS Campus Scheduler server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
