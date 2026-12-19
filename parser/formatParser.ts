/**
 * Parser for .format canvas format definition files.
 *
 * Strict, line-based format. Every line must match a known pattern or be blank.
 * Throws on parse errors with file name and line number.
 *
 * Units:
 *   - screen (social, presentation, digital signage): size in px, zone values in px
 *   - print/signage: size in mm (px computed via dpi), zone values in mm (converted to px)
 */

import type { ZoneInsets } from './types';
import { attempt, failedKey, readLines, report } from './recover';

// ── Parsed types ───────────────────────────────────────────────────────────────

/** Where a format's guidelines come from: the issuer's name, the page read, the day it was read, a short summary. */
export interface FormatSource { name?: string; url: string; date: string; note?: string }

export interface ParsedFormat {
  id: string;
  /** Optional display name (from `name:` key). Falls back to label if not set. */
  name?: string;
  label: string;
  sublabel: string;
  category: 'instagram' | 'facebook' | 'linkedin' | 'print' | 'signage' | 'presentation' | 'digital-signage';
  /** How the page is posted (from `post:`). Absent = the format is not posted. */
  post?: 'feed' | 'story' | 'reel';
  // Pixel dimensions (always present — computed from mm+dpi for print/signage)
  widthPx: number;
  heightPx: number;
  // Physical dimensions (print/signage only)
  widthMm?: number;
  heightMm?: number;
  dpi?: number;
  bleedMm?: number;
  /** Print only (`pages: 4-64 by 4`): how many pages a document in this format may have: `min` to `max`, a multiple
   *  of `step` (1 without `by`). Absent: any number. */
  pages?: FormatPages;
  /** Print only (`baseline: 12pt` with `fields: 5l 2l`): the line grid the page stands on. Text baselines, fields and
   *  the margin are counted in its lines. */
  baseline?: FormatBaseline;
  /** Print only (`print-area: 15mm`): how close to the trim anything may print, in mm. Nothing nearer. */
  printAreaMm?: number;
  /** Print only (`fold: inside`): the pages face each other in pairs and fold on their inside edge. */
  fold?: 'inside';
  /** Where the format's guidelines come from (`source-name`, `source`, `source-date`, `source-note`): the issuer, the
   *  page read, the day it was read (YYYY-MM-DD) and a short summary. Information only; nothing is derived from it. */
  source?: FormatSource;
  // Optional grid override — absent means auto portrait/landscape selection
  grid?: { rows: number; cols: number };
  // Zones — always stored in px (mm values converted during parse)
  danger: ZoneInsets;
  gridCrop: ZoneInsets | null;
  comfort: number;      // px (0 if comfortMm is used)
  comfortMm?: number;   // mm (print/signage)
  /** Allowed purpose IDs from the `purposes:` field. Absent = all purposes allowed. */
  purposes?: string[];
}

export interface FormatPages { min: number; max: number; step: number }
/** A line grid: the line's height in mm, a field's height and the distance between two fields in lines, and the
 *  margin the fields leave, the same on all four sides, in mm. With type edges (`edges: cap`) `capMm` is the height of
 *  the capitals the fields start on, `gutterMm` the distance between two columns: the same as between two fields. */
export interface FormatBaseline { lineMm: number; field: number; gap: number; marginMm: number; capMm?: number; gutterMm?: number }

// ── Helpers ────────────────────────────────────────────────────────────────────

const ZONE_NONE: ZoneInsets = { top: 0, bottom: 0, left: 0, right: 0 };

function parsePositiveInt(s: string, fileName: string, lineNum: number, field: string): number {
  const n = parseInt(s, 10);
  if (isNaN(n) || n < 0) throw new Error(`${fileName}:${lineNum}: ${field} must be a non-negative integer, got "${s}"`);
  return n;
}

/** Parse inset shorthand into ZoneInsets (CSS-style):
 *  1 value: all sides equal
 *  2 values: top/bottom = v[0], left/right = v[1]
 *  4 values: top right bottom left */
function parseInsets(parts: string[], fileName: string, lineNum: number, field: string): ZoneInsets {
  if (parts.length === 1) {
    const v = parsePositiveInt(parts[0], fileName, lineNum, field);
    return { top: v, right: v, bottom: v, left: v };
  }
  if (parts.length === 2) {
    const v = parsePositiveInt(parts[0], fileName, lineNum, `${field} top/bottom`);
    const h = parsePositiveInt(parts[1], fileName, lineNum, `${field} left/right`);
    return { top: v, right: h, bottom: v, left: h };
  }
  if (parts.length === 4) {
    return {
      top:    parsePositiveInt(parts[0], fileName, lineNum, `${field} top`),
      right:  parsePositiveInt(parts[1], fileName, lineNum, `${field} right`),
      bottom: parsePositiveInt(parts[2], fileName, lineNum, `${field} bottom`),
      left:   parsePositiveInt(parts[3], fileName, lineNum, `${field} left`),
    };
  }
  throw new Error(`${fileName}:${lineNum}: ${field} requires 1, 2, or 4 values (got ${parts.length})`);
}

const inMm = (n: string, unit: string): number => unit === 'pt' ? parseFloat(n) * 25.4 / 72 : parseFloat(n);

function mmToPx(mm: number, dpi: number): number {
  return Math.round(mm * dpi / 25.4);
}

function scaleInsets(insets: ZoneInsets, factor: number): ZoneInsets {
  return {
    top:    Math.round(insets.top    * factor),
    right:  Math.round(insets.right  * factor),
    bottom: Math.round(insets.bottom * factor),
    left:   Math.round(insets.left   * factor),
  };
}

// ── Main parser ────────────────────────────────────────────────────────────────

export function parseFormatFile(content: string, fileName: string): ParsedFormat {
  const lines = content.split('\n');

  let id: string | undefined;
  let name: string | undefined;
  let label: string | undefined;
  let sublabel: string | undefined;
  let category: ParsedFormat['category'] | undefined;
  let post: ParsedFormat['post'];
  let widthPx: number | undefined;
  let heightPx: number | undefined;
  let widthMm: number | undefined;
  let heightMm: number | undefined;
  let dpi: number | undefined;
  let bleedMm: number | undefined;
  let pages: FormatPages | undefined;
  let pagesLine = 0;
  let grid: ParsedFormat['grid'] | undefined;
  let ruled: { mm: number; at: number } | undefined;
  let fieldLines: { field: number; gap: number; at: number } | undefined;
  let edgeCap: { mm: number; at: number } | undefined;
  let printArea: { mm: number; at: number } | undefined;
  let fold: { at: number } | undefined;
  const sourceKeys: { name?: string; url?: string; date?: string; note?: string; at?: number } = {};
  let danger: ZoneInsets = ZONE_NONE;
  let gridCrop: ZoneInsets | null = null;
  let comfortRaw: number | undefined;   // px for screen, mm for print/signage
  let comfortIsMm = false;
  let purposes: string[] | undefined;

  let i = 0;
  readLines(lines, () => i, n => { i = n; }, () => { for (; i < lines.length; i++) {
    const lineNum = i + 1;
    // Inline comments ("grid: 5 4   # rows × cols") are allowed; no format value contains "#"
    const line = lines[i].trim().replace(/\s+#.*$/, '');

    // Blank lines and comments
    if (!line || line.startsWith('#')) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value", got "${line}"`);

    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();

    switch (key) {
      case 'id':
        id = value;
        break;

      case 'name':
        name = value;
        break;

      case 'label':
        label = value;
        break;

      case 'sublabel':
        sublabel = value;
        break;

      case 'category':
        if (value !== 'instagram' && value !== 'facebook' && value !== 'linkedin' && value !== 'print' && value !== 'signage' && value !== 'presentation' && value !== 'digital-signage')
          throw new Error(`${fileName}:${lineNum}: category must be instagram, facebook, linkedin, print, signage, presentation, or digital-signage, got "${value}"`);
        category = value;
        break;

      case 'post':
        if (value !== 'feed' && value !== 'story' && value !== 'reel')
          throw new Error(`${fileName}:${lineNum}: post must be feed, story or reel, got "${value}"`);
        post = value;
        break;

      case 'size': {
        // "1080 1350" (px) or "594mm 297mm" (mm)
        const parts = value.split(/\s+/);
        if (parts.length !== 2) throw new Error(`${fileName}:${lineNum}: size requires 2 values, got "${value}"`);
        const isMm = parts[0].endsWith('mm');
        if (isMm) {
          widthMm = parseFloat(parts[0]);
          heightMm = parseFloat(parts[1]);
          if (isNaN(widthMm) || isNaN(heightMm) || widthMm <= 0 || heightMm <= 0)
            throw new Error(`${fileName}:${lineNum}: invalid mm dimensions "${value}"`);
          // px computed after dpi is parsed; set flag for now
        } else {
          widthPx = parsePositiveInt(parts[0], fileName, lineNum, 'width');
          heightPx = parsePositiveInt(parts[1], fileName, lineNum, 'height');
          if (widthPx <= 0 || heightPx <= 0)
            throw new Error(`${fileName}:${lineNum}: size values must be positive`);
        }
        break;
      }

      case 'dpi':
        dpi = parseInt(value, 10);
        if (isNaN(dpi) || dpi <= 0) throw new Error(`${fileName}:${lineNum}: dpi must be a positive integer, got "${value}"`);
        break;

      case 'bleed': {
        const raw = value.endsWith('mm') ? parseFloat(value) : parseFloat(value);
        if (isNaN(raw) || raw < 0) throw new Error(`${fileName}:${lineNum}: bleed must be a non-negative number, got "${value}"`);
        bleedMm = raw;
        break;
      }

      case 'pages': {
        const m = value.match(/^(\d+)-(\d+)(?:\s+by\s+(\d+))?$/);
        if (!m) throw new Error(`${fileName}:${lineNum}: pages must be "MIN-MAX" or "MIN-MAX by STEP", got "${value}"`);
        const [min, max, step] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 1)];
        if (min < 1 || max < min || step < 1) throw new Error(`${fileName}:${lineNum}: pages needs 1 ≤ MIN ≤ MAX and a STEP of 1 or more, got "${value}"`);
        if (min % step || max % step) throw new Error(`${fileName}:${lineNum}: pages: MIN and MAX are multiples of STEP, got "${value}"`);
        pages = { min, max, step };
        pagesLine = lineNum;
        break;
      }

      case 'grid': {
        const parts = value.split(/\s+/);
        if (parts.length !== 2) throw new Error(`${fileName}:${lineNum}: grid requires "rows cols", got "${value}"`);
        const rows = parseInt(parts[0], 10);
        const cols  = parseInt(parts[1], 10);
        if (isNaN(rows) || rows < 1 || isNaN(cols) || cols < 1)
          throw new Error(`${fileName}:${lineNum}: grid rows and cols must be positive integers`);
        grid = { rows, cols };
        break;
      }

      case 'baseline': {
        const m = value.match(/^(\d+(?:\.\d+)?)(pt|mm)$/);
        if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${lineNum}: baseline is the height of a line in pt or mm (e.g. "12pt"), got "${value}"`);
        ruled = { mm: inMm(m[1], m[2]), at: lineNum };
        break;
      }

      case 'fields': {
        const m = value.match(/^(\d+)l\s+(\d+)l$/);
        if (!m || Number(m[1]) < 1) throw new Error(`${fileName}:${lineNum}: fields is a field's height and the distance between two fields in lines (e.g. "5l 2l"), got "${value}"`);
        fieldLines = { field: Number(m[1]), gap: Number(m[2]), at: lineNum };
        break;
      }

      case 'edges': {
        const m = value.match(/^cap\s+(\d+(?:\.\d+)?)(pt|mm)$/);
        if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${lineNum}: edges is "cap HEIGHT" in pt or mm, the height of the running text's capitals (e.g. "cap 2.35mm"), got "${value}"`);
        edgeCap = { mm: inMm(m[1], m[2]), at: lineNum };
        break;
      }

      case 'print-area': {
        const m = value.match(/^(\d+(?:\.\d+)?)mm$/);
        if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${lineNum}: print-area is how close to the trim anything may print, in mm (e.g. "15mm"), got "${value}"`);
        printArea = { mm: parseFloat(m[1]), at: lineNum };
        break;
      }

      case 'fold': {
        if (value !== 'inside') throw new Error(`${fileName}:${lineNum}: fold must be inside, got "${value}"`);
        fold = { at: lineNum };
        break;
      }

      case 'source-name': case 'source': case 'source-date': case 'source-note': {
        sourceKeys.at ??= lineNum;
        if (!value) throw new Error(`${fileName}:${lineNum}: ${key} is empty`);
        if (key === 'source') {
          if (!/^https?:\/\/\S+$/.test(value)) throw new Error(`${fileName}:${lineNum}: source is the address of the page read (https://…), got "${value}"`);
          sourceKeys.url = value;
        } else if (key === 'source-date') {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw new Error(`${fileName}:${lineNum}: source-date is the day the source was read, YYYY-MM-DD, got "${value}"`);
          sourceKeys.date = value;
        } else if (key === 'source-name') sourceKeys.name = value;
        else sourceKeys.note = value;
        break;
      }

      case 'danger': {
        const parts = value.split(/\s+/);
        danger = parseInsets(parts, fileName, lineNum, 'danger');
        break;
      }

      case 'crop': {
        if (value === 'none') {
          gridCrop = null;
        } else {
          const parts = value.split(/\s+/);
          gridCrop = parseInsets(parts, fileName, lineNum, 'crop');
        }
        break;
      }

      case 'comfort': {
        const isMm = value.endsWith('mm');
        comfortIsMm = isMm;
        comfortRaw = isMm ? parseFloat(value) : parseFloat(value);
        if (isNaN(comfortRaw) || comfortRaw < 0)
          throw new Error(`${fileName}:${lineNum}: comfort must be a non-negative number, got "${value}"`);
        break;
      }

      case 'purposes': {
        purposes = value.split(/[\s,]+/).filter(Boolean);
        break;
      }

      default:
        throw new Error(`${fileName}:${lineNum}: unknown key "${key}"`);
    }
  } });

  // ── Validation ───────────────────────────────────────────────────────────────
  if (!id && !failedKey('id')) report(`${fileName}: missing required field "id"`);
  if (!label && !failedKey('label')) report(`${fileName}: missing required field "label"`);
  if (!sublabel && !failedKey('sublabel')) report(`${fileName}: missing required field "sublabel"`);
  if (!category && !failedKey('category')) report(`${fileName}: missing required field "category"`);

  if (pages && category !== 'print') throw new Error(`${fileName}:${pagesLine}: pages is for a print format, category is ${category}`);

  // ── The line grid ────────────────────────────────────────────────────────────
  let baseline: FormatBaseline | undefined;
  if (ruled || fieldLines) {
    const at = (ruled ?? fieldLines)!.at;
    if (!ruled || !fieldLines) throw new Error(`${fileName}:${at}: a line grid needs both "baseline:" and "fields:"`);
    if (category !== 'print' || widthMm === undefined || heightMm === undefined) throw new Error(`${fileName}:${at}: a line grid is for a print format with a size in mm`);
    if (!grid) throw new Error(`${fileName}:${at}: a line grid counts the fields of "grid:", the format names none`);
    const lines = grid.rows * fieldLines.field + (grid.rows - 1) * fieldLines.gap;
    // With type edges the grid starts on the first line's capitals and ends on the last line's baseline
    const gridMm = edgeCap ? edgeCap.mm + (lines - 1) * ruled.mm : lines * ruled.mm;
    const marginMm = (heightMm - gridMm) / 2;
    if (!(marginMm > 0)) throw new Error(`${fileName}:${at}: ${grid.rows} fields are ${lines} lines, ${gridMm.toFixed(1)} mm: more than the page's ${heightMm} mm`);
    baseline = { lineMm: ruled.mm, field: fieldLines.field, gap: fieldLines.gap, marginMm };
    if (edgeCap) {
      if (!(edgeCap.mm < ruled.mm)) throw new Error(`${fileName}:${edgeCap.at}: edges: capitals of ${edgeCap.mm.toFixed(2)} mm don't fit a line of ${ruled.mm.toFixed(2)} mm`);
      // From a field's last baseline to the capitals of the next field's first line
      baseline.capMm = edgeCap.mm;
      baseline.gutterMm = (fieldLines.gap + 1) * ruled.mm - edgeCap.mm;
      if (!(widthMm - 2 * marginMm - (grid.cols - 1) * baseline.gutterMm > 0)) throw new Error(`${fileName}:${edgeCap.at}: ${grid.cols} columns ${baseline.gutterMm.toFixed(1)} mm apart don't fit the page's ${widthMm} mm`);
    }
  }
  if (edgeCap && !baseline) throw new Error(`${fileName}:${edgeCap.at}: edges: type edges need a line grid ("baseline:" and "fields:")`);

  // ── The print area and the fold ──────────────────────────────────────────────
  for (const [key, given] of [['print-area', printArea], ['fold', fold]] as const) {
    if (given && (category !== 'print' || widthMm === undefined || heightMm === undefined)) throw new Error(`${fileName}:${given.at}: ${key} is for a print format with a size in mm`);
  }
  if (printArea && baseline && baseline.marginMm < printArea.mm) throw new Error(`${fileName}:${printArea.at}: print-area: the grid's margin is ${baseline.marginMm.toFixed(2)} mm, it would print inside the ${printArea.mm} mm that stay blank`);

  // ── The source ───────────────────────────────────────────────────────────────
  if (sourceKeys.at !== undefined && (!sourceKeys.url || !sourceKeys.date)) throw new Error(`${fileName}:${sourceKeys.at}: a source needs "source:" (the page's address) and "source-date:" (the day it was read)`);
  const source: FormatSource | undefined = sourceKeys.url && sourceKeys.date
    ? { ...(sourceKeys.name ? { name: sourceKeys.name } : {}), url: sourceKeys.url, date: sourceKeys.date, ...(sourceKeys.note ? { note: sourceKeys.note } : {}) } : undefined;

  // ── Resolve px dimensions for mm-based formats ───────────────────────────────
  const effectiveDpi = dpi ?? 300;
  if (widthMm !== undefined && heightMm !== undefined) {
    const pxPerMm = effectiveDpi / 25.4;
    const bleed = bleedMm ?? 0;
    widthPx  = Math.round((widthMm  + 2 * bleed) * pxPerMm);
    heightPx = Math.round((heightMm + 2 * bleed) * pxPerMm);
  }

  if ((widthPx === undefined || heightPx === undefined) && !failedKey('size'))
    report(`${fileName}: missing required field "size"`);

  // ── Convert zone insets from mm to px for physical formats ──────────────────────
  if (category === 'print' || category === 'signage') {
    const pxPerMm = effectiveDpi / 25.4;
    danger  = scaleInsets(danger, pxPerMm);
    if (gridCrop) gridCrop = scaleInsets(gridCrop, pxPerMm);
  }

  // ── Resolve comfort ──────────────────────────────────────────────────────────
  let comfort = 0;
  let comfortMm: number | undefined;
  if (comfortRaw !== undefined) {
    if (comfortIsMm || category === 'print' || category === 'signage') {
      comfortMm = comfortRaw;
    } else {
      comfort = Math.round(comfortRaw);
    }
  }

  return {
    id: id!, name, label: label!, sublabel: sublabel!, category: category!, post,
    widthPx: widthPx!, heightPx: heightPx!,
    widthMm, heightMm,
    dpi: dpi ?? (category === 'print' || category === 'signage' ? effectiveDpi : undefined),
    bleedMm,
    pages,
    ...(baseline ? { baseline } : {}),
    ...(printArea ? { printAreaMm: printArea.mm } : {}),
    ...(fold ? { fold: 'inside' as const } : {}),
    ...(source ? { source } : {}),
    grid,
    danger, gridCrop,
    comfort, comfortMm,
    purposes,
  };
}

// ── Edges ──────────────────────────────────────────────────────────────────────

/** The named edges of a sheet on a format with type edges, in mm from its top left corner. `columns[c]` and
 *  `fields[f]` count from 0 where the language counts from 1 ("column 3 left", "field 2 foot"); `lines[n]` is the
 *  baseline of line n + 1. A spread's columns count across both pages. `fold`: where the sheet folds, on a format
 *  with `fold: inside`: the middle of a spread, else the page's inside edge (`page`, from 1: odd pages lie right of
 *  the fold). `printArea`: the rectangle outside which nothing prints; at the fold it reaches the fold. */
export interface FormatEdges {
  widthMm: number; heightMm: number;
  columns: { left: number; right: number }[];
  fields: { top: number; foot: number }[];
  lines: number[];
  fold?: number;
  printArea?: { left: number; top: number; right: number; bottom: number };
}

export function formatEdges(format: ParsedFormat, sheet: { page?: number; spread?: boolean } = {}): FormatEdges {
  const { widthMm: pageW, heightMm, grid, baseline: b, printAreaMm } = format;
  if (!pageW || !heightMm || !grid || !b || b.capMm === undefined || b.gutterMm === undefined) throw new Error(`format "${format.id}": its edges need a line grid with type edges ("baseline:", "fields:", "edges:")`);
  const { marginMm, lineMm, capMm, gutterMm } = b;
  const widthMm = sheet.spread ? 2 * pageW : pageW;
  const colW = (pageW - 2 * marginMm - (grid.cols - 1) * gutterMm) / grid.cols;
  const columns = Array.from({ length: (sheet.spread ? 2 : 1) * grid.cols }, (_, c) => {
    const left = Math.floor(c / grid.cols) * pageW + marginMm + (c % grid.cols) * (colW + gutterMm);
    return { left, right: left + colW };
  });
  const fields = Array.from({ length: grid.rows }, (_, f) => {
    const top = marginMm + f * (b.field + b.gap) * lineMm;
    return { top, foot: top + capMm + (b.field - 1) * lineMm };
  });
  const count = grid.rows * b.field + (grid.rows - 1) * b.gap;
  const lines = Array.from({ length: count }, (_, n) => marginMm + capMm + n * lineMm);
  const fold = format.fold !== 'inside' ? undefined : sheet.spread ? pageW : sheet.page === undefined ? undefined : sheet.page % 2 ? 0 : pageW;
  const printArea = printAreaMm === undefined ? undefined : {
    left: fold === 0 ? 0 : printAreaMm, top: printAreaMm,
    right: !sheet.spread && fold === pageW ? pageW : widthMm - printAreaMm, bottom: heightMm - printAreaMm,
  };
  return { widthMm, heightMm, columns, fields, lines, ...(fold !== undefined ? { fold } : {}), ...(printArea ? { printArea } : {}) };
}
