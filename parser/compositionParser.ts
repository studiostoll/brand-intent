/**
 * Parser for .composition definition files.
 *
 * Strict, line-based format. Every line must match a known pattern or be blank.
 * Throws on parse errors with file name and line number.
 *
 * Row names: row 1 = index 0, row 2 = index 1, ..., row 6 = index 5 (1-based in files, 0-based in output)
 * Column names: 1=0, 2=1, 3=2, 4=3, 5=4, 6=5 (1-based in files, 0-based in output)
 */

import { SLOT_IDS, type SlotId } from './types';
import { attempt, failedKey, readLines, report } from './recover';

// ── Parsed types ──────────────────────────────────────────────────────────────

/** Grid Y keyword — resolved to actual % at layout time using buildGrid(). */
export type GridYKeyword = 'top' | 'center' | 'bottom';

export interface ParsedImageRegion {
  yStart: GridYKeyword;
  yEnd: GridYKeyword;
  colStart?: number;  // 0-based column (undefined = full width)
  colEnd?: number;    // 0-based column (undefined = full width)
}

/** Anchor keywords for illustration placement. */
export type IllustrationAnchor =
  | 'top-left' | 'top-center' | 'top-right'
  | 'center-left' | 'center' | 'center-right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right';

/** Parsed illustration placement from `illustration:` line. */
export interface ParsedIllustration {
  anchor: IllustrationAnchor;
  fit: 'width' | 'height';
  /** Scale as fraction 0–1 (e.g. 0.9 = 90% of canvas dimension). */
  scale: number;
  /** Offset from anchor position in % of canvas [x, y]. Positive = right/down. */
  offset?: [number, number];
}

const ILLUSTRATION_ANCHORS = new Set<string>([
  'top-left', 'top-center', 'top-right',
  'center-left', 'center', 'center-right',
  'bottom-left', 'bottom-center', 'bottom-right',
]);

export interface ParsedComposition {
  /** Programmatic ID (from `id:` line, or fallback from first `#` line). */
  id: string;
  /** Human-readable display name (from `name:` line, or falls back to id). */
  name: string;
  description: string;
  /** Explicit layout mode. 'flow' | 'grid' | null (inferred from structure). */
  mode: 'flow' | 'grid' | null;
  image: 'full' | 'none' | ParsedImageRegion;
  /** Whether `image:` was explicitly written (vs. defaulted to 'full'). */
  imageExplicit: boolean;
  logo: { row: number | GridYKeyword; col: 'left' | 'center' | 'right'; size?: 's' | 'm' | 'l' } | null;
  /** When true, the layout explicitly disallows logos (`logo: none` in .layout). */
  logoNone?: boolean;
  /** Icon slot placement (optional). */
  icon?: { row: number | GridYKeyword; col: 'left' | 'center' | 'right'; size?: 's' | 'm' | 'l' };
  /** Standalone slots (empty if composition uses flow:). */
  slots: ParsedSlot[];
  /** Sticky regions — composed repetition areas (logo, label). */
  sticky: ParsedStickyRegion[];
  /** The plain flow: content-driven, fills the area the sticky bars leave (null without one). */
  flow: ParsedFlowRegion | null;
  /** Anchored flows (`flow: top|center|bottom [TOKEN]`): each block is pinned to an edge or the centre of the safe area and as tall as its content; they don't push each other. Empty without them. Never combined with a plain flow. */
  anchoredFlows: ParsedFlowRegion[];
  /** Illustration placement (grid mode only for now). */
  illustration?: ParsedIllustration;
}

/** A sticky (repetition) region — composed elements that don't participate in flow. */
export interface ParsedStickyRegion {
  position: 'top' | 'bottom' | 'left' | 'right';
  /** Size token — determines bar height and logo/label sizing. Default: 'm'. */
  size: 's' | 'm' | 'l';
  items: ParsedStickyItem[];
}

export interface ParsedStickyItem {
  type: 'logo' | 'slot' | 'icon';
  /** For logo: alignment. For slot: slot ID. */
  id?: string;
  align: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'center' | 'bottom';
  size?: 's' | 'm' | 'l';
}

/** Spacing tokens of a `.brand` `spacing:` block. */
export type SpacingToken = 'xs' | 's' | 'm' | 'l' | 'xl' | '2xl' | '3xl';
const SPACING_TOKENS: readonly string[] = ['xs', 's', 'm', 'l', 'xl', '2xl', '3xl'];

/**
 * An anchored flow's distance: a spacing token, or a number in cqmin (% of the canvas's shorter
 * side, like every number in the language). A centre offset is signed, down positive: a number carries
 * its sign, a token upwards is written `-TOKEN`.
 */
export type FlowDistance = SpacingToken | `-${SpacingToken}` | number;

/** Reads "TOKEN" or "NUMBER" (top/bottom) or "+TOKEN", "-TOKEN", "+NUMBER", "-NUMBER" (center); throws with `where` on anything else. */
function readFlowDistance(raw: string, edge: 'top' | 'center' | 'bottom', where: string): FlowDistance {
  const fail = (msg: string): never => { throw new Error(`${where}: ${msg}`); };
  if (edge === 'center') {
    const m = raw.match(/^([+-])(.+)$/);
    if (!m) return fail(`a centre offset needs a sign: +${raw} moves it down, -${raw} up`);
    const [, sign, rest] = m;
    if (SPACING_TOKENS.includes(rest)) return (sign === '-' ? `-${rest}` : rest) as FlowDistance;
    if (/^\d+(?:\.\d+)?$/.test(rest)) return (sign === '-' ? -1 : 1) * parseFloat(rest);
    return fail(`invalid centre offset "${raw}" (expected +/- a spacing token or a number)`);
  }
  if (SPACING_TOKENS.includes(raw)) return raw as SpacingToken;
  if (/^\d+(?:\.\d+)?$/.test(raw)) return parseFloat(raw);
  return fail(`invalid flow distance "${raw}" (expected a spacing token: ${SPACING_TOKENS.join(', ')}, or a number in cqmin)`);
}

/** A flow's width: the share of the full width, and the side the column stands on (default: the first slot's text alignment). */
export interface FlowWidth {
  width: number;
  side?: 'left' | 'center' | 'right';
}

/** A flow region — where content flows. */
export interface ParsedFlowRegion {
  /**
   * Anchored flow: pinned to the top or bottom edge of the safe area, `distance` from it (or on the edge),
   * or to its centre, `distance` being the signed offset (down positive). `formats` holds a distance per
   * format id (`on FORMAT: VALUE`); a format without one takes `distance`. As tall as its content.
   */
  anchor?: { edge: 'top' | 'center' | 'bottom'; distance?: FlowDistance; formats?: Record<string, FlowDistance> };
  /** Anchored flow: the width of the block per format id (`on FORMAT: width FRACTION [SIDE]`); a format without one takes `width` and `widthSide`. */
  formatWidths?: Record<string, FlowWidth>;
  /** Panel positioning (null = fill remaining space). */
  panel?: {
    position: string;  // e.g. 'bottom-left', 'top-right'
    widthFraction: number;
    heightFraction: number;
    /** `inset`: the box keeps its size, its outer edges sit on the safe-area lines, equal padding inside. */
    inset?: boolean;
  };
  /** Split: text occupies a fraction from one edge, image fills the rest. */
  split?: {
    edge: 'top' | 'bottom' | 'left' | 'right';
    fraction: number;  // e.g. 0.5 = half, 0.333 = one third
  };
  /** Width: the flow's content takes this share of the flow's width (e.g. 0.75), on `widthSide`. No surface behind it. */
  width?: number;
  /** Where a narrower flow's column stands; without it, on the side the first slot's text is aligned to. */
  widthSide?: 'left' | 'center' | 'right';
  /** Flow direction (default: vertical). */
  direction: 'vertical' | 'horizontal';
  /** Number of text columns (default: 1). */
  columns?: number;
  /** Gap between columns — spacing token name (default: 'm'). */
  columnGap?: string;
  items: ParsedFlowItem[];
}

export interface ParsedSlot {
  id: SlotId;
  row: number;
  colStart: number;
  colEnd: number;
  textAlign: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'center' | 'bottom';
}

export interface ParsedFlowIcon {
  type: 'icon';
  align: 'left' | 'center' | 'right';
  /** Size token (s/m/l). Default: 'm'. */
  size: 's' | 'm' | 'l';
}

/** The page photo as a flow item: its width is a share of the flow's width, its height follows the photo. */
export interface ParsedFlowPhoto {
  type: 'photo';
  align: 'left' | 'center' | 'right';
  /** Size token (s/m/l = 1/3, 1/2, 2/3 of the flow width). Default: 'm'. */
  size: 's' | 'm' | 'l';
}

export type ParsedFlowItem = ParsedFlowSlot | ParsedSpacer | ParsedDivider | ParsedFlowIcon | ParsedFlowPhoto;

export interface ParsedFlowSlot {
  type: 'slot';
  id: SlotId;
  textAlign: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'center' | 'bottom';
  /** Number of text columns for this slot (default: 1). */
  columns?: number;
  /** Gap between columns — spacing token name. */
  columnGap?: string;
}

export interface ParsedSpacer {
  type: 'spacer';
  /** Token name from figma-tokens.json spacing (e.g. 's', 'm', 'l', 'xl') or 'auto'. */
  size: string;
}

export interface ParsedDivider {
  type: 'divider';
  /** 'ruler' (thick, accent color) or 'hairline' (thin, muted). */
  variant: 'ruler' | 'hairline';
}

// ── Constants ─────────────────────────────────────────────────────────────────

const GRID_Y_KEYWORDS = new Set<string>(['top', 'center', 'bottom']);

const VALID_SLOTS = new Set<string>(SLOT_IDS);
// Spacer names: 'auto' + any key from figma-tokens.json spacing (s, m, l, xl, etc.)
// Parser accepts any alphanumeric name — validation against actual tokens happens at render time.

// ── Column parsing ────────────────────────────────────────────────────────────

/** Parse a column value: "1"--N (mapped to 0-based). */
function parseCol(value: string, fileName: string, lineNum: number, maxCol = 12): number {
  const n = parseInt(value, 10);
  if (isNaN(n) || n < 1 || n > maxCol) {
    throw new Error(`${fileName}:${lineNum}: invalid column "${value}" (expected 1--${maxCol})`);
  }
  return n - 1; // 1-based → 0-based
}

/** Parse a column range "A--B" where A and B are column values. */
function parseColRange(range: string, fileName: string, lineNum: number, maxCol = 12): { start: number; end: number } {
  const parts = range.split('--');
  if (parts.length !== 2) {
    throw new Error(`${fileName}:${lineNum}: invalid column range "${range}" (expected "A--B")`);
  }
  const start = parseCol(parts[0].trim(), fileName, lineNum, maxCol);
  const end = parseCol(parts[1].trim(), fileName, lineNum, maxCol);
  return { start, end };
}

/** Validate a logo/icon col keyword (must be left, center, or right). */
function resolveColKeyword(raw: string, fileName: string, lineNum: number): 'left' | 'center' | 'right' {
  if (raw === 'left' || raw === 'center' || raw === 'right') return raw;
  throw new Error(`${fileName}:${lineNum}: invalid col keyword "${raw}" (expected left, center, or right)`);
}

// ── Main parser ───────────────────────────────────────────────────────────────

export function parseCompositionFile(content: string, fileName: string): ParsedComposition {
  const lines = content.split('\n');

  let id = '';
  let name = '';
  let description = '';
  let mode: 'flow' | 'grid' | null = null;
  let image: ParsedComposition['image'] | null = null;
  let imageExplicit = false;
  let logo: ParsedComposition['logo'] = null;
  let logoNone = false;
  let icon: ParsedComposition['icon'] | undefined = undefined;
  const slots: ParsedSlot[] = [];
  const sticky: ParsedStickyRegion[] = [];
  let flow = null as ParsedFlowRegion | null;
  const anchoredFlows: ParsedFlowRegion[] = [];
  let illustration: ParsedIllustration | undefined = undefined;

  /** Parse a fraction string like "2/3" → 0.667. */
  function parseFraction(s: string, ctx: string): number {
    const parts = s.split('/');
    if (parts.length !== 2) throw new Error(`${ctx}: invalid fraction "${s}" (expected "N/M")`);
    const num = parseInt(parts[0], 10);
    const den = parseInt(parts[1], 10);
    if (isNaN(num) || isNaN(den) || den === 0) throw new Error(`${ctx}: invalid fraction "${s}"`);
    return num / den;
  }
  /** Parse "FRACTION [left|center|right]", the value of a flow's width. */
  function parseFlowWidth(parts: string[], ctx: string): FlowWidth {
    const [fraction, side, ...rest] = parts;
    if (!fraction || rest.length) throw new Error(`${ctx}: invalid flow width (expected: width N/M [left|center|right])`);
    const width = parseFraction(fraction, ctx);
    if (width <= 0 || width > 1) throw new Error(`${ctx}: flow width "${fraction}" must be above 0 and at most 1/1`);
    if (side !== undefined && side !== 'left' && side !== 'center' && side !== 'right') throw new Error(`${ctx}: invalid flow width side "${side}" (expected left, center, right)`);
    return { width, ...(side ? { side } : {}) };
  }
  // For backward compat: track first # line text for fallback id
  let firstHashText = '';

  let i = 0;
  readLines(lines, () => i, n => { i = n; }, () => { for (; i < lines.length; i++) {
    const lineNum = i + 1;
    const raw = lines[i];
    const fullLine = raw.trim();

    // Blank line
    if (fullLine === '') continue;

    // Comment — ALL # lines go to description now
    if (fullLine.startsWith('#')) {
      const text = fullLine.slice(1).trim();
      if (!firstHashText) firstHashText = text;
      description = description ? `${description} ${text}` : text;
      continue;
    }

    // Inline comments after a value are allowed; a composition has no free text that could hold "#"
    const line = fullLine.replace(/\s+#.*$/, '');

    // id: field
    if (line.startsWith('id:')) {
      id = line.slice(3).trim();
      continue;
    }

    // name: field
    if (line.startsWith('name:')) {
      name = line.slice(5).trim();
      continue;
    }

    // mode: flow | grid (accepts legacy "compose" as alias for "grid")
    if (line.startsWith('mode:')) {
      const raw = line.slice(5).trim();
      const value = raw === 'compose' ? 'grid' : raw;
      if (value !== 'flow' && value !== 'grid') {
        throw new Error(`${fileName}:${lineNum}: invalid mode "${value}" (expected "flow" or "grid")`);
      }
      mode = value;
      continue;
    }

    // Image region: "full", "none", "top--center", "top--center cols 1--2"
    if (line.startsWith('image:')) {
      const value = line.slice(6).trim();
      imageExplicit = true;
      if (value === 'none') {
        image = 'none';
        continue;
      }
      if (value === 'full') {
        image = 'full';
      } else {
        // Parse "yStart--yEnd" with optional "cols N--M"
        const match = value.match(/^(\w+)--(\w+)(?:\s+cols\s+(\S+))?$/);
        if (!match) throw new Error(`${fileName}:${lineNum}: invalid image region "${value}" (expected "full" or "keyword--keyword [cols N--M]")`);
        const [, yStartStr, yEndStr, colRangeStr] = match;
        if (!GRID_Y_KEYWORDS.has(yStartStr)) throw new Error(`${fileName}:${lineNum}: unknown grid keyword "${yStartStr}" (expected top, center, bottom)`);
        if (!GRID_Y_KEYWORDS.has(yEndStr)) throw new Error(`${fileName}:${lineNum}: unknown grid keyword "${yEndStr}" (expected top, center, bottom)`);
        const parsed: ParsedImageRegion = { yStart: yStartStr as GridYKeyword, yEnd: yEndStr as GridYKeyword };
        if (colRangeStr) {
          const cols = parseColRange(colRangeStr, fileName, lineNum);
          if (typeof cols.start !== 'number') throw new Error(`${fileName}:${lineNum}: image cols cannot use dynamic expressions`);
          parsed.colStart = cols.start;
          parsed.colEnd = cols.end;
        }
        image = parsed;
      }
      continue;
    }

    // Illustration placement: "illustration: bottom-center fit-width 90%"
    if (line.startsWith('illustration:')) {
      const parts = line.slice(13).trim().split(/\s+/);
      if (parts.length < 3) throw new Error(`${fileName}:${lineNum}: invalid illustration line — expected "illustration: <anchor> <fit-width|fit-height> <N%>"`);
      const anchor = parts[0];
      if (!ILLUSTRATION_ANCHORS.has(anchor)) throw new Error(`${fileName}:${lineNum}: invalid illustration anchor "${anchor}" (expected ${[...ILLUSTRATION_ANCHORS].join(', ')})`);
      const fitStr = parts[1];
      if (fitStr !== 'fit-width' && fitStr !== 'fit-height') throw new Error(`${fileName}:${lineNum}: invalid illustration fit "${fitStr}" (expected fit-width or fit-height)`);
      const scaleStr = parts[2];
      const scaleMatch = scaleStr.match(/^(\d+(?:\.\d+)?)%$/);
      if (!scaleMatch) throw new Error(`${fileName}:${lineNum}: invalid illustration scale "${scaleStr}" (expected e.g. "90%")`);
      const scale = parseFloat(scaleMatch[1]) / 100;
      if (scale <= 0 || scale > 2) throw new Error(`${fileName}:${lineNum}: illustration scale out of range (expected 1%–200%)`);
      const illu: ParsedIllustration = { anchor: anchor as IllustrationAnchor, fit: fitStr === 'fit-width' ? 'width' : 'height', scale };
      // Optional: "offset X Y" in % of canvas (positive = right/down)
      if (parts.length >= 5 && parts[3] === 'offset') {
        const ox = parseFloat(parts[4]);
        const oy = parts.length >= 6 ? parseFloat(parts[5]) : 0;
        if (!isNaN(ox) && !isNaN(oy)) illu.offset = [ox, oy];
      }
      illustration = illu;
      continue;
    }

    // grid: is no longer used in layout files (format owns the grid). Silently skip.
    if (line.startsWith('grid:')) {
      console.warn(`${fileName}:${lineNum}: "grid:" in layout files is no longer needed — format defines the grid`);
      continue;
    }

    // Logo: "logo: row N X [size]" or "logo: top/center/bottom X [size]"
    // col: left | center | right
    // size: s | m | l (optional, defaults to m)
    if (line.startsWith('logo:')) {
      const logoValue = line.slice(5).trim();
      if (logoValue === 'none') {
        logo = null;
        logoNone = true;
        continue;
      }
      // Grid keyword form: "logo: top/center/bottom [col] X [s|m|l]"
      const kwMatch = line.match(/^logo:\s+(top|center|bottom)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
      if (kwMatch) {
        const col = resolveColKeyword(kwMatch[2], fileName, lineNum);
        logo = { row: kwMatch[1] as GridYKeyword, col, size: (kwMatch[3] as 's' | 'm' | 'l') ?? undefined };
        continue;
      }
      // Row number form: "logo: row N [col] X [s|m|l]"
      const rowMatch = line.match(/^logo:\s+row\s+(\d+)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
      if (rowMatch) {
        const col = resolveColKeyword(rowMatch[2], fileName, lineNum);
        logo = { row: parseInt(rowMatch[1], 10) - 1, col, size: (rowMatch[3] as 's' | 'm' | 'l') ?? undefined };
        continue;
      }
      throw new Error(`${fileName}:${lineNum}: invalid logo line "${line}" (expected "logo: row N left|center|right" or "logo: top/center/bottom left|center|right")`);
    }

    // Icon: "icon: top X [s|m|l]" or "icon: row N X [s|m|l]"
    if (line.startsWith('icon:')) {
      const kwMatch = line.match(/^icon:\s+(top|center|bottom)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
      if (kwMatch) {
        const col = resolveColKeyword(kwMatch[2], fileName, lineNum);
        icon = { row: kwMatch[1] as GridYKeyword, col, size: (kwMatch[3] as 's' | 'm' | 'l') ?? undefined };
        continue;
      }
      const rowMatch = line.match(/^icon:\s+row\s+(\d+)\s+(?:col\s+)?(left|center|right)(?:\s+(s|m|l))?\s*$/);
      if (rowMatch) {
        const col = resolveColKeyword(rowMatch[2], fileName, lineNum);
        icon = { row: parseInt(rowMatch[1], 10) - 1, col, size: (rowMatch[3] as 's' | 'm' | 'l') ?? undefined };
        continue;
      }
      throw new Error(`${fileName}:${lineNum}: invalid icon line "${line}"`);
    }

    // ── New flow DSL: sticky: and flow: blocks ────────────────────────────────

    // Sticky region: "sticky: top [s|m|l]" — size token optional, defaults to 'm'
    if (line.startsWith('sticky:')) {
      const stickyParts = line.slice(7).trim().split(/\s+/);
      const position = stickyParts[0] as 'top' | 'bottom' | 'left' | 'right';
      if (!['top', 'bottom', 'left', 'right'].includes(position)) {
        throw new Error(`${fileName}:${lineNum}: invalid sticky position "${position}" (expected top, bottom, left, right)`);
      }
      const stickySize = (stickyParts[1] as 's' | 'm' | 'l') ?? 'm';
      if (!['s', 'm', 'l'].includes(stickySize)) {
        throw new Error(`${fileName}:${lineNum}: invalid sticky size "${stickyParts[1]}" (expected s, m, l)`);
      }
      const stickyItems: ParsedStickyItem[] = [];
      // Read indented items (| prefix) — skip blank lines within the block
      readLines(lines, () => i, n => { i = n - 1; }, () => { while (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        if (nextLine === '') { i++; continue; }
        if (!nextLine.startsWith('|')) break;
        i++;
        const itemStr = nextLine.slice(1).trim();
        // Parse: "logo <align> [size]" or "<slotId> <align>"
        const parts = itemStr.split(/\s+/);
        // Parse optional vertical alignment: "meta left bottom" or "logo right" or "logo left s"
        const VALIGNS = ['top', 'center', 'bottom'];
        const parseVAlign = (p: string | undefined) => VALIGNS.includes(p ?? '') ? p as 'top' | 'center' | 'bottom' : undefined;
        if (parts[0] === 'logo') {
          // logo <align> [top|center|bottom] [s|m|l]
          const vAlign = parseVAlign(parts[2]);
          const sizeIdx = vAlign ? 3 : 2;
          stickyItems.push({
            type: 'logo',
            align: (parts[1] as 'left' | 'center' | 'right') ?? 'left',
            verticalAlign: vAlign,
            size: parts[sizeIdx] as 's' | 'm' | 'l' | undefined,
          });
        } else if (parts[0] === 'icon') {
          stickyItems.push({
            type: 'icon',
            align: (parts[1] as 'left' | 'center' | 'right') ?? 'left',
            verticalAlign: parseVAlign(parts[2]),
          });
        } else if (VALID_SLOTS.has(parts[0])) {
          stickyItems.push({
            type: 'slot',
            id: parts[0],
            align: (parts[1] as 'left' | 'center' | 'right') ?? 'left',
            verticalAlign: parseVAlign(parts[2]),
          });
        } else {
          throw new Error(`${fileName}:${i + 1}: unknown sticky item "${parts[0]}"`);
        }
      } });
      sticky.push({ position, size: stickySize, items: stickyItems });
      continue;
    }

    // Flow region: "flow:" / "flow: panel bottom-left 2/3 1/1"
    if (line.startsWith('flow:')) {
      const value = line.slice(5).trim();
      let panel: ParsedFlowRegion['panel'] = undefined;
      let direction: 'vertical' | 'horizontal' = 'vertical';
      let columns: number | undefined;
      let columnGap: string | undefined;

      let split: ParsedFlowRegion['split'] = undefined;
      let flowWidth: FlowWidth | undefined;
      let formatWidths: Record<string, FlowWidth> | undefined;
      let anchor: ParsedFlowRegion['anchor'] = undefined;
      const firstWord = value.split(/\s+/)[0];

      if (firstWord === 'top' || firstWord === 'center' || firstWord === 'bottom') {
        // Anchored flow: "flow: top [DISTANCE]", "flow: bottom [DISTANCE]", "flow: center [+/-OFFSET]"
        const parts = value.split(/\s+/);
        if (parts.length > 2) throw new Error(`${fileName}:${lineNum}: unexpected "${parts.slice(2).join(' ')}" in anchored flow (expected: flow: top|bottom [DISTANCE] or flow: center [+/-OFFSET])`);
        anchor = { edge: firstWord };
        if (parts[1] !== undefined) {
          anchor.distance = readFlowDistance(parts[1], firstWord, `${fileName}:${lineNum}`);
        }
      } else if (value.startsWith('panel')) {
        // Parse: "panel <position> [<width>] [<height>] [inset]"
        const all = value.split(/\s+/);
        const inset = all.includes('inset');
        const parts = all.filter(p => p !== 'inset');
        const pos = parts[1] ?? 'bottom-left';
        const wFrac = parts[2] ? parseFraction(parts[2], `${fileName}:${lineNum}`) : 2 / 3;
        const hFrac = parts[3] ? parseFraction(parts[3], `${fileName}:${lineNum}`) : wFrac;
        if (parts.length > 4) throw new Error(`${fileName}:${lineNum}: unexpected "${parts.slice(4).join(' ')}" in panel (expected: panel <position> [<width>] [<height>] [inset])`);
        panel = { position: pos, widthFraction: wFrac, heightFraction: hFrac, ...(inset ? { inset: true } : {}) };
      } else if (value.startsWith('split')) {
        // Parse: "split <edge> [<fraction>]"  — e.g. "split bottom 1/2"
        const parts = value.split(/\s+/);
        const edge = parts[1] as 'top' | 'bottom' | 'left' | 'right';
        if (!['top', 'bottom', 'left', 'right'].includes(edge)) {
          throw new Error(`${fileName}:${lineNum}: invalid split edge "${edge}" — expected top, bottom, left, right`);
        }
        const fraction = parts[2] ? parseFraction(parts[2], `${fileName}:${lineNum}`) : 0.5;
        split = { edge, fraction };
      } else if (value.startsWith('width')) {
        // Parse: "width <fraction> [side]"  — e.g. "width 3/4", "width 7/8 center"
        flowWidth = parseFlowWidth(value.split(/\s+/).slice(1), `${fileName}:${lineNum}`);
      } else if (value) {
        throw new Error(`${fileName}:${lineNum}: unknown flow type "${value}" (expected top, center, bottom, panel, split or width)`);
      }

      const flowItems: ParsedFlowItem[] = [];
      // Read indented items (| prefix or "direction:" property) — skip blank lines within the block
      readLines(lines, () => i, n => { i = n - 1; }, () => { while (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        if (nextLine === '') { i++; continue; }
        const onWidth = nextLine.match(/^on\s+(\S+?):\s+width(?:\s+(.*))?$/);
        if (onWidth) {
          i++;
          const ctx = `${fileName}:${i + 1}`;
          if (!anchor) throw new Error(`${ctx}: "on FORMAT:" is only allowed in an anchored flow (flow: top|center|bottom)`);
          const [, formatId, raw] = onWidth;
          formatWidths ??= {};
          if (formatId in formatWidths) throw new Error(`${ctx}: format "${formatId}" has a width twice in this flow`);
          formatWidths[formatId] = parseFlowWidth((raw ?? '').split(/\s+/).filter(Boolean), ctx);
          continue;
        }
        const onFormat = nextLine.match(/^on\s+(\S+?):\s+(\S+)$/);
        if (onFormat || nextLine.startsWith('on ')) {
          i++;
          if (!anchor) throw new Error(`${fileName}:${i + 1}: "on FORMAT:" is only allowed in an anchored flow (flow: top|center|bottom)`);
          if (!onFormat) throw new Error(`${fileName}:${i + 1}: invalid "${nextLine}" (expected: on FORMAT: DISTANCE, e.g. on 4:5: 12.04)`);
          const [, formatId, raw] = onFormat;
          const d = readFlowDistance(raw, anchor.edge, `${fileName}:${i + 1}`);
          anchor.formats ??= {};
          if (formatId in anchor.formats) throw new Error(`${fileName}:${i + 1}: format "${formatId}" has a distance twice in this flow`);
          anchor.formats[formatId] = d;
          continue;
        }
        if (nextLine.startsWith('width:')) {
          i++;
          const ctx = `${fileName}:${i + 1}`;
          if (!anchor) throw new Error(`${ctx}: "width:" is only allowed in an anchored flow (a plain flow is written "flow: width N/M [left|center|right]")`);
          if (flowWidth) throw new Error(`${ctx}: the flow has a width twice`);
          flowWidth = parseFlowWidth(nextLine.slice(6).trim().split(/\s+/).filter(Boolean), ctx);
          continue;
        }
        if (nextLine.startsWith('direction:')) {
          i++;
          const dir = nextLine.slice(10).trim();
          if (dir === 'horizontal') direction = 'horizontal';
          else if (dir === 'vertical') direction = 'vertical';
          else throw new Error(`${fileName}:${i + 1}: invalid direction "${dir}" (expected vertical, horizontal)`);
          continue;
        }
        if (nextLine.startsWith('columns:')) {
          i++;
          const n = parseInt(nextLine.slice(8).trim(), 10);
          if (isNaN(n) || n < 1 || n > 6) throw new Error(`${fileName}:${i + 1}: invalid columns "${nextLine.slice(8).trim()}" (expected 1–6)`);
          columns = n;
          continue;
        }
        if (nextLine.startsWith('column-gap:')) {
          i++;
          columnGap = nextLine.slice(11).trim();
          continue;
        }
        if (!nextLine.startsWith('|')) break;
        i++;
        const itemStr = nextLine.slice(1).trim();
        // Parse flow item syntax
        if (itemStr === 'photo' || itemStr.startsWith('photo ')) {
          const photoParts = itemStr.split(/\s+/);
          const align = photoParts[1] ?? 'center';
          const size = photoParts[2] ?? 'm';
          if (!['left', 'center', 'right'].includes(align)) throw new Error(`${fileName}:${i + 1}: invalid photo align "${align}" (expected left, center, right)`);
          if (!['s', 'm', 'l'].includes(size)) throw new Error(`${fileName}:${i + 1}: invalid photo size "${size}" (expected s, m, l)`);
          if (photoParts.length > 3) throw new Error(`${fileName}:${i + 1}: unexpected "${photoParts.slice(3).join(' ')}" after photo (expected: photo ALIGN [SIZE])`);
          if (flowItems.some(it => it.type === 'photo')) throw new Error(`${fileName}:${i + 1}: a flow has one photo at most`);
          flowItems.push({ type: 'photo', align: align as ParsedFlowPhoto['align'], size: size as ParsedFlowPhoto['size'] });
        } else if (itemStr.startsWith('icon')) {
          const iconParts = itemStr.split(/\s+/);
          const align = (iconParts[1] as 'left' | 'center' | 'right') ?? 'center';
          const size = (iconParts[2] as 's' | 'm' | 'l') ?? 'm';
          flowItems.push({ type: 'icon', align, size });
        } else if (itemStr.startsWith('spacer-')) {
          const size = itemStr.slice(7);
          flowItems.push({ type: 'spacer', size });
        } else if (itemStr.startsWith('divider-')) {
          const variant = itemStr.slice(8) as 'ruler' | 'hairline';
          flowItems.push({ type: 'divider', variant });
        } else {
          // Slot: "primary left [top|center|bottom] [columns:N] [gap:M]"
          const parts = itemStr.split(/\s+/);
          const slotId = parts[0];
          if (!VALID_SLOTS.has(slotId)) throw new Error(`${fileName}:${i + 1}: unknown slot "${slotId}" in flow block`);
          const align = (parts[1] as 'left' | 'center' | 'right') ?? 'left';
          const VALIGNS = ['top', 'center', 'bottom'];
          let vAlign: 'top' | 'center' | 'bottom' | undefined;
          let slotCols: number | undefined;
          let slotGap: string | undefined;
          for (let p = 2; p < parts.length; p++) {
            if (VALIGNS.includes(parts[p])) {
              vAlign = parts[p] as 'top' | 'center' | 'bottom';
            } else if (parts[p].startsWith('columns:')) {
              slotCols = parseInt(parts[p].slice(8), 10);
              if (isNaN(slotCols) || slotCols < 1 || slotCols > 6) throw new Error(`${fileName}:${i + 1}: invalid columns "${parts[p].slice(8)}"`);
            } else if (parts[p].startsWith('gap:')) {
              slotGap = parts[p].slice(4);
            }
          }
          flowItems.push({ type: 'slot', id: slotId as SlotId, textAlign: align, verticalAlign: vAlign, columns: slotCols, columnGap: slotGap });
        }
      } });

      const widthFields = flowWidth ? { width: flowWidth.width, ...(flowWidth.side ? { widthSide: flowWidth.side } : {}) } : {};
      if (anchor) {
        if (flowItems.some(it => it.type === 'spacer' && it.size === 'auto')) throw new Error(`${fileName}:${lineNum}: "spacer-auto" in an anchored flow (the block is as tall as its content, so there is no room to fill)`);
        if (flowItems.some(it => it.type === 'photo')) throw new Error(`${fileName}:${lineNum}: "| photo" is only allowed in a plain "flow:"`);
        anchoredFlows.push({ anchor, ...widthFields, ...(formatWidths ? { formatWidths } : {}), direction, columns, columnGap, items: flowItems });
      } else {
        if (flow) throw new Error(`${fileName}:${lineNum}: a second plain "flow:" (a composition has one plain flow, or several anchored ones: flow: top|center|bottom)`);
        flow = { panel, split, ...widthFields, direction, columns, columnGap, items: flowItems };
      }
      continue;
    }

    // ── Removed: group syntax (migrated to flow mode) ────────────────────────

    if (line.startsWith('group:')) {
      throw new Error(`${fileName}:${lineNum}: "group:" syntax is removed — use "flow:" with "split" instead`);
    }

    // Ungrouped slot: "primary  row 3  cols 1--4  left" or "meta  bottom  cols 1--2  left bottom"
    // Alignment: one keyword = horizontal only (vertical defaults to top)
    //            two keywords = horizontal + vertical (e.g. "left bottom", "center center")
    const rowSlotMatch = line.match(/^(\w+)\s+(?:row\s+)?(\d+|top|center|bottom)\s+cols\s+(\S+)\s+(left|center|right)(?:\s+(top|center|bottom))?$/);
    if (rowSlotMatch) {
      const [, slotId, rowStr, colRange, hAlign, vAlign] = rowSlotMatch;
      if (!VALID_SLOTS.has(slotId)) throw new Error(`${fileName}:${lineNum}: unknown slot "${slotId}"`);
      // Keyword rows use negative sentinels (same convention as logo): top=-1, center=-2, bottom=-3
      const rowNum = rowStr === 'top' ? -1 : rowStr === 'center' ? -2 : rowStr === 'bottom' ? -3 : parseInt(rowStr, 10) - 1;
      const cols = parseColRange(colRange, fileName, lineNum, 12);
      slots.push({
        id: slotId as SlotId,
        row: rowNum,
        colStart: cols.start,
        colEnd: cols.end,
        textAlign: hAlign as 'left' | 'center' | 'right',
        ...(vAlign ? { verticalAlign: vAlign as 'top' | 'center' | 'bottom' } : {}),
      });
      continue;
    }

    // Unknown line
    throw new Error(`${fileName}:${lineNum}: unexpected "${line}"`);
  } });

  // Backward compat: if no id: line but we have a first # line, use it as id
  if (!id) {
    if (firstHashText) {
      console.warn(`${fileName}: deprecated — add "id: ${firstHashText}" line (first # line used as fallback id)`);
      id = firstHashText;
    } else {
      if (!failedKey('id')) report(`${fileName}: missing composition id (add "id:" line)`);
    }
  }

  // Derive display name if not provided
  if (!name) {
    name = id;
  }

  // Validate required fields
  if (flow?.items.some(it => it.type === 'photo')) {
    // The flow photo is the page's image: there is no background photo
    if (imageExplicit) report(`${fileName}: "image:" and a "| photo" flow item can't be combined (the flow photo is the page's image)`);
    if (flow.panel || flow.split) report(`${fileName}: "| photo" is only allowed in a plain "flow:" (not in a panel or split)`);
  }
  if (flow && anchoredFlows.length) report(`${fileName}: a plain "flow:" and anchored flows (flow: top|center|bottom) can't be combined`);
  if (!image) image = 'full'; // default to full-bleed image
  if (!logo && !logoNone && !sticky.length && !failedKey('logo') && !failedKey('sticky')) report(`${fileName}: missing "logo:" line (or use sticky: block)`);
  return { id, name, description, mode, image, imageExplicit, logo, logoNone: logoNone || undefined, icon, slots, sticky, flow, anchoredFlows, illustration };
}
