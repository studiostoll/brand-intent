/**
 * Parser for .composition definition files.
 *
 * Strict, line-based format. Every line must match a known pattern or be blank.
 * Throws on parse errors with file name and line number.
 *
 * Row names: row 1 = index 0, row 2 = index 1, ..., row 6 = index 5 (1-based in files, 0-based in output)
 * Column names: 1=0, 2=1, 3=2, 4=3, 5=4, 6=5 (1-based in files, 0-based in output)
 */

import { isSlotIdShape, isReservedSlotName, type SlotId } from './types';
import { TEXT_PARTS, type TextPart } from './textMark';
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

/** One `place:` line of a region: a slot on the region's top or bottom edge, across columns `cols` (1-based). */
export interface ParsedRegionPlace { slot: SlotId; edge: 'top' | 'bottom'; side: 'left' | 'right'; cols: [number, number] }

/** An element of a printed piece on a rectangle of cells (`on 1-8 / 3-4: ...`, `mode: regions`): columns by fields,
 *  both 1-based and inclusive. Elements lie over the regions, in the order written, and may overlap. */
/** A write-in field: a box, in a brand colour where it names one, that holds a slot's text, or nothing to write in by hand. */
export interface ElementField { color?: string; /** The brand colour the text in the field is written in. */ ink?: string; radiusMm?: number }
/** A write-in field inside a sentence, of its own slot and size. */
export interface InlineField extends ElementField { slot: SlotId; widthMm: number; heightMm: number }

export type ParsedElement = {
  /** What the element is known by: `as NAME`, else its photo key, colour, first slot, or `logo`. */
  name: string;
  cols: [number, number];
  fields: [number, number];
  /** `on mirror NAME:`: the cells of the element `NAME`, reflected at the sheet's middle. `cols` and `fields` are 0
   *  until the sheet's columns are known (`placedElements`). */
  mirror?: string;
  /** `on turn NAME:`: the element `NAME`'s cells turned half round about the sheet's middle (columns and fields
   *  reflected). `cols` and `fields` are 0 until the sheet is known. */
  turn?: string;
  /** `on mirror facing NAME:`, `on turn facing NAME:`: `NAME` is an element of the page facing this one, written on the
   *  page before; its cells are reflected about the fold's middle. */
  facing?: true;
  /** Of a facing relation: the sides (`h` left/right, `v` top/bottom) the line names itself; the others are the named
   *  element's, reflected. */
  sided?: ('h' | 'v')[];
  /** `rows facing NAME` (items that set rows): each row starts where the same row of the facing page's items NAME does. */
  rows?: string;
  /** `baseline facing NAME`: `baseline` names an element of the page facing this one. */
  baselineFacing?: true;
  /** `center-x LINE`, `center-y LINE`: the element is moved off its cells until its middle lies on the line. */
  center?: { x?: ElementLine; y?: ElementLine };
  /** `focus-x LINE`, `focus-y LINE` (a photo): its picture is placed in its cells so that its focus lies on the line,
   *  drawn larger than filling and the story's `zoom` need where it must be; the cells stay. */
  focusOn?: { x?: ElementLine; y?: ElementLine };
  /** `baseline NAME` (a text): its first baseline on the first baseline of the text element `NAME`. */
  baseline?: string;
  /** `breaks RULE ...`: the grid rules this element breaks on purpose. */
  breaks?: GridRule[];
  /** `borderless` (a photo, color or mark): each side on the sheet's outermost column or field runs on to the trim
   *  (`borderlessBox`). */
  borderless?: true;
} & (
  /** A photo of the story (`photo KEY:` there), cropped to fill the cells. */
  | { kind: 'photo'; photo: string }
  /** A photo of the story with a transparent ground, placed by what is drawn on it, not by its file's edges: as large
   *  as fits the cells, its lowest ink on their foot, aligned `h`. */
  | { kind: 'cutout'; photo: string; h: 'left' | 'center' | 'right' }
  /** A block of a brand colour that fills the cells. */
  | { kind: 'color'; color: string }
  /** Slots of the page's purpose, one below the other on the cells' top or foot (`v`), `gaps` lines between two where
   *  named; `inset`: that many lines in from the cells' top and foot. */
  | { kind: 'text'; slots: SlotId[]; gaps: (number | null)[]; v: 'top' | 'middle' | 'bottom'; h: 'left' | 'center' | 'right'; inset?: number;
      /** What the line says of a slot beyond its name, by its place in `slots` (`null`: nothing); absent where it
       *  says so of none. */
      set?: (ElementSlot | null)[];
      /** `field [color NAME] [radius Nmm]`: the element's cells are a write-in field of its one slot. */
      field?: ElementField;
      /** `field SLOT WIDTHmm HEIGHTmm [color NAME] [radius Nmm]`: where the element's text says `{field SLOT}`, a
       *  write-in field of that slot stands in the line. */
      inline?: InlineField[] }
  /** The brand's print logo, as large as fits the cells, in their corner `v h`. */
  | { kind: 'logo'; v: 'top' | 'bottom'; h: 'left' | 'center' | 'right'; color?: string;
      /** `size 4x`: that height in x; `size logo`: the brand's logo height for the piece's kind of use. Drawn at it
       *  in the cells' corner `v h`, which it has to fit. Without: as large as fits the cells. */
      size?: number | 'logo' }
  /** A drawing of the brand (an SVG: a frame, a stamp, an ornament), as large as fits the cells, centred in them
   *  unless a side (`h`) or an end (`v`) is named; in the page's text colour unless `color` names a brand colour. */
  /** `size 4x`: that height in x, drawn at it in the cells, which it has to fit. */
  | { kind: 'mark'; mark: string; h: 'left' | 'center' | 'right'; v?: 'top' | 'bottom'; color?: string; size?: number }
  /** The page's items of these kinds, flowing in the cells (`items NAME ...`). */
  | ({ kind: 'items' } & ElementItems)
);

/** What an element of items says of its flow, as a region that repeats with columns does. */
export interface ElementItems {
  /** The kinds of item, one or several: the page's items of these kinds, in the order it writes them. */
  items: string[];
  /** `down` (default): a column is filled before the next. `across`: the items run along a row, then the next row;
   *  the items of a row start on shared lines. */
  order: 'down' | 'across';
  /** The columns the items stand in, side by side, in the sheet's columns, within the cells. Without: one column, the
   *  cells' width. */
  columns?: [number, number][];
  /** The distance in lines inside an item between its slots, and between two items. */
  gap?: { within: number; between: number };
  /** `balance rows` (items down the columns, on shared lines) or `balance columns` (columns about level). */
  balance?: 'rows' | 'columns';
  /** A line above each item: its thickness and the space below it, in x or in lines (`spaceL`). */
  rule?: { mm: number; spaceX: number; spaceL?: number };
  break?: 'entries' | 'lines';
  /** The item's own photo at its head: `photo item`, uncropped, as wide as its column; `cutout item N fields`, one
   *  with a transparent ground, standing by its ink on N fields of its own, aligned `h`. */
  picture?: { kind: 'photo' } | { kind: 'cutout'; fields: number; h: 'left' | 'center' | 'right' };
}

const ITEMS_WORDS = new Set(['across', 'down', 'columns', 'gap', 'balance', 'rule', 'break', 'photo', 'cutout']);

/** The words of an `items` element after its kind (relations, `breaks` and `as` already taken). */
function readItems(words: string[], at: string): ElementItems {
  const items: string[] = [];
  while (words.length && !ITEMS_WORDS.has(words[0])) {
    const w = words.shift()!;
    if (!/^[a-z][a-z0-9-]*$/.test(w)) throw new Error(`${at}: items needs the names of items of the purpose, got "${w}"`);
    if (items.includes(w)) throw new Error(`${at}: items names "${w}" twice`);
    items.push(w);
  }
  if (!items.length) throw new Error(`${at}: items needs the names of items of the purpose ("items step across columns 1-4 5-8")`);
  const out: ElementItems = { items, order: 'down' };
  const said = new Set<string>();
  const lines = (w: string | undefined, what: string): number => {
    const m = w?.match(/^(\d+)l$/);
    if (!m) throw new Error(`${at}: invalid ${what} "${w ?? ''}" (expected a count of lines, e.g. "1l")`);
    return Number(m[1]);
  };
  while (words.length) {
    const w = words.shift()!;
    const key = w === 'down' || w === 'across' ? 'order' : w === 'cutout' || w === 'photo' ? 'picture' : w;
    if (said.has(key)) throw new Error(`${at}: items: "${w}" says the ${key} a second time`);
    said.add(key);
    switch (w) {
      case 'down': case 'across': out.order = w; break;
      case 'columns': {
        const cols: [number, number][] = [];
        while (/^\d+(-\d+)?$/.test(words[0] ?? '')) {
          const [a, b = a] = words.shift()!.split('-').map(Number);
          if (a < 1 || b < a || (cols.length && a <= cols[cols.length - 1][1])) throw new Error(`${at}: columns overlap or run backwards (counted from 1, each starts after the one before ends)`);
          cols.push([a, b]);
        }
        if (cols.length < 2) throw new Error(`${at}: columns needs two or more, side by side, e.g. "columns 1-4 5-8" (one column is the cells)`);
        out.columns = cols;
        break;
      }
      case 'gap': out.gap = { within: lines(words.shift(), 'gap'), between: lines(words.shift(), 'gap') }; break;
      case 'balance': {
        const v = words.shift();
        if (v !== 'rows' && v !== 'columns') throw new Error(`${at}: invalid balance "${v ?? ''}" (expected "rows" or "columns")`);
        out.balance = v;
        break;
      }
      case 'rule': {
        const mm = words.shift()?.match(/^(\d+(?:\.\d+)?)mm$/), space = words.shift();
        const l = space?.match(/^(\d+)l$/), x = space?.match(/^(\d+(?:\.\d+)?)x$/);
        if (!mm || !(Number(mm[1]) > 0) || !(l || x && Number(x[1]) > 0)) throw new Error(`${at}: invalid rule (expected its thickness and the space below it, e.g. "rule 0.8mm 0.5x" or "rule 0.5mm 1l")`);
        out.rule = l ? { mm: Number(mm[1]), spaceX: 0, spaceL: Number(l[1]) } : { mm: Number(mm[1]), spaceX: Number(x![1]) };
        break;
      }
      case 'break': {
        const v = words.shift();
        if (v !== 'entries' && v !== 'lines') throw new Error(`${at}: invalid break "${v ?? ''}" (expected "entries" or "lines")`);
        out.break = v;
        break;
      }
      case 'photo': {
        if (words.shift() !== 'item') throw new Error(`${at}: in an items element "photo item" shows each item's own photo`);
        out.picture = { kind: 'photo' };
        break;
      }
      case 'cutout': {
        const item = words.shift(), n = words.shift(), unit = words.shift();
        if (item !== 'item' || !/^\d+$/.test(n ?? '') || !(Number(n) >= 1) || !/^fields?$/.test(unit ?? '')) throw new Error(`${at}: invalid cut-out (expected "cutout item N fields [left|center|right]": each item's own photo, standing on N fields at its head)`);
        const h = ['left', 'center', 'right'].includes(words[0]) ? words.shift() as 'left' : 'left';
        out.picture = { kind: 'cutout', fields: Number(n), h };
        break;
      }
      default: throw new Error(`${at}: items: unexpected "${w}"`);
    }
  }
  if (out.order === 'across' && out.balance) throw new Error(`${at}: "across" sets the items in rows already, it takes no "balance"`);
  if ((out.order === 'across' || out.balance === 'rows') && out.break) throw new Error(`${at}: no item breaks in rows, drop "break ${out.break}"`);
  return out;
}

/** The columns of an items element lie within its cells (known for a mirrored one once the sheet's are). */
function itemsWithin(e: ParsedElement, at: string): void {
  if (e.kind !== 'items' || !e.cols[0]) return;
  const out = e.columns?.find(([a, b]) => a < e.cols[0] || b > e.cols[1]);
  if (out) throw new Error(`${at}: items "${e.name}": column ${out.join('-')} lies outside its cells (columns ${e.cols.join('-')})`);
  if (e.picture?.kind === 'cutout' && e.picture.fields >= e.fields[1] - e.fields[0] + 1) throw new Error(`${at}: items "${e.name}": a cut-out of ${e.picture.fields} fields leaves its text none of the ${e.fields[1] - e.fields[0] + 1}`);
}

/** A line an element's middle, or a photo's focus, can lie on: the fold, the sheet's middle (`page`), or an edge, the
 *  middle or the focus of an element written before it (`left`, `right` across; `top`, `foot` down; `focus` of a photo
 *  or a cut-out: the point of its picture the story names). */
export type ElementLine = 'fold' | 'page' | { element: string; at: 'left' | 'right' | 'top' | 'foot' | 'center' | 'focus' }
  /** `center-y between A B`: halfway between the foot of A and the top of B, each an element written before or a slot a
   *  region places (there: its capitals and last baseline, as laid out). */
  | { between: [string, string] };

/** The rules of a grid a composition can declare broken. Ink outside the print area is none of them: the printer's
 *  limit can't be declared away. */
export const GRID_RULES = ['columns', 'lines', 'cells', 'overlap', 'fold'] as const;
export type GridRule = typeof GRID_RULES[number];

/** A size taken from the grid (`size fit`, `size caps 1 field`, `size caps 6l`). `fit`: as large as the text's ink spans
 *  its columns exactly; `foldGap` (`size fit fold gap`): on a spread the fold falls between two letters. `caps`: the
 *  capitals as high as that many fields, or lines, of the grid. */
export type GridSize = { kind: 'fit'; foldGap?: true } | { kind: 'caps'; n: number; unit: 'fields' | 'lines' };

/** What an element's text line says of one slot (`lead.mark role statement size fit`). */
export interface ElementSlot {
  /** The part of the slot's text this element shows, by the mark the story writes in it (`markedText`). */
  part?: TextPart;
  /** A role of the purpose's kind of use that the slot is set in here, instead of the one its `typography:` names. */
  role?: string;
  size?: GridSize;
}

/** `fit [fold gap]` or `caps N field|fields` / `caps Nl`, from the words after `size`; takes the words it reads. */
function readGridSize(words: string[], at: string): GridSize {
  const bad = (): never => { throw new Error(`${at}: invalid size "${words.join(' ')}" (expected "fit", "fit fold gap", "caps N field(s)" or "caps Nl")`); };
  const first = words.shift();
  if (first === 'fit') {
    if (words[0] !== 'fold') return { kind: 'fit' };
    if (words[1] !== 'gap') { words.unshift('fit'); bad(); }
    words.splice(0, 2);
    return { kind: 'fit', foldGap: true };
  }
  if (first !== 'caps') { words.unshift(first ?? ''); bad(); }
  const lines = words[0]?.match(/^(\d+)l$/);
  if (lines && Number(lines[1]) >= 1) { words.shift(); return { kind: 'caps', n: Number(lines[1]), unit: 'lines' }; }
  if (/^\d+$/.test(words[0] ?? '') && Number(words[0]) >= 1 && /^fields?$/.test(words[1] ?? '')) { const n = Number(words[0]); words.splice(0, 2); return { kind: 'caps', n, unit: 'fields' }; }
  words.unshift('caps');
  return bad();
}

/** What a composition's relations to the page facing it need: that page's elements, placed on its own columns, and the
 *  grid's fields (a turn counts from the foot). */
export interface PlacedOn { fields?: number; facing?: ParsedElement[] }

const flipped = <T extends string>(side: T): T => (side === 'left' ? 'right' : side === 'right' ? 'left' : side === 'top' ? 'bottom' : side === 'bottom' ? 'top' : side) as T;

/** A composition's elements on a sheet of `columns` columns (both pages' on a spread): a reflected element
 *  (`on mirror NAME:`, `on turn NAME:`) with the cells it takes, the named element's columns counted from the other side,
 *  a turned one's fields from the other end too. With `facing`, `NAME` is the facing page's, whose columns are as many:
 *  about the fold's middle the same count. */
export function placedElements(composition: Pick<ParsedComposition, 'id' | 'elements'>, columns: number, on: PlacedOn = {}): ParsedElement[] {
  const out: ParsedElement[] = [], file = `${composition.id}.composition`;
  for (const e of composition.elements ?? []) {
    const name = e.mirror ?? e.turn;
    if (!name) { out.push(e); continue; }
    const what = `"on ${e.mirror ? 'mirror' : 'turn'}${e.facing ? ' facing' : ''} ${name}"`;
    if (e.facing && !on.facing) throw new Error(`${file}: ${what} needs the page facing this one`);
    const of = (e.facing ? on.facing! : out).find(o => o.name === name);
    if (!of) throw new Error(`${file}: ${what}: the facing page has no element "${name}"`);
    if (of.cols[1] > columns) throw new Error(`${file}: element "${of.name}" on columns ${of.cols.join('-')} lies outside the ${columns} columns`);
    if (e.turn && on.fields === undefined) throw new Error(`${file}: ${what} needs the grid's fields`);
    const fields: [number, number] = e.turn ? [on.fields! + 1 - of.fields[1], on.fields! + 1 - of.fields[0]] : [...of.fields];
    let placed: ParsedElement = { ...e, cols: [columns + 1 - of.cols[1], columns + 1 - of.cols[0]], fields };
    // A facing element's sides where its line names none: the named one's, reflected (on one sheet the parser did this)
    if (e.facing) {
      const sides = of as { h?: string; v?: string }, keep = placed as { h?: string; v?: string };
      for (const side of ['h', 'v'] as const) {
        if (keep[side] === undefined || sides[side] === undefined || e.sided?.includes(side)) continue;
        // A text on a baseline hangs where that says; a size that fits the columns has no side
        if (side === 'v' && placed.baseline || side === 'h' && placed.kind === 'text' && placed.set?.some(x => x?.size?.kind === 'fit')) continue;
        placed = { ...placed, [side]: side === 'h' || e.turn ? flipped(sides[side]!) : sides[side] } as ParsedElement;
      }
    }
    itemsWithin(placed, file);
    out.push(placed);
  }
  return out;
}

/** A rectangle by its edges, in mm. `focus`: of a photo or cut-out as laid out, where its focus lies. */
export interface ElementBox { left: number; right: number; top: number; foot: number; focus?: { x: number; y: number } }

/** Where a line of `center-x` (`axis` x) or `center-y` lies on a sheet, `boxes` the elements placed before. */
export function elementLine(line: ElementLine, axis: 'x' | 'y', sheet: { widthMm: number; heightMm: number; fold?: number }, boxes: Record<string, ElementBox>): number {
  if (line === 'page') return (axis === 'x' ? sheet.widthMm : sheet.heightMm) / 2;
  if (line === 'fold') {
    if (sheet.fold === undefined) throw new Error('"center-x fold": the sheet has no fold (a spread, or a page of a format with "fold: inside" and its place in the document)');
    return sheet.fold;
  }
  if ('between' in line) {
    const [a, b] = line.between.map(name => {
      if (!boxes[name]) throw new Error(`"between ${line.between.join(' ')}": where "${name}" stands only a layout knows`);
      return boxes[name];
    });
    return (a.foot + b.top) / 2;
  }
  const b = boxes[line.element];
  if (line.at === 'focus') {
    if (!b.focus) throw new Error(`"${line.element} focus": where a picture's focus lies only a layout with the photo knows`);
    return b.focus[axis];
  }
  if (line.at === 'center') return axis === 'x' ? (b.left + b.right) / 2 : (b.top + b.foot) / 2;
  return b[line.at];
}

/** Where each element of a composition stands on a sheet, by name, in mm: `left` and `right` on column edges, `top` and
 *  `foot` on field edges (a text's `inset:` lines in from them), a mirrored element on the cells it takes, a centred one
 *  moved onto its line. `edges`: the sheet's (`formatEdges`). A cut-out or a logo is drawn inside this rectangle; where
 *  an implementation knows what a cut-out draws, `drawn` gives it, and the lines of the cut-out are those of its ink.
 *  A text's `baseline` moves it by its font, which only a layout knows: its rectangle here is its cells'. */
export function elementEdges(composition: Pick<ParsedComposition, 'id' | 'elements'>, edges: { widthMm: number; heightMm: number; fold?: number; printArea?: object; columns: { left: number; right: number }[]; fields: { top: number; foot: number }[]; lines: number[] }, drawn: Record<string, ElementBox> = {}, facing?: ParsedElement[]): Record<string, ElementBox> {
  const lineMm = edges.lines.length > 1 ? edges.lines[1] - edges.lines[0] : 0;
  const out: Record<string, ElementBox> = {}, seen: Record<string, ElementBox> = {};
  for (const e of placedElements(composition, edges.columns.length, { fields: edges.fields.length, facing })) {
    const l = edges.columns[e.cols[0] - 1], r = edges.columns[e.cols[1] - 1], t = edges.fields[e.fields[0] - 1], f = edges.fields[e.fields[1] - 1];
    if (!l || !r || !t || !f) throw new Error(`${composition.id}.composition: element "${e.name}" on ${e.cols.join('-')} / ${e.fields.join('-')} lies outside the sheet`);
    const inset = e.kind === 'text' ? (e.inset ?? 0) * lineMm : 0;
    let box = { left: l.left, right: r.right, top: t.top + inset, foot: f.foot - inset };
    if (e.borderless) box = borderlessBox(e, box, { widthMm: edges.widthMm, heightMm: edges.heightMm, columns: edges.columns.length, fields: edges.fields.length, printArea: !!edges.printArea }, `${composition.id}.composition`);
    const ink = drawn[e.name];
    // What is centred is what the element shows: a cut-out's ink where it is known, else its cells
    const shows = ink ?? box;
    const dx = e.center?.x ? elementLine(e.center.x, 'x', edges, seen) - (shows.left + shows.right) / 2 : 0;
    const dy = e.center?.y ? elementLine(e.center.y, 'y', edges, seen) - (shows.top + shows.foot) / 2 : 0;
    const move = (b: ElementBox): ElementBox => ({ left: b.left + dx, right: b.right + dx, top: b.top + dy, foot: b.foot + dy, ...(b.focus ? { focus: { x: b.focus.x + dx, y: b.focus.y + dy } } : {}) });
    out[e.name] = move(box);
    seen[e.name] = move(shows);
  }
  return out;
}

/** The box of a `borderless` element: each side whose cells lie on the sheet's outermost column or field runs on to
 *  the trim, the others stay on its cells (`box`). Refused where none lies on the edge, and on a format with a print
 *  area, where no ink comes near the trim. An implementation that places elements itself takes the box from here. */
export function borderlessBox(e: Pick<ParsedElement, 'name' | 'cols' | 'fields'>, box: ElementBox, sheet: { widthMm: number; heightMm: number; columns: number; fields: number; printArea?: boolean }, file: string): ElementBox {
  if (sheet.printArea) throw new Error(`${file}: element "${e.name}" is borderless, but the format has a print area: no ink comes near its trim`);
  const left = e.cols[0] === 1, right = e.cols[1] === sheet.columns, top = e.fields[0] === 1, foot = e.fields[1] === sheet.fields;
  if (!left && !right && !top && !foot) throw new Error(`${file}: element "${e.name}" is borderless, but none of its cells lies on the sheet's edge`);
  return { left: left ? 0 : box.left, right: right ? sheet.widthMm : box.right, top: top ? 0 : box.top, foot: foot ? sheet.heightMm : box.foot };
}

/** `on COLS / FIELDS: KIND ...`, the line's part after `on`. */
function readElement(rest: string, at: string, before: ParsedElement[]): ParsedElement {
  const form = 'expected "on A-B / C-D: photo KEY | cutout KEY | color NAME | mark NAME | text SLOT ... | items NAME ... | logo" or "on mirror|turn [facing] NAME: ..."';
  const mirrored = rest.match(/^(mirror|turn)\s+(facing\s+)?([^\s:]+)\s*:\s*(.+)$/);
  const m = mirrored ? undefined : rest.match(/^(\d+(?:-\d+)?)\s*\/\s*(\d+(?:-\d+)?)\s*:\s*(.+)$/);
  if (!mirrored && !m) throw new Error(`${at}: invalid element "on ${rest}" (${form})`);
  const earlier = (name: string | undefined, what: string): ParsedElement => {
    const found = before.find(e => e.name === name);
    if (!found) throw new Error(`${at}: ${what} names an element written before it, got "${name ?? ''}"`);
    return found;
  };
  const range = (v: string, what: string): [number, number] => {
    const [a, b = a] = v.split('-').map(Number);
    if (a < 1 || b < a) throw new Error(`${at}: invalid ${what} "${v}" (counted from 1, ascending)`);
    return [a, b];
  };
  const how = mirrored?.[1] as 'mirror' | 'turn' | undefined, isFacing = !!mirrored?.[2];
  // A facing element is another file's: its name is checked with the story (`checkFiles`)
  const of = mirrored && !isFacing ? earlier(mirrored[3], `"on ${how}"`) : undefined;
  if (of?.center?.x || of?.center?.y && how === 'turn') throw new Error(`${at}: "on ${how} ${of!.name}": it is centred on a line, it has no cells to ${how}`);
  const cells: { cols: [number, number]; fields: [number, number]; mirror?: string; turn?: string; facing?: true } = mirrored ? { cols: [0, 0], fields: [0, 0], [how!]: mirrored[3], ...(isFacing ? { facing: true as const } : {}) } : { cols: range(m![1], 'columns'), fields: range(m![2], 'fields') };
  const words = (mirrored ? mirrored[4] : m![3]).trim().split(/\s+/);
  const kind = words.shift()!;
  let as: string | undefined;
  const asAt = words.indexOf('as');
  if (asAt !== -1) {
    if (asAt !== words.length - 2) throw new Error(`${at}: "as NAME" stands last in an element's line`);
    as = words[asAt + 1];
    words.splice(asAt);
  }
  let breaks: GridRule[] | undefined;
  const breaksAt = words.indexOf('breaks');
  if (breaksAt !== -1) {
    const named = words.splice(breaksAt).slice(1);
    const unknown = named.find(w => !(GRID_RULES as readonly string[]).includes(w));
    if (!named.length || unknown !== undefined) throw new Error(`${at}: "breaks" names the rules an element breaks on purpose (${GRID_RULES.join(', ')}), got "${unknown ?? ''}"${unknown === 'print-area' ? ': what the printer takes no ink on can\'t be declared away' : ''}`);
    if (new Set(named).size !== named.length) throw new Error(`${at}: "breaks" names a rule twice`);
    breaks = named as GridRule[];
  }
  const center: { x?: ElementLine; y?: ElementLine } = {}, focusOn: { x?: ElementLine; y?: ElementLine } = {};
  for (const [word, into] of [['center', center], ['focus', focusOn]] as const) for (const axis of ['x', 'y'] as const) {
    const key = `${word}-${axis}`, i = words.indexOf(key);
    if (i === -1) continue;
    const first = words[i + 1];
    if (first === 'between' && key === 'center-y') {
      const names = words.slice(i + 2, i + 4);
      if (names.length < 2 || !names.every(n => /^[a-z][a-z0-9-]*$/.test(n))) throw new Error(`${at}: "center-y between A B" names two slots or elements`);
      center.y = { between: names as [string, string] };
      words.splice(i, 4);
      continue;
    }
    if (first === 'page' || (first === 'fold' && axis === 'x')) { into[axis] = first; words.splice(i, 2); continue; }
    const sides = axis === 'x' ? ['left', 'right', 'center', 'focus'] : ['top', 'foot', 'center', 'focus'], side = words[i + 2];
    const target = earlier(first, `"${key}"`);
    if (!sides.includes(side)) throw new Error(`${at}: "${key} ${first}" needs the line of it (${sides.join(', ')}), got "${side ?? ''}"`);
    if (side === 'focus' && target.kind !== 'photo' && target.kind !== 'cutout') throw new Error(`${at}: "${key} ${first} focus": a ${target.kind} has no focus, a photo or a cutout has`);
    into[axis] = { element: target.name, at: side as 'left' };
    words.splice(i, 3);
  }
  if ((focusOn.x || focusOn.y) && kind !== 'photo') throw new Error(`${at}: "focus-x" and "focus-y" place a photo's picture in its cells, a ${kind} has none to place${kind === 'cutout' ? ' ("center-x", "center-y" move it)' : ''}`);
  for (const axis of ['x', 'y'] as const) if (center[axis] && focusOn[axis]) throw new Error(`${at}: "center-${axis}" moves the element, "focus-${axis}" its picture: say one of them`);
  const written = (k: string) => k === 'text' || k === 'items';
  let baseline: string | undefined, baselineFacing = false;
  const baselineAt = words.indexOf('baseline');
  if (baselineAt !== -1) {
    baselineFacing = words[baselineAt + 1] === 'facing';
    const name = words[baselineAt + (baselineFacing ? 2 : 1)];
    const target = baselineFacing ? undefined : earlier(name, '"baseline"');
    if (baselineFacing && !name) throw new Error(`${at}: "baseline facing" names an element of the facing page`);
    if (!written(kind) || target && !written(target.kind)) throw new Error(`${at}: "baseline" sets a text's first baseline, or items', on that of a text or items`);
    baseline = name;
    words.splice(baselineAt, baselineFacing ? 3 : 2);
  }
  let rows: string | undefined;
  const rowsAt = words.findIndex((w, i) => w === 'rows' && words[i - 1] !== 'balance');
  if (rowsAt !== -1) {
    if (words[rowsAt + 1] !== 'facing' || !words[rowsAt + 2]) throw new Error(`${at}: expected "rows facing NAME": items whose rows start where those of the facing page's items NAME do`);
    if (kind !== 'items') throw new Error(`${at}: "rows facing" sets the rows of items, a ${kind} has none`);
    rows = words[rowsAt + 2];
    words.splice(rowsAt, 3);
  }
  if ((center.x || center.y && kind !== 'mark') && kind !== 'photo' && kind !== 'cutout' && kind !== 'color') throw new Error(`${at}: "center-x" and "center-y" move a photo, a cutout or a color; a ${kind} stands on its cells`);
  const relations = { ...(center.x || center.y ? { center } : {}), ...(focusOn.x || focusOn.y ? { focusOn } : {}), ...(baseline ? { baseline } : {}), ...(baselineFacing ? { baselineFacing: true as const } : {}), ...(rows ? { rows } : {}), ...(breaks ? { breaks } : {}) };
  // A reflected element hangs from the other side where its line names none, a turned one from the other end too
  const mirroredSide = <T extends string>(): T | undefined => {
    const h = of && 'h' in of ? of.h : undefined;
    return h === undefined ? undefined : flipped(h) as T;
  };
  // A mirrored one keeps the named element's end, a turned one takes the other
  const reflectedEnd = (): 'top' | 'bottom' | undefined => of && 'v' in of && of.v && of.v !== 'middle' ? (how === 'turn' ? flipped(of.v) : of.v) : undefined;
  const sided: ('h' | 'v')[] = [];
  const said = (side: 'h' | 'v') => { sided.push(side); };
  const id = (w: string | undefined, what: string): string => {
    if (!w || !/^[a-z][a-z0-9-]*$/.test(w)) throw new Error(`${at}: ${kind} needs ${what} (lowercase letters, digits and hyphens), got "${w ?? ''}"`);
    return w;
  };
  const named = (name: string) => ({ name: as === undefined ? name : id(as, 'a name after "as"'), ...cells, ...relations, ...(isFacing && sided.length ? { sided: [...sided] } : {}) });
  const done = () => { if (words.length) throw new Error(`${at}: ${kind}: unexpected "${words.join(' ')}"`); };
  const take = <T extends string>(...allowed: T[]): T | undefined => {
    const i = words.findIndex(w => (allowed as string[]).includes(w));
    return i === -1 ? undefined : words.splice(i, 1)[0] as T;
  };
  // `borderless`: a photo, a block of colour or a mark runs on from the cells on the sheet's edge to the trim
  if (words.includes('borderless') && kind !== 'photo' && kind !== 'color' && kind !== 'mark') throw new Error(`${at}: "borderless" runs a photo, a color or a mark to the trim, a ${kind} stands on its cells`);
  const edgeless = (): { borderless?: true } => {
    if (!take('borderless')) return {};
    if (center.x || center.y) throw new Error(`${at}: "borderless" runs the element's cells on the sheet's edge to the trim; "center-x" and "center-y" move it off them`);
    return { borderless: true };
  };
  /** `color NAME`: the brand colour a logo or mark is drawn in. */
  const ownColor = (): string | undefined => {
    const i = words.indexOf('color');
    if (i === -1) return undefined;
    const color = id(words[i + 1], 'a brand colour after "color"');
    words.splice(i, 2);
    return color;
  };
  /** `size Nx` of a logo or a mark, and `size logo` of a logo: its height. */
  const ownSize = (): { size?: number | 'logo' } => {
    const i = words.indexOf('size');
    if (i === -1) return {};
    const word = words[i + 1], n = word?.match(/^(\d+(?:\.\d+)?)x$/);
    if (!(n && Number(n[1]) > 0) && !(kind === 'logo' && word === 'logo')) throw new Error(`${at}: invalid size "${word ?? ''}" (expected a height in x, "size 4x"${kind === 'logo' ? ', or "size logo"' : ''})`);
    words.splice(i, 2);
    return { size: n ? Number(n[1]) : 'logo' };
  };
  switch (kind) {
    case 'photo': { const photo = id(words.shift(), 'a photo key'); const borderless = edgeless(); done(); return { ...named(photo), kind, photo, ...borderless }; }
    case 'cutout': { const photo = id(words.shift(), 'a photo key'); const own = take('left', 'center', 'right'); if (own) said('h'); const h = own ?? mirroredSide<'left' | 'center' | 'right'>() ?? 'left'; done(); return { ...named(photo), kind, photo, h }; }
    case 'color': { const color = id(words.shift(), 'a brand colour'); const borderless = edgeless(); done(); return { ...named(color), kind, color, ...borderless }; }
    case 'logo': { const color = ownColor(), size = ownSize(); const ownV = take('top', 'bottom'), ownH = take('left', 'center', 'right'); if (ownV) said('v'); if (ownH) said('h'); const v = ownV ?? reflectedEnd() ?? 'top', h = ownH ?? mirroredSide<'left' | 'center' | 'right'>() ?? 'left'; done(); return { ...named('logo'), kind, v, h, ...(color ? { color } : {}), ...size }; }
    case 'mark': { const mark = id(words.shift(), 'a drawing of the brand'); const color = ownColor(), size = ownSize() as { size?: number }, borderless = edgeless(); const ownV = take('top', 'bottom'), ownH = take('left', 'center', 'right'); if (ownV) said('v'); if (ownH) said('h'); if (size.size && borderless.borderless) throw new Error(`${at}: a mark is "borderless" or has its size, not both`); if (center.y && ownV) throw new Error(`${at}: "center-y" places the mark's middle, "${ownV}" its end: say one of them`); const v = ownV ?? reflectedEnd(), h = ownH ?? mirroredSide<'left' | 'center' | 'right'>() ?? 'center'; done(); return { ...named(mark), kind, mark, h, ...(v ? { v } : {}), ...(color ? { color } : {}), ...borderless, ...size }; }
    case 'text': {
      let inset: number | undefined;
      const i = words.indexOf('inset');
      if (i !== -1) {
        const n = words[i + 1]?.match(/^(\d+)l$/);
        if (!n || Number(n[1]) < 1) throw new Error(`${at}: invalid inset "${words[i + 1] ?? ''}" (expected a count of lines, e.g. "1l")`);
        inset = Number(n[1]);
        words.splice(i, 2);
      }
      let field: ElementField | undefined;
      const inline: InlineField[] = [];
      const mm = (w: string | undefined) => w?.match(/^(\d+(?:\.\d+)?)mm$/)?.[1];
      // `size caps 2 field` counts fields of the grid: after a number the word is that unit
      const nextField = () => words.findIndex((w, i) => w === 'field' && !/^\d/.test(words[i - 1] ?? ''));
      for (let f = nextField(); f !== -1; f = nextField()) {
        const own = mm(words[f + 2]) !== undefined, look: ElementField = {};
        let n = 1;
        if (own) {
          if (!mm(words[f + 3])) throw new Error(`${at}: an inline field takes its width and height ("field date 40mm 10mm")`);
          n = 4;
        }
        for (;;) {
          const key = words[f + n], value = words[f + n + 1];
          if (key === 'color' && look.color === undefined) look.color = id(value, 'a brand colour after "color"');
          else if (key === 'ink' && look.ink === undefined) look.ink = id(value, 'a brand colour after "ink"');
          else if (key === 'radius' && look.radiusMm === undefined) {
            if (!mm(value)) throw new Error(`${at}: invalid radius "${value ?? ''}" (expected millimetres, e.g. "1mm")`);
            look.radiusMm = Number(mm(value));
          } else break;
          n += 2;
        }
        if (own) {
          const slot = words[f + 1];
          if (!checkSlotName(slot, at)) throw new Error(`${at}: "${slot}" is no slot name (expected lowercase letters, digits and hyphens)`);
          if (inline.some(x => x.slot === slot)) throw new Error(`${at}: field "${slot}" twice`);
          inline.push({ slot: slot as SlotId, widthMm: Number(mm(words[f + 2])), heightMm: Number(mm(words[f + 3])), ...look });
        } else {
          if (field) throw new Error(`${at}: "field" twice`);
          field = look;
        }
        words.splice(f, n);
      }
      const end = take('top', 'middle', 'bottom');
      if (end) said('v');
      if (field && end === 'middle') throw new Error(`${at}: a field's text stands in its middle already, "field" takes no "middle"`);
      if (baseline && end) throw new Error(`${at}: "baseline" says where the text stands, it takes no "${end}"`);
      const v = end ?? (baseline ? undefined : reflectedEnd()) ?? 'top';
      // A size that fits the columns has no side to mirror
      const ownH = take('left', 'center', 'right');
      if (ownH) said('h');
      const h = ownH ?? (words.includes('fit') ? undefined : mirroredSide<'left' | 'center' | 'right'>()) ?? 'left';
      const slots: SlotId[] = [], gaps: (number | null)[] = [], set: (ElementSlot | null)[] = [];
      let gap: number | null = null;
      while (words.length) {
        const w = words.shift()!;
        if (w === 'role' || w === 'size') {
          if (!slots.length || gap !== null) throw new Error(`${at}: "${w}" follows the slot it speaks of`);
          const of = set[slots.length - 1] ??= {};
          if (of[w] !== undefined) throw new Error(`${at}: "${w}" twice for "${slots[slots.length - 1]}"`);
          if (w === 'role') of.role = id(words.shift(), 'a role after "role"');
          else of.size = readGridSize(words, at);
          continue;
        }
        const n = w.match(/^(\d+)l$/);
        if (n) {
          if (!slots.length || gap !== null) throw new Error(`${at}: a distance stands between two slots, got "${w}"`);
          gap = Number(n[1]);
          continue;
        }
        // `slot.mark`: the part of the slot's text the story marks, or what stands before or after it
        const [slot, part, ...more] = w.split('.');
        if (more.length || (part !== undefined && !(TEXT_PARTS as readonly string[]).includes(part))) throw new Error(`${at}: invalid slot "${w}" (expected "SLOT" or "SLOT.${TEXT_PARTS.join('|')}")`);
        if (!checkSlotName(slot, at)) throw new Error(`${at}: "${w}" is no slot name (expected lowercase letters, digits and hyphens)`);
        if (slots.length) gaps.push(gap);
        if (slots.includes(slot as SlotId)) throw new Error(`${at}: slot "${slot}" twice in one element`);
        slots.push(slot as SlotId);
        set.push(part ? { part: part as TextPart } : null);
        gap = null;
      }
      if (!slots.length || gap !== null) throw new Error(`${at}: text needs its slots, a distance only between two ("text title 2l lead")`);
      set.forEach((of, i) => {
        if (of?.size?.kind !== 'fit') return;
        if (slots.length > 1) throw new Error(`${at}: "size fit" fills the element's columns, "${slots[i]}" stands alone in it`);
        if (h !== 'left') throw new Error(`${at}: "size fit" spans the columns, it takes no side`);
      });
      if (field && (slots.length > 1 || set.some(x => x) || inline.length)) throw new Error(`${at}: "field" makes the cells a field of one slot, written as it is: no second slot, part, size or inline field`);
      for (const x of inline) if (slots.includes(x.slot)) throw new Error(`${at}: slot "${x.slot}" is the element's text and a field in it`);
      const first = set[0]?.part ? `${slots[0]}-${set[0].part}` : slots[0];
      return { ...named(first), kind, slots, gaps, v, h, ...(inset ? { inset } : {}), ...(set.some(x => x) ? { set } : {}), ...(field ? { field } : {}), ...(inline.length ? { inline } : {}) };
    }
    case 'items': {
      const flow = readItems(words, at);
      if (rows && !(flow.order === 'across' || flow.balance === 'rows')) throw new Error(`${at}: "rows facing" sets the rows of items that have rows ("across" or "balance rows")`);
      const element: ParsedElement = { ...named(flow.items[0]), kind, ...flow };
      itemsWithin(element, at);
      return element;
    }
    default: throw new Error(`${at}: unknown element "${kind}" (${form})`);
  }
}

/** A region of a printed piece: a run of the format's fields, top to bottom (`mode: regions`). */
export interface ParsedRegion {
  id: string;
  /** The fields the region spans, 1-based, inclusive; or `content`: as many whole fields as what it holds needs, at
   *  least one, decided when the piece is laid out; or `rest`: the fields the other regions leave. */
  fields: [number, number] | 'content' | 'rest' | 'line';
  /** A line without fields of its own (`line: 2x`, `fields` is then `line`): its height in x. It stands on the edge
   *  of the fields next to it, those of the region above (the first region: below), and takes its height from them. */
  lineX?: number;
  /** `line: 1l`: its height in lines of the format's line grid. It stands on the edge of its neighbour's fields,
   *  without a gap: they end where it starts. */
  lineL?: number;
  /** The region's slots in an outlined box (`box: 7-12 0.5mm 0.75x`): the columns it spans, its line, the space
   *  between line and text. As tall as what it holds, on the region's bottom edge. */
  box?: { cols: [number, number]; lineMm: number; padX: number };
  /** The page's photo across columns A to B and the region's height (`photo: 9-12`), on one side of the region: the
   *  slots stand on the other columns. */
  photo?: [number, number];
  logo?: { v: 'top' | 'bottom'; h: 'left' | 'right' };
  places: ParsedRegionPlace[];
  group?: SlotId[];
  stack?: { field: number } | { neighbour: true; gapX?: number; gapL?: number };
  baseline?: SlotId[];
  fit?: SlotId[];
  /** Slot → the height of its capitals in x, as a role counts. */
  sizes?: Record<string, number>;
  /** Slot → the slot whose size it takes (`size: arrow like place`). */
  sizesLike?: Record<string, SlotId>;
  /** Slot → a size taken from the grid (`size: statement caps 1 field`, `size: title fit`: the columns it is placed on). */
  sizesGrid?: Record<string, GridSize>;
  /** The region stands once per item of the page's list (`repeat: way`), each time with that item's texts. With
   *  `columns:` it may name several kinds (`repeat: text checklist facts`): the page's items of those kinds flow down
   *  the columns in the order the page writes them, each with its own slots. */
  repeat?: string[];
  /** The region's columns, side by side (`columns: 1-4 5-8 9-12`): its items flow down them in order, a column filled
   *  before the next. Only in a region that repeats. A slot it places stands at the foot of the columns it covers
   *  (`place: qr bottom right 11-12`), inside one or across whole ones; those columns' items end above it. */
  columns?: [number, number][];
  /** A line above the region's content (`rule: 0.8mm 0.5x`): its thickness and the space between it and the text,
   *  in x or in lines (`1l`, `spaceL`). In a repeated region a line above each item. */
  rule?: { mm: number; spaceX: number; spaceL?: number };
  /** The distances between the group's lines where the composition names them (`group: title 2l lead`): one per pair
   *  of neighbours, `null` where the spacers rule decides. In lines. */
  groupGaps?: (number | null)[];
  /** `gap: 1x` on a region that groups: the distance between every two neighbours of the group, one of the print
   *  spacers, in place of the spacers' rule. In x. */
  groupGapX?: number;
  /** With `columns:` (`gap: 1l 4l`): the distance inside an item between its slots, and between two items, in lines. */
  gap?: { within: number; between: number };
  /** With `columns:` (`balance: rows`): items stand in rows across the columns, each row's items starting, slot by
   *  slot, on shared lines. */
  balanceRows?: true;
  /** A region's logo at a height of its own (`logo: top left 5l`): in lines. */
  logoLines?: number;
  /** `photo: item`, with `columns:`: each item's own photo (`photo:` in its example block) stands above its slots, as
   *  wide as its column, in the photo's ratio. */
  photoItem?: true;
  /** With `columns:`: an item breaks between the entries of its list where a column is full (`break: entries`), two
   *  at least on either side, instead of moving on whole. */
  breakEntries?: true;
  /** `break: lines`: as `entries`, and an item's running text, its last slot, breaks between its lines. */
  breakLines?: true;
  /** With `columns:`: the items are shared out so the columns end about level (`balance: columns`), instead of each
   *  column filled before the next starts. */
  balanceColumns?: true;
}

export interface ParsedComposition {
  /** Programmatic ID (from `id:` line, or fallback from first `#` line). */
  id: string;
  /** Human-readable display name (from `name:` line, or falls back to id). */
  name: string;
  description: string;
  /** Explicit layout mode. 'flow' | 'grid' | null (inferred from structure). */
  mode: 'flow' | 'grid' | 'regions' | null;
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
  /** The regions of a printed piece (`mode: regions` only), top to bottom. */
  regions?: ParsedRegion[];
  /** The elements on cells (`on ...` lines, `mode: regions` only), in the order written: a later one lies on top. */
  elements?: ParsedElement[];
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

/** Throws when `id` can't name a slot in a composition; returns whether it is a slot id at all. */
function checkSlotName(id: string, where: string): boolean {
  if (!isSlotIdShape(id)) return false;
  if (isReservedSlotName(id)) {
    throw new Error(`${where}: "${id}" can't name a slot, the composition language reads it as a keyword`);
  }
  return true;
}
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
  let mode: 'flow' | 'grid' | 'regions' | null = null;
  const regions: ParsedRegion[] = [];
  const elements: ParsedElement[] = [];
  const elementLines = new Map<ParsedElement, number>();
  let region: ParsedRegion | null = null;
  const regionLines = new Map<ParsedRegion, number>();
  /** Regions whose "fields:" line was read. */
  const fieldsSet = new Set<ParsedRegion>();
  const stackLines = new Map<ParsedRegion, number>();
  const groupLines = new Map<ParsedRegion, number>();
  const placed = new Set<string>();
  let logoRegionLine = 0;
  let foreign: { line: number; what: string } | null = null;
  const noteForeign = (lineNum: number, what: string) => { if (!foreign) foreign = { line: lineNum, what }; };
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
      if (value !== 'flow' && value !== 'grid' && value !== 'regions') {
        throw new Error(`${fileName}:${lineNum}: invalid mode "${value}" (expected "flow", "grid" or "regions")`);
      }
      mode = value;
      continue;
    }


    // Regions mode: an element on cells, a line of its own; it ends the region block above it
    const elementHead = line.match(/^on\s+(.*)$/);
    if (elementHead) {
      const at = `${fileName}:${lineNum}`;
      if (mode !== null && mode !== 'regions') throw new Error(`${at}: "on" places an element on cells, it needs "mode: regions" (this composition is in ${mode} mode)`);
      const element = readElement(elementHead[1].trim(), at, elements);
      if (elements.some(e => e.name === element.name)) throw new Error(`${at}: more than one element "${element.name}" (name one of them: "as NAME")`);
      if (element.kind === 'logo') {
        if (logoRegionLine) throw new Error(`${at}: the logo stands once (line ${logoRegionLine})`);
        logoRegionLine = lineNum;
      }
      for (const [i, slot] of (element.kind === 'text' ? element.slots : []).entries()) {
        // A slot's text is placed whole, or in parts, each once
        const part = element.kind === 'text' ? element.set?.[i]?.part : undefined, key = part ? `${slot}.${part}` : slot;
        const taken = part ? [key, slot] : [slot, ...TEXT_PARTS.map(p => `${slot}.${p}`)];
        if (taken.some(k => placed.has(k))) throw new Error(`${at}: slot "${key}" is placed twice`);
        placed.add(key);
      }
      for (const { slot } of element.kind === 'text' ? element.inline ?? [] : []) {
        if (placed.has(slot)) throw new Error(`${at}: slot "${slot}" is placed twice`);
        placed.add(slot);
      }
      elements.push(element);
      elementLines.set(element, lineNum);
      region = null;
      continue;
    }

    // Regions mode: "region ID" opens a block, its keys follow until the next region
    const regionHead = line.match(/^region(?:\s+(.*))?$/);
    if (regionHead) {
      const at = `${fileName}:${lineNum}`;
      const rid = (regionHead[1] ?? '').trim();
      if (!/^[a-z][a-z0-9-]*$/.test(rid)) throw new Error(`${at}: invalid region id "${rid}" (expected lowercase letters, digits and hyphens)`);
      if (regions.some(r => r.id === rid)) throw new Error(`${at}: more than one region "${rid}"`);
      if (mode !== null && mode !== 'regions') throw new Error(`${at}: "region" needs "mode: regions" (this composition is in ${mode} mode)`);
      region = { id: rid, fields: [0, 0], places: [] };
      regionLines.set(region, lineNum);
      regions.push(region);
      continue;
    }
    if (region) {
      const key = line.match(/^([a-z][a-z-]*):\s*(.*)$/);
      const REGION_KEYS = ['fields', 'line', 'box', 'photo', 'logo', 'repeat', 'columns', 'break', 'balance', 'gap', 'rule', 'place', 'group', 'stack', 'baseline', 'fit', 'size'];
      if (key && !['id', 'name', 'mode', 'image', 'illustration', 'grid', 'icon', 'sticky', 'flow'].includes(key[1]) && !REGION_KEYS.includes(key[1])) {
        throw new Error(`${fileName}:${lineNum}: unknown region key "${key[1]}" in region "${region.id}" (expected ${REGION_KEYS.join(', ')})`);
      }
      if (key && REGION_KEYS.includes(key[1])) {
        const at = `${fileName}:${lineNum}`;
        const value = key[2].trim();
        const words = value ? value.split(/\s+/) : [];
        const slotName = (w: string) => {
          if (!checkSlotName(w, at)) throw new Error(`${at}: "${w}" is no slot name (expected lowercase letters, digits and hyphens)`);
          return w as SlotId;
        };
        const slotList = (): SlotId[] => {
          if (!words.length) throw new Error(`${at}: ${key[1]}: needs at least one slot`);
          return words.map(slotName);
        };
        const rangeOf = (v: string, what: string): [number, number] => {
          const m = v.match(/^(\d+)(?:-(\d+))?$/);
          if (!m) throw new Error(`${at}: invalid ${what} "${v}" (expected "A-B" or "A")`);
          const a = parseInt(m[1], 10);
          const b = m[2] === undefined ? a : parseInt(m[2], 10);
          if (a < 1 || b < a) throw new Error(`${at}: invalid ${what} "${v}" (counted from 1, ascending)`);
          return [a, b];
        };
        const xOf = (v: string, what: string): number => {
          const m = v.match(/^(\d+(?:\.\d+)?)x$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${at}: invalid ${what} "${v}" (expected a number of x, e.g. "4x" or "1.5x")`);
          return parseFloat(m[1]);
        };
        const linesOf = (v: string | undefined, what: string): number => {
          const m = v?.match(/^(\d+)l$/);
          if (!m) throw new Error(`${at}: invalid ${what} "${v ?? ''}" (expected a count of lines, e.g. "2l")`);
          return Number(m[1]);
        };
        const isLines = (v: string | undefined) => /^\d+l$/.test(v ?? '');
        const once = (have: unknown) => { if (have) throw new Error(`${at}: "${key[1]}:" twice in region "${region!.id}"`); };
        switch (key[1]) {
          case 'fields': {
            if (region.fields === 'line') throw new Error(`${at}: region "${region.id}" is a line, it has no fields`);
            once(fieldsSet.has(region));
            fieldsSet.add(region);
            if (words.length !== 1) throw new Error(`${at}: invalid fields "${value}" (expected "A-B", "A", "content" or "rest")`);
            region.fields = words[0] === 'content' || words[0] === 'rest' ? words[0] : rangeOf(words[0], 'fields');
            break;
          }
          case 'line': {
            if (fieldsSet.has(region)) throw new Error(`${at}: region "${region.id}" has its fields, a line has none ("fields:" or "line:")`);
            fieldsSet.add(region);
            if (words.length !== 1) throw new Error(`${at}: invalid line "${value}" (expected its height in x, e.g. "2x")`);
            region.fields = 'line';
            if (isLines(words[0])) { region.lineL = linesOf(words[0], 'line'); if (!region.lineL) throw new Error(`${at}: invalid line "${value}" (a line is a line at least)`); }
            else region.lineX = xOf(words[0], 'line');
            break;
          }
          case 'box': {
            once(region.box);
            const mm = words[1]?.match(/^(\d+(?:\.\d+)?)mm$/);
            if (words.length !== 3 || !mm || parseFloat(mm[1]) <= 0) throw new Error(`${at}: invalid box "${value}" (expected its columns, its line and its padding, e.g. "7-12 0.5mm 0.75x")`);
            region.box = { cols: rangeOf(words[0], 'box columns'), lineMm: parseFloat(mm[1]), padX: xOf(words[2], 'box padding') };
            break;
          }
          case 'photo': {
            once(region.photo ?? region.photoItem);
            if (words.length !== 1) throw new Error(`${at}: invalid photo "${value}" (expected its columns, e.g. "9-12", or "item": each item's own photo)`);
            if (words[0] === 'item') region.photoItem = true;
            else region.photo = rangeOf(words[0], 'photo columns');
            break;
          }
          case 'logo': {
            once(region.logo);
            if (words.length < 2 || words.length > 3 || !['top', 'bottom'].includes(words[0]) || !['left', 'right'].includes(words[1]) || (words.length === 3 && !(isLines(words[2]) && linesOf(words[2], 'logo height') > 0))) {
              throw new Error(`${at}: invalid region logo "${value}" (expected "top|bottom left|right [Nl]")`);
            }
            if (words[2]) region.logoLines = linesOf(words[2], 'logo height');
            if (logoRegionLine) throw new Error(`${at}: only one region may have a logo (see line ${logoRegionLine})`);
            logoRegionLine = lineNum;
            region.logo = { v: words[0] as 'top' | 'bottom', h: words[1] as 'left' | 'right' };
            break;
          }
          case 'place': {
            const edgeAt = words.findIndex(w => w === 'top' || w === 'bottom');
            const bad = `${at}: invalid place "${value}" (expected "SLOT top|bottom [left|right] A-B")`;
            if (edgeAt !== 1 || words.length < 3 || words.length > 4) throw new Error(bad);
            const side = words.length === 4 ? words[2] : 'left';
            if (side !== 'left' && side !== 'right') throw new Error(bad);
            const slot = slotName(words[0]);
            if (placed.has(slot)) throw new Error(`${at}: slot "${slot}" is placed twice in this composition`);
            placed.add(slot);
            region.places.push({ slot, edge: words[1] as 'top' | 'bottom', side, cols: rangeOf(words[words.length - 1], 'columns') });
            break;
          }
          case 'group': {
            once(region.group);
            // `group: title 2l lead`: a distance in lines between two neighbours where the composition names it
            const ids: string[] = [], gaps: (number | null)[] = [];
            let pending: number | null = null;
            for (const w of words) {
              if (!isLines(w)) { if (ids.length) gaps.push(pending); pending = null; ids.push(w); continue; }
              if (!ids.length || pending !== null) throw new Error(`${at}: invalid group "${value}" (a distance in lines stands between two slots)`);
              pending = linesOf(w, 'group distance');
            }
            if (pending !== null) throw new Error(`${at}: invalid group "${value}" (a distance in lines stands between two slots)`);
            if (!ids.length) throw new Error(`${at}: group: needs at least one slot`);
            region.group = ids.map(slotName);
            if (gaps.some(g => g !== null)) region.groupGaps = gaps;
            groupLines.set(region, lineNum);
            break;
          }
          case 'stack': {
            once(region.stack);
            stackLines.set(region, lineNum);
            if (words[0] === 'field' && words.length === 2 && /^\d+$/.test(words[1]) && parseInt(words[1], 10) >= 1) {
              region.stack = { field: parseInt(words[1], 10) };
            } else if (words[0] === 'neighbour' && words.length === 1) {
              region.stack = { neighbour: true };
            } else if (words[0] === 'neighbour' && words.length === 2) {
              region.stack = isLines(words[1]) ? { neighbour: true, gapL: linesOf(words[1], 'stack distance') } : { neighbour: true, gapX: xOf(words[1], 'stack distance') };
            } else {
              throw new Error(`${at}: invalid stack "${value}" (expected "field N" or "neighbour [Nx|Nl]")`);
            }
            break;
          }
          case 'baseline': { once(region.baseline); region.baseline = slotList(); break; }
          case 'fit': { once(region.fit); region.fit = slotList(); break; }
          case 'size': {
            // `size: SLOT fit` or `size: SLOT caps ...`: a size taken from the grid
            if (words[1] === 'fit' || words[1] === 'caps') {
              const slot = slotName(words[0]), rest = words.slice(1), size = readGridSize(rest, at);
              if (rest.length) throw new Error(`${at}: invalid size "${value}"`);
              if (size.kind === 'fit' && size.foldGap) throw new Error(`${at}: "fold gap" belongs to an element on cells ("on ...")`);
              if (slot in (region.sizes ?? {}) || slot in (region.sizesLike ?? {}) || slot in (region.sizesGrid ?? {})) throw new Error(`${at}: size of "${slot}" twice in region "${region.id}"`);
              (region.sizesGrid ??= {})[slot] = size;
              break;
            }
            // `size: SLOT Nx`, or `size: SLOT like OTHER`: as large as another slot of the region
            if (words.length !== 2 && !(words.length === 3 && words[1] === 'like')) throw new Error(`${at}: invalid size "${value}" (expected "SLOT Nx", "SLOT like SLOT", "SLOT fit" or "SLOT caps N field(s)|Nl")`);
            const slot = slotName(words[0]);
            if (slot in (region.sizesGrid ?? {})) throw new Error(`${at}: size of "${slot}" twice in region "${region.id}"`);
            region.sizes ??= {};
            region.sizesLike ??= {};
            if (slot in region.sizes || slot in region.sizesLike) throw new Error(`${at}: size of "${slot}" twice in region "${region.id}"`);
            if (words.length === 3) {
              const other = slotName(words[2]);
              if (other === slot) throw new Error(`${at}: "${slot}" can't take its own size`);
              region.sizesLike[slot] = other;
            } else region.sizes[slot] = xOf(words[1], 'size');
            if (!Object.keys(region.sizes).length) delete region.sizes;
            if (!Object.keys(region.sizesLike).length) delete region.sizesLike;
            break;
          }
          case 'repeat': {
            once(region.repeat);
            if (!words.every(w => /^[a-z][a-z0-9-]*$/.test(w))) throw new Error(`${at}: invalid repeat "${value}" (expected the names of items of the purpose, e.g. "repeat: way")`);
            const twice = words.find((w, i) => words.indexOf(w) !== i);
            if (twice) throw new Error(`${at}: repeat names "${twice}" twice`);
            region.repeat = words;
            break;
          }
          case 'columns': {
            once(region.columns);
            if (words.length < 2) throw new Error(`${at}: invalid columns "${value}" (expected two or more, side by side, e.g. "1-4 5-8 9-12")`);
            const cols = words.map(w => rangeOf(w, 'columns'));
            for (let i = 1; i < cols.length; i++) if (cols[i][0] <= cols[i - 1][1]) throw new Error(`${at}: columns "${value}" overlap or run backwards (each starts after the one before ends)`);
            region.columns = cols;
            break;
          }
          case 'break': {
            once(region.breakEntries ?? region.breakLines);
            if (value !== 'entries' && value !== 'lines') throw new Error(`${at}: invalid break "${value}" (expected "entries": an item breaks between its list's entries, or "lines": its running text between its lines too)`);
            if (value === 'entries') region.breakEntries = true; else region.breakLines = true;
            break;
          }
          case 'balance': {
            once(region.balanceColumns ?? region.balanceRows);
            if (value !== 'columns' && value !== 'rows') throw new Error(`${at}: invalid balance "${value}" (expected "columns": the columns end about level, or "rows": the items start on shared lines across the columns)`);
            if (value === 'rows') region.balanceRows = true; else region.balanceColumns = true;
            break;
          }
          case 'gap': {
            once(region.gap ?? region.groupGapX);
            if (words.length === 1 && !isLines(words[0])) { region.groupGapX = xOf(words[0], 'gap'); break; }
            if (words.length !== 2) throw new Error(`${at}: invalid gap "${value}" (expected the distance between a group's slots, e.g. "1x", or the one inside an item and between two items, e.g. "1l 4l")`);
            region.gap = { within: linesOf(words[0], 'gap'), between: linesOf(words[1], 'gap') };
            break;
          }
          case 'rule': {
            once(region.rule);
            const mm = words[0]?.match(/^(\d+(?:\.\d+)?)mm$/);
            if (words.length !== 2 || !mm || parseFloat(mm[1]) <= 0) throw new Error(`${at}: invalid rule "${value}" (expected its thickness and the space below it, e.g. "0.8mm 0.5x" or "0.5mm 1l")`);
            region.rule = isLines(words[1]) ? { mm: parseFloat(mm[1]), spaceX: 0, spaceL: linesOf(words[1], 'rule space') } : { mm: parseFloat(mm[1]), spaceX: xOf(words[1], 'rule space') };
            break;
          }
        }
        continue;
      }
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
      noteForeign(lineNum, 'logo:');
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
      noteForeign(lineNum, 'icon:');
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
      noteForeign(lineNum, 'sticky:');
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
        } else if (checkSlotName(parts[0], `${fileName}:${i + 1}`)) {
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
      noteForeign(lineNum, 'flow:');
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
        } else if (itemStr === 'icon' || itemStr.startsWith('icon ')) {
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
          if (!checkSlotName(slotId, `${fileName}:${i + 1}`)) throw new Error(`${fileName}:${i + 1}: unknown slot "${slotId}" in flow block`);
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
    const rowSlotMatch = line.match(/^([a-z][a-z0-9-]*)\s+(?:row\s+)?(\d+|top|center|bottom)\s+cols\s+(\S+)\s+(left|center|right)(?:\s+(top|center|bottom))?$/);
    if (rowSlotMatch) {
      const [, slotId, rowStr, colRange, hAlign, vAlign] = rowSlotMatch;
      checkSlotName(slotId, `${fileName}:${lineNum}`);
      noteForeign(lineNum, `slot line "${slotId}"`);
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

  // Regions mode: inferred from the blocks when no mode line says otherwise
  if ((regions.length || elements.length) && mode === null) mode = 'regions';
  const regionSlots = new Set<string>(regions.flatMap(r => [...r.places.map(p => p.slot), ...r.group ?? [], ...r.baseline ?? []]));
  for (const [i, e] of elements.entries()) {
    const line = e.center?.y;
    if (!line || typeof line === 'string' || !('between' in line)) continue;
    for (const name of line.between) {
      if (!regionSlots.has(name) && !elements.slice(0, i).some(o => o.name === name)) throw new Error(`${fileName}:${elementLines.get(e)}: "center-y between": "${name}" is no element written before it and no slot a region places`);
    }
  }
  if (mode === 'regions') {
    if (!regions.length && !elements.length) throw new Error(`${fileName}: "mode: regions" needs a "region" block or an element ("on ...")`);
    if (foreign) throw new Error(`${fileName}:${(foreign as { line: number }).line}: ${(foreign as { what: string }).what} is not allowed in regions mode (a region places its slots itself)`);
    let next = 1;
    const numbered = regions.filter(r => Array.isArray(r.fields)), rests = regions.filter(r => r.fields === 'rest'), lines = regions.filter(r => r.fields === 'line');
    for (const r of regions) if (!fieldsSet.has(r)) throw new Error(`${fileName}:${regionLines.get(r)}: region "${r.id}" needs "fields:" (or "line:")`);
    if (regions.length && lines.length === regions.length) throw new Error(`${fileName}:${regionLines.get(regions[0])}: a line stands on the edge of fields, at least one region needs "fields:"`);
    for (const r of lines) if (r.stack && 'field' in r.stack) throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}" is a line, its stack has no field to stand on`);
    if (numbered.length && numbered.length < regions.length - lines.length) throw new Error(`${fileName}:${regionLines.get(regions.find(r => r.fields === 'content' || r.fields === 'rest')!)}: fields by number and "content"/"rest" don't mix in one composition`);
    if (regions.length && !numbered.length && rests.length !== 1) throw new Error(`${fileName}:${regionLines.get(rests[1] ?? regions[0])}: a composition with "content" regions has one "rest" region, ${rests.length ? 'not two' : 'none here'}`);
    for (const r of regions) {
      const at = `${fileName}:${regionLines.get(r)}`;
      if (Array.isArray(r.fields)) {
        if (r.fields[0] !== next) throw new Error(`${at}: region "${r.id}" starts at field ${r.fields[0]}, expected ${next} (regions run top to bottom without gaps or overlap, from field 1)`);
        next = r.fields[1] + 1;
      }
      if (r.group && !r.stack) throw new Error(`${fileName}:${groupLines.get(r)}: region "${r.id}": "group:" needs "stack:"`);
      if (r.stack && !r.group) throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}": "stack:" needs "group:"`);
      // A stack's field counts from the region's first
      if (r.stack && 'field' in r.stack && Array.isArray(r.fields) && r.stack.field > r.fields[1] - r.fields[0] + 1) {
        throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}": stack field ${r.stack.field}, the region has ${r.fields[1] - r.fields[0] + 1} fields`);
      }
      // A repeated region stands once per item, each as tall as what it holds; the logo stands once
      // Its items flow down its columns and fill its fields; without columns each item takes the fields it needs
      if (r.photoItem && !r.columns) throw new Error(`${at}: region "${r.id}": "photo: item" stands above an item in its column, the region needs "repeat:" and "columns:"`);
      if (r.columns && !r.repeat) throw new Error(`${at}: region "${r.id}" has columns, what flows down them are the items of a "repeat:"`);
      if (r.balanceRows && !r.columns) throw new Error(`${at}: region "${r.id}": "balance:" shares its items out between its columns, it has none`);
      if (r.balanceRows && (r.breakEntries || r.breakLines)) throw new Error(`${at}: region "${r.id}": "balance: rows" sets whole items in rows, it breaks none ("break:")`);
      if (r.gap && !r.columns) throw new Error(`${at}: region "${r.id}": "gap:" is the distance between items down its columns, it has none`);
      if (r.groupGapX !== undefined && !r.group) throw new Error(`${at}: region "${r.id}": "gap: ${r.groupGapX}x" is the distance between a group's slots, it has no "group:"`);
      if (r.groupGapX !== undefined && r.groupGaps) throw new Error(`${at}: region "${r.id}": the distances of its group are named twice ("gap:" and in "group:")`);
      if (r.balanceColumns && !r.columns) throw new Error(`${at}: region "${r.id}": "balance:" shares its items out between its columns, it has none`);
      if ((r.breakEntries || r.breakLines) && !r.columns) throw new Error(`${at}: region "${r.id}": "break:" is how its items break between its columns, it has none`);
      if (r.columns && (r.fields === 'content' || r.fields === 'line')) throw new Error(`${at}: region "${r.id}": its items flow down its columns and fill its fields ("fields: rest" or "A-B")`);
      if (r.columns && (r.group || r.stack || r.baseline || r.fit || r.box || r.photo)) throw new Error(`${at}: region "${r.id}": its items flow down its columns, it groups nothing (no group, stack, baseline, fit, box or photo)`);
      // A slot it places stands at the foot of one of its columns, whose items end above it
      for (const pl of r.columns ? r.places : []) {
        const cols = r.columns!;
        if (pl.edge !== 'bottom') throw new Error(`${at}: region "${r.id}": its items flow down its columns from the top, "${pl.slot}" stands at their foot ("bottom")`);
        if (!cols.some(c => pl.cols[0] >= c[0] && pl.cols[1] <= c[1]) && !(cols.some(c => c[0] === pl.cols[0]) && cols.some(c => c[1] === pl.cols[1]))) throw new Error(`${at}: region "${r.id}": "${pl.slot}" on columns ${pl.cols[0]}-${pl.cols[1]} lies inside one of its columns or covers whole ones`);
      }
      if (r.repeat && r.repeat.length > 1 && !r.columns) throw new Error(`${at}: region "${r.id}" repeats several kinds of item, they flow down its "columns:"`);
      if (r.repeat && !r.columns && r.fields !== 'content') throw new Error(`${at}: region "${r.id}" repeats, each of its items takes the fields it needs ("fields: content"), or they flow down its "columns:"`);
      if (r.repeat && r.logo) throw new Error(`${at}: region "${r.id}" repeats, the logo stands once (give it to another region)`);
      for (const [slot, other] of Object.entries(r.sizesLike ?? {})) {
        if (r.sizesLike?.[other]) throw new Error(`${at}: region "${r.id}": "${slot}" takes the size of "${other}", which takes another's itself`);
      }
      if (r.stack && 'field' in r.stack && r.fields === 'content') throw new Error(`${fileName}:${stackLines.get(r)}: region "${r.id}": a "content" region is as tall as what it holds, its stack stands on its neighbour ("stack: neighbour")`);
    }
    // A kind of item flows in one place: an element or a region
    const flowing = new Map<string, number>(regions.flatMap(r => (r.repeat ?? []).map(kind => [kind, regionLines.get(r)!] as const)));
    for (const e of elements) for (const kind of e.kind === 'items' ? e.items : []) {
      if (flowing.has(kind)) throw new Error(`${fileName}:${elementLines.get(e)}: item "${kind}" flows in one element or region (see line ${flowing.get(kind)})`);
      flowing.set(kind, elementLines.get(e)!);
    }
  } else if (regions.length) {
    throw new Error(`${fileName}:${regionLines.get(regions[0])}: "region" needs "mode: regions"`);
  } else if (elements.length) {
    throw new Error(`${fileName}:${elementLines.get(elements[0])}: "on" needs "mode: regions"`);
  }

  // Validate required fields
  if (flow?.items.some(it => it.type === 'photo')) {
    // The flow photo is the page's image: there is no background photo
    if (imageExplicit) report(`${fileName}: "image:" and a "| photo" flow item can't be combined (the flow photo is the page's image)`);
    if (flow.panel || flow.split) report(`${fileName}: "| photo" is only allowed in a plain "flow:" (not in a panel or split)`);
  }
  if (flow && anchoredFlows.length) report(`${fileName}: a plain "flow:" and anchored flows (flow: top|center|bottom) can't be combined`);
  if (!image) image = 'full'; // default to full-bleed image
  if (mode !== 'regions' && !logo && !logoNone && !sticky.length && !failedKey('logo') && !failedKey('sticky')) report(`${fileName}: missing "logo:" line (or use sticky: block)`);
  return { id, name, description, mode, image, imageExplicit, logo, logoNone: logoNone || undefined, icon, slots, sticky, flow, anchoredFlows, illustration, ...(mode === 'regions' ? { regions } : {}), ...(elements.length ? { elements } : {}) };
}
