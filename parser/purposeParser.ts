/**
 * Parser for .purpose definition files.
 *
 * Strict, line-based format. Every line must match a known pattern or be blank.
 * Throws on parse errors with file name and line number.
 */

import { isSlotIdShape, isReservedSlotName, type SlotId } from './types';
import { parseIconRef, parseListItem, splitLabelledItem } from './icons';
import type { IconRef } from './icons';
import { SAMPLE_WINDOW_MARKER } from './dateWindows';
import { timeEntryNames, type ParsedTime } from './timeParser';
import type { ParsedWork } from './workParser';
import { parseBalanceShrink, parseLineHeight, parseTextTrim, type TextTrim, type TextWrap } from './brandParser';
import { attempt, failedKey, failedWithin, readLines, report } from './recover';

/** `name`: a name that may take two lines and never shrinks. `text`: no break after a word ending in a hyphen, none before a hyphen that starts a word, "QR-Code" whole. */
export type SlotBreaks = 'name' | 'text';

// ── Parsed types ──────────────────────────────────────────────────────────────

export type Density = 'light' | 'medium' | 'full';
export type ListMarker = 'none' | 'counter' | 'icon';

export interface ParsedPurpose {
  id: string;
  name: string;
  description: string;
  preferredCompositions: string[];
  /** The kind of use the purpose serves (`use:`). Its slots' `typography:` then names a role of this kind in the brand. */
  use?: string;
  slots: ParsedPurposeSlot[];
  /** Slots that repeat together on one page (`item way: arrow place time`): a page holds a list of such items,
   *  each with its own texts for these slots. */
  items?: ParsedPurposeItem[];
  /** Content density — how much content this purpose typically carries. */
  density?: Density;
  /** Scope — narrows the composed upstream (audience, pillars). */
  scope?: { audience?: string[]; pillars?: string };
  /** Context — purpose-specific slot guidance (free-form text). */
  context?: string;
  /** Voice hints — purpose-specific writing rules for AI text generation. */
  voice?: Record<string, string>;
  /** Palette strategy: 'dynamic' (default), a theme name, or 'rotate T1, T2'. */
  palette?: string;
  /** Default logo asset ID — pre-selects this logo on page creation. */
  defaultLogo?: string;
  /** Photo ids a new page picks from (the first in season); a .story page's `photo:` overrides them. */
  photos?: string[];
  /** Default video asset ID — pre-selects this video on page creation. */
  defaultVideo?: string;
  /** Illustration ids a new page picks from; a .story page's `illustration:` overrides them. */
  illustrations?: string[];
  /** When false, hides Take Photo / Upload buttons for this purpose. Default: true. */
  camera?: boolean;
  /** `camera: front | rear` — overrides the brand's camera facing for this purpose. */
  cameraFacing?: 'front' | 'rear';
  /** The scrim under this purpose's text. `none`: no scrim, whatever the brand declares. `paragraph`: a solid
   *  ground behind each paragraph of a text; `line`: behind each line. Absent → the brand's gradient. */
  scrim?: 'none' | 'paragraph' | 'line';
  /** `framing: <id>` — the brand framing module photos for this purpose are shot in. */
  framing?: string;
  /** `goal: <id>` — the identity goal this purpose serves by default. */
  goal?: string;
  /** `person: required` — every page of this purpose speaks about a `.person`: a quote, a portrait, a
   *  regular's recommendation. A page without one, or with a person who has neither a quote nor a photo,
   *  is not posted; `checkStory` reports it. */
  person?: 'required';
  /** `group: required` — every page of this purpose speaks about a `.group`: the band, the estate. A page
   *  without one, or with a group that has neither a quote nor a photo, is not posted; `checkStory` reports it. */
  group?: 'required';
  /** `work: required` — every page of this purpose speaks about a `.work`: the bread of the day, the release.
   *  A page without one is not posted; `checkStory` reports it. */
  work?: 'required';
  /** When false, photo/video analysis skips this purpose (no AI text generation). Default: true. */
  analyze?: boolean;
  /** Default icon for the icon slot. Resolves in the brand set first, then Phosphor (see resolveIconRef). */
  defaultIcon?: IconRef;
  /** Optional prompt text shown in the empty background placeholder. Default: "Select a background". */
  bgPrompt?: string;
  /** Example pages: all texts of one page written together, one topic each. Built from deprecated
   *  slot `samples:` (paired by position, `legacy: true`) when the file has no `example` blocks. */
  examples: ParsedExample[];
  /** Deprecations and other non-fatal findings, as "file:line: message". Implementations show them. */
  warnings: string[];
}

/** `item ID: SLOT ...`: slots of the purpose that repeat together, an item of the page's list. */
export interface ParsedPurposeItem {
  id: string;
  slots: SlotId[];
}

/** One item of a page's list: its slots' texts. */
export interface ParsedItemTexts {
  item: string;
  texts: Partial<Record<SlotId, string>>;
  /** `photo:` in an item block of a story's example: the photo of this item (a `.brand` photo id). A region that says
   *  `photo: item` shows it. A photo is no slot. */
  photo?: string;
}

/** One `example` block: a whole page about one topic. */
export interface ParsedExample {
  /** What the page is about, one sentence. Becomes the page topic. */
  topic?: string;
  /** Identity goal id; overrides the purpose `goal:` for this page. */
  goal?: string;
  /** Name of a `.time` entry (a window or a season) the example fits; undefined = all year.
   *  `checkPurpose` checks it against the `.time`. */
  when?: string;
  /** Id of a `.work` the example is about; the example is only picked while the work is in season.
   *  `checkPurpose` checks it against the works. */
  work?: string;
  /** Text per slot. List items are newline-separated. Slots with `value:` never appear. */
  texts: Partial<Record<SlotId, string>>;
  /** The page's items in order (an `ITEM` block each), their slots' texts. */
  items?: ParsedItemTexts[];
  /** True when built from deprecated slot `samples:`. */
  legacy?: boolean;
}

export interface ParsedPurposeSlot {
  id: SlotId;
  label: string;
  /** @deprecated Slot `samples:` from older files; content lives in `ParsedPurpose.examples`.
   *  Empty for files with `example` blocks; `[value]` for a fixed-value slot. */
  samples: string[];
  /** @deprecated Date window per legacy sample (parallel to `samples`), from a trailing `@name` marker. */
  sampleWindows?: (string | undefined)[];
  /** Fixed value — when set, this slot is never AI-generated or shuffled. Never part of an example. */
  value?: string;
  maxLength: number;
  /** Editorial word range (`words: 3..8`). Guidance on top of the hard `maxLength`. */
  words?: CountRange;
  /** Editorial sentence range (`sentences: 1..2`). Guidance on top of the hard `maxLength`. */
  sentences?: CountRange;
  /** 'text' (default) or 'list'. */
  slotType?: 'text' | 'list';
  /** Max number of items (list slots only). */
  maxItems?: number;
  /** List item marker (list slots only). Default: 'none'. */
  marker?: ListMarker;
  /** Default icon for `marker: icon` items without an `[id]` prefix (list slots only). */
  defaultIcon?: IconRef;
  /** Icon-only list — icons fill available space, text is suppressed. Implies `marker: icon`. */
  iconOnly?: boolean;
  /** Space between marker and text, in em (list slots only). Default: 0.4 */
  iconGap?: number;
  /** Size of an icon marker, in em of the list's text (list slots only). Default: 1 */
  iconSize?: number;
  /** Gap between list items in em. Default: 0.5 */
  itemGap?: number;
  /** List layout direction: 'vertical' (default) or 'horizontal'. */
  listDirection?: 'vertical' | 'horizontal';
  /** Grid columns for a vertical list, filled row by row (list slots only). Default: 1 */
  listColumns?: number;
  /** 'above': each item is `Label: value`, the label set small above the value; 'below': the value first, the label
   *  under it, as an event's name over its date (list slots only). */
  listLabels?: 'none' | 'above' | 'below';
  /** Label size relative to the item text, with `labels: above` or `below`. Default: 0.7 */
  labelSize?: number;
  /** With `labels: below`: the step from the name's last baseline to the label's first baseline, in the name's size (a
   *  multiple of the item text's size, as lineHeight is). Without it the step is the line height, like every other.
   *  A step below the line height does nothing: the parser doesn't know the line height, so the reader that does (the
   *  Atelier) says so; the step is the stated one whatever `labelSize` is. */
  labelStep?: number;
  /** Line between grid columns (list slots with `columns:` 2 or more). */
  listDivider?: 'none' | 'hairline';
  /** When false, this slot is locked — users cannot edit it in any mode. Default: true (editable). */
  editable?: boolean;
  /** `write-in: true`: a person fills this slot (a name, a number). It is empty until then: no example has to fill it. */
  writeIn?: boolean;
  /** `fit: ROLE` (lab): where the page doesn't hold, the slot may get smaller, down to that role's capitals. The role is one of the purpose's `use:` kind in the `.brand`. */
  fit?: string;
  /** `breaks: name | text` (lab): the line breaks the slot's text takes, see {@link SlotBreaks}. */
  breaks?: SlotBreaks;
  typography: {
    fontFamily: string;
    fontWeight: number;
    fontSizeBase: number;
    lineHeight: number;
    letterSpacing?: number;
    opticalSize?: number;
  };
  /** Name of the brand typography style this slot references (e.g. 'headline'). */
  typographyRef?: string;
  /** Brand color token this slot uses (e.g. 'text-primary', 'text-tertiary'). */
  colorRef?: string;
  /** The scrim under this slot's text, over the purpose's: `none`, or a ground behind each paragraph or line. */
  scrim?: 'none' | 'paragraph' | 'line';
  /** Explicit per-slot overrides on top of typographyRef. */
  typographyOverrides?: Partial<{
    weight: number;
    size: number;
    opsz: number;
    lineHeight: number;
    letterSpacing: number;
    italic: boolean;
    uppercase: boolean;
    autofitMin: number;
    autofitMax: number;
    textAlign: 'left' | 'center' | 'right' | 'justify';
    /** true = hyphenate freely (body text); 'fit' = only when a word doesn't fit at autofit-min. */
    hyphenate: boolean | 'fit';
    /** The typography's `trim:`, per slot; the slot's value replaces the style's, `none` turns it off. */
    trim: TextTrim;
    /** The typography's `wrap:`, per slot; `none` turns a style's `balance` off. */
    wrap: TextWrap;
    /** The typography's `balance-shrink:` in percent, per slot; 0 turns a style's off. */
    balanceShrink: number;
  }>;
}

/** Inclusive count range; `words: 3` is { min: 3, max: 3 }. */
export interface CountRange {
  min: number;
  max: number;
}

// ── Constants ─────────────────────────────────────────────────────────────────


/** Map short font family names to CSS font-family strings. */
function resolveFontFamily(name: string): string {
  return `'${name}', sans-serif`;
}

// ── Main parser ───────────────────────────────────────────────────────────────

export function parsePurposeFile(content: string, fileName: string): ParsedPurpose {
  const lines = content.split('\n');

  let id = '';
  let name = '';
  let description = '';
  let compositions: string[] | null = null;
  let use: string | undefined;
  const items: (ParsedPurposeItem & { line: number })[] = [];
  let scope: { audience?: string[]; pillars?: string } | undefined;
  let context: string | undefined;
  let inScopeBlock = false;
  let inContextBlock = false;
  let inVoiceBlock = false;
  const contextLines: string[] = [];
  let voice: Record<string, string> | undefined;
  let palette: string | undefined;
  let density: Density | undefined;
  let defaultLogo: string | undefined;
  let photos: string[] | undefined;
  let defaultVideo: string | undefined;
  let illustrations: string[] | undefined;
  let camera: boolean | undefined;
  let cameraFacing: 'front' | 'rear' | undefined;
  let scrim: 'none' | 'paragraph' | 'line' | undefined;
  let framing: string | undefined;
  let goal: string | undefined;
  let person: 'required' | undefined;
  let group: 'required' | undefined;
  let work: 'required' | undefined;
  let analyze: boolean | undefined;
  let defaultIcon: IconRef | undefined;
  let bgPrompt: string | undefined;
  const slots: ParsedPurposeSlot[] = [];
  const warnings: string[] = [];
  const examples: (ParsedExample & { line: number; keyLines: Partial<Record<string, number>> })[] = [];
  // Example block being built, and the slot key whose multi-line value is being read (4-space lines)
  let currentExample: (typeof examples)[number] | null = null;
  let exampleMultiKey: SlotId | null = null;
  // The item block being read in the example (2-space `ITEM`, its slots at 4), and the indent of a multi-line text
  let currentItem: ParsedItemTexts & { keys: Set<string> } | null = null;
  let exampleMultiIndent = 4;
  // A blank line was read inside that value: the next line starts a new paragraph
  let exampleBlank = false;
  // First line of a deprecated slot `samples:` (0 = none)
  let legacySamplesLine = 0;
  // For backward compat: track first # line text for fallback id
  let firstHashText = '';

  // Current slot being built (null when not inside a slot block)
  let currentSlot = null as Partial<ParsedPurposeSlot> & { id?: SlotId } | null;
  let slotLine = 0;
  const slotLines = new Map<string, number>();
  // Whether we're currently inside an override: block (4-space indent)
  let inOverrideBlock = false;
  // Whether we're currently inside a type: list sub-block (4-space indent)
  let inListBlock = false;
  // Multi-line samples state: 'slot' (2-space context) or 'list' (4-space context)
  let inMultiLineSamples: 'slot' | 'list' | false = false;
  // Lines of a bare `value:` being read (4-space lines, joined with line breaks)
  let inMultiLineValue = false;

  function finalizeSlot(lineNum: number) {
    if (!currentSlot) return;
    const s = currentSlot;
    // A slot with a line that did not parse is not judged: what it lacks, that line may have held
    if (!failedWithin(slotLine, lineNum - 1)) attempt(() => checkSlot(s, slotLine), slotLine);
    inOverrideBlock = false;
    inListBlock = false;
    inMultiLineSamples = false;
    inMultiLineValue = false;
    slots.push(s as ParsedPurposeSlot);
    currentSlot = null;
  }

  function checkSlot(s: NonNullable<typeof currentSlot>, lineNum: number) {
    if (s.value === '') throw new Error(`${fileName}:${lineNum}: slot "${s.id}": empty value`);
    if (!s.id) throw new Error(`${fileName}:${lineNum}: slot missing id`);
    if (!s.label) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing label`);
    if (!s.maxLength) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing maxLength`);
    if (s.iconOnly) {
      if (s.marker && s.marker !== 'icon') throw new Error(`${fileName}:${lineNum}: slot "${s.id}": iconOnly needs "marker: icon", got "${s.marker}"`);
      s.marker = 'icon';
    }
    if (s.listColumns && s.listColumns > 1 && s.listDirection === 'horizontal') throw new Error(`${fileName}:${lineNum}: slot "${s.id}": columns needs a vertical list`);
    if (s.iconSize !== undefined && s.marker !== 'icon' && !s.iconOnly) throw new Error(`${fileName}:${lineNum}: slot "${s.id}": iconSize needs "marker: icon"`);
    if (s.labelStep !== undefined && s.listLabels !== 'below') throw new Error(`${fileName}:${lineNum}: slot "${s.id}": labelStep needs "labels: below"`);
    if (s.labelSize !== undefined && s.listLabels !== 'above' && s.listLabels !== 'below') throw new Error(`${fileName}:${lineNum}: slot "${s.id}": labelSize needs "labels: above" or "below"`);
    if (s.listDivider === 'hairline' && !(s.listColumns && s.listColumns > 1)) throw new Error(`${fileName}:${lineNum}: slot "${s.id}": divider needs "columns:" 2 or more`);
    if (s.defaultIcon && s.marker !== 'icon') throw new Error(`${fileName}:${lineNum}: slot "${s.id}": defaultIcon needs "marker: icon"`);
    if (!s.value && s.samples) {
      // Trailing `@name` window marker, on the sample's first line only
      const windows = s.samples.map((sample, i) => {
        const [first, ...rest] = sample.split('\n');
        if (rest.some(l => SAMPLE_WINDOW_MARKER.test(l))) throw new Error(`${fileName}:${lineNum}: slot "${s.id}": window marker belongs on the sample's first line ("${rest.find(l => SAMPLE_WINDOW_MARKER.test(l))}")`);
        const m = first.match(SAMPLE_WINDOW_MARKER);
        if (!m) return undefined;
        s.samples![i] = [first.slice(0, m.index).trimEnd(), ...rest].join('\n');
        return m[1];
      });
      if (windows.some(Boolean)) s.sampleWindows = windows;
    }
    if (s.slotType === 'list') {
      for (const sample of s.samples ?? []) {
        for (const item of sample.split('\n')) {
          const { icon } = parseListItem(item);
          if (icon && s.marker !== 'icon') throw new Error(`${fileName}:${lineNum}: slot "${s.id}": sample item "${item}" names an icon, but the list has no "marker: icon"`);
        }
      }
    }
    const t = s.typography as ParsedPurposeSlot['typography'];
    if (!s.typographyRef) {
      // Legacy direct font: path — all fields required
      if (!t?.fontFamily) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" must have either "font:" or "typography:" (neither found)`);
      if (!t.fontSizeBase) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing size`);
      if (!t.lineHeight) throw new Error(`${fileName}:${lineNum}: slot "${s.id}" missing lineHeight`);
    }
  }

  function finalizeExample() {
    currentExample = null;
    exampleMultiKey = null;
    currentItem = null;
  }

  /** A top-level line closes the open slot or example block. */
  function closeBlocks(lineNum: number) {
    finalizeSlot(lineNum);
    finalizeExample();
  }

  let i = 0;
  readLines(lines, () => i, n => { i = n; }, () => { for (; i < lines.length; i++) {
    const lineNum = i + 1;
    const raw = lines[i];
    // `text` keeps the line as written, for free text (context, example and sample texts, bg-prompt).
    // `line` has a trailing inline comment ("density: light   # …") stripped, for structural lines.
    const text = raw.trim();
    const line = text.replace(/\s+#.*$/, '');

    // Blank line. Inside a multi-line example text it is a paragraph break, once more text follows
    if (line === '') {
      if (currentExample && exampleMultiKey && (currentItem ?? currentExample).texts[exampleMultiKey]) exampleBlank = true;
      continue;
    }

    // Comment — ALL # lines go to description now
    if (line.startsWith('#')) {
      const text = line.slice(1).trim();
      if (!firstHashText) firstHashText = text;
      description = description ? `${description} ${text}` : text;
      continue;
    }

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

    // scope block header
    if (line === 'scope' && !raw.startsWith(' ')) {
      closeBlocks(lineNum);
      inScopeBlock = true;
      inContextBlock = false;
      inVoiceBlock = false;
      scope = scope ?? {};
      continue;
    }

    // context block header
    if (line === 'context' && !raw.startsWith(' ')) {
      closeBlocks(lineNum);
      inContextBlock = true;
      inScopeBlock = false;
      inVoiceBlock = false;
      continue;
    }

    // voice block header
    if (line === 'voice' && !raw.startsWith(' ')) {
      closeBlocks(lineNum);
      inVoiceBlock = true;
      inScopeBlock = false;
      inContextBlock = false;
      voice = voice ?? {};
      continue;
    }

    // example block header: one whole page
    if (line === 'example' && !raw.startsWith(' ')) {
      closeBlocks(lineNum);
      inScopeBlock = inContextBlock = inVoiceBlock = false;
      currentExample = { texts: {}, line: lineNum, keyLines: {} };
      examples.push(currentExample);
      continue;
    }

    // example block lines: `key: value`, or bare `key:` followed by 4-space lines (list items, line breaks); an
    // item's block `ITEM` with its slots at 4 spaces, a multi-line text of one at 6
    if (currentExample && raw.startsWith('  ')) {
      const indent = raw.length - raw.trimStart().length;
      if (exampleMultiKey && indent >= exampleMultiIndent) {
        const target = currentItem ?? currentExample;
        const prev = target.texts[exampleMultiKey];
        target.texts[exampleMultiKey] = prev ? `${prev}${exampleBlank ? '\n\n' : '\n'}${text}` : text;
        exampleBlank = false;
        continue;
      }
      exampleMultiKey = null;
      if (indent >= 4) {
        if (!currentItem || indent !== 4) throw new Error(`${fileName}:${lineNum}: unexpected "${line}" in example (multi-line text follows a bare "slot:" line, an item's slots follow its name)`);
        const colonIdx = text.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "slot: text" in item "${currentItem.item}", got "${text}"`);
        const key = text.slice(0, colonIdx).trim(), value = text.slice(colonIdx + 1).trim();
        if (!isSlotIdShape(key)) throw new Error(`${fileName}:${lineNum}: "${key}" is no slot (an item's block holds its slots' texts)`);
        if (currentItem.keys.has(key)) throw new Error(`${fileName}:${lineNum}: duplicate "${key}" in item "${currentItem.item}"`);
        currentItem.keys.add(key);
        if (value) currentItem.texts[key as SlotId] = value;
        else { exampleMultiKey = key as SlotId; exampleMultiIndent = 6; }
        continue;
      }
      currentItem = null;
      exampleMultiIndent = 4;
      // A bare name: an item of the page's list, its slots' texts below it
      if (/^[a-z][a-z0-9-]*$/.test(line)) {
        currentItem = { item: line, texts: {}, keys: new Set() };
        (currentExample.items ??= []).push(currentItem);
        continue;
      }
      const colonIdx = text.indexOf(':');
      if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: expected "key: value" in example, got "${text}"`);
      const key = text.slice(0, colonIdx).trim();
      const value = (key === 'topic' || key === 'goal' || key === 'when' || key === 'work' ? line : text).slice(colonIdx + 1).trim();
      if (key in currentExample.keyLines) throw new Error(`${fileName}:${lineNum}: duplicate "${key}" in example`);
      currentExample.keyLines[key] = lineNum;
      if (key === 'topic' || key === 'goal' || key === 'when' || key === 'work') {
        if (!value) throw new Error(`${fileName}:${lineNum}: empty ${key}`);
        if (key === 'when' && !/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}:${lineNum}: invalid when "${value}" (the name of one .time window or season, lowercase kebab-case)`);
        if (key === 'work' && !/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}:${lineNum}: invalid work "${value}" (the id of one .work, lowercase kebab-case)`);
        currentExample[key] = value;
        continue;
      }
      if (!isSlotIdShape(key)) throw new Error(`${fileName}:${lineNum}: unknown example key "${key}" (expected topic, goal, when, work, a slot the purpose declares or an item)`);
      if (value) currentExample.texts[key as SlotId] = value;
      else exampleMultiKey = key as SlotId;
      continue;
    } else if (currentExample && !raw.startsWith(' ')) {
      finalizeExample();
    }

    // scope block properties (2-space indent)
    if (inScopeBlock && raw.startsWith('  ') && !raw.startsWith('    ')) {
      if (line.startsWith('audience:')) {
        scope = scope ?? {};
        scope.audience = line.slice(9).trim().split(/[\s,]+/).filter(s => s.length > 0);
      } else if (line.startsWith('pillars:')) {
        scope = scope ?? {};
        scope.pillars = line.slice(8).trim();
      }
      continue;
    } else if (inScopeBlock && !raw.startsWith(' ')) {
      inScopeBlock = false;
    }

    // voice block properties (2-space indent, key: value)
    if (inVoiceBlock && raw.startsWith('  ') && !raw.startsWith('    ')) {
      const colonIdx = line.indexOf(':');
      if (colonIdx !== -1) {
        voice = voice ?? {};
        voice[line.slice(0, colonIdx).trim()] = line.slice(colonIdx + 1).trim();
      }
      continue;
    } else if (inVoiceBlock && !raw.startsWith(' ')) {
      inVoiceBlock = false;
    }

    // context block lines (2-space indent, free-form text)
    if (inContextBlock && raw.startsWith('  ')) {
      contextLines.push(text);
      continue;
    } else if (inContextBlock && !raw.startsWith(' ')) {
      inContextBlock = false;
    }

    if (line.startsWith('use:')) {
      const value = line.slice(4).trim();
      if (!/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}:${lineNum}: invalid use "${value}" (lowercase letters, digits and hyphens, starting with a letter)`);
      if (use !== undefined) throw new Error(`${fileName}:${lineNum}: duplicate "use:"`);
      use = value;
      continue;
    }

    // `item ID: SLOT ...`: slots that repeat together, an item of the page's list
    const itemHead = !raw.startsWith(' ') ? /^item(?:\s+([^:]*))?:(.*)$/.exec(line) : null;
    if (itemHead) {
      closeBlocks(lineNum);
      const itemId = (itemHead[1] ?? '').trim(), itemSlots = itemHead[2].trim().split(/\s+/).filter(Boolean);
      if (!/^[a-z][a-z0-9-]*$/.test(itemId)) throw new Error(`${fileName}:${lineNum}: invalid item id "${itemId}" (lowercase letters, digits and hyphens, starting with a letter)`);
      if (items.some(it => it.id === itemId)) throw new Error(`${fileName}:${lineNum}: more than one item "${itemId}"`);
      if (itemSlots.length === 0) throw new Error(`${fileName}:${lineNum}: item "${itemId}" names no slots (item ${itemId}: SLOT ...)`);
      items.push({ id: itemId, slots: itemSlots as SlotId[], line: lineNum });
      continue;
    }

    if (line.startsWith('compositions:')) {
      const colonIdx = line.indexOf(':');
      const value = line.slice(colonIdx + 1).trim();
      compositions = value.split(/[\s,]+/).map(s => s.trim()).filter(s => s.length > 0);
      if (compositions.length === 0) throw new Error(`${fileName}:${lineNum}: empty compositions list`);
      if (compositions.includes('none')) throw new Error(`${fileName}:${lineNum}: compositions: none is gone; a purpose names at least one composition`);
      continue;
    }

    // Palette strategy
    if (line.startsWith('palette:')) {
      palette = line.slice(8).trim();
      continue;
    }

    // Content density
    if (line.startsWith('density:')) {
      const value = line.slice(8).trim() as Density;
      if (!['light', 'medium', 'full'].includes(value)) throw new Error(`${fileName}:${lineNum}: invalid density "${value}" — expected light, medium, or full`);
      density = value;
      continue;
    }

    // Default logo asset ID
    if (line.startsWith('logo:')) {
      defaultLogo = line.slice(5).trim();
      continue;
    }

    // Photos a new page picks from
    if (line.startsWith('photo:')) {
      photos = line.slice(6).split(',').map(id => id.trim()).filter(Boolean);
      continue;
    }

    // Default video asset ID
    if (line.startsWith('video:')) {
      defaultVideo = line.slice(6).trim();
      continue;
    }

    // Illustrations a new page picks from
    if (line.startsWith('illustration:')) {
      illustrations = line.slice(13).split(',').map(id => id.trim()).filter(Boolean);
      continue;
    }

    // The scrim under this purpose's text: none, or a ground behind each paragraph or line
    if (line.startsWith('scrim:') && !raw.startsWith(' ')) {
      const value = line.slice(6).trim();
      if (value !== 'none' && value !== 'paragraph' && value !== 'line') throw new Error(`${fileName}:${lineNum}: invalid scrim "${value}" (expected none, paragraph or line; how dark the gradient gets is the brand's photo-look scrim)`);
      scrim = value;
      continue;
    }

    // Camera control
    if (line.startsWith('camera:')) {
      const value = line.slice(7).trim();
      camera = value !== 'false';
      if (value === 'front' || value === 'rear') cameraFacing = value;
      continue;
    }

    // Framing module: one of the brand's `framing NAME` blocks
    if (line.startsWith('framing:')) {
      framing = line.slice(8).trim() || undefined;
      continue;
    }

    // Goal: one of the identity's `goal NAME` blocks
    if (line.startsWith('goal:') && !raw.startsWith(' ')) {
      goal = line.slice(5).trim() || undefined;
      continue;
    }

    // Every page of this purpose speaks about a person, a group or a work
    const subject = /^(person|group|work):\s*(.*)$/.exec(line);
    if (subject && !raw.startsWith(' ')) {
      const [, key, value] = subject;
      if (value.trim() !== 'required') throw new Error(`${fileName}:${lineNum}: invalid ${key} "${value.trim()}" (expected required: every page names a .${key})`);
      if (key === 'person') person = 'required';
      else if (key === 'group') group = 'required';
      else work = 'required';
      continue;
    }

    // Photo/video analysis control
    if (line.startsWith('analyze:')) {
      analyze = line.slice(8).trim() !== 'false';
      continue;
    }

    // Background placeholder prompt: "bg-prompt: Mach dein Selfie"
    if (line.startsWith('bg-prompt:')) {
      bgPrompt = text.slice(10).trim().replace(/^["']|["']$/g, '');
      continue;
    }

    // Default icon: "defaultIcon: quote", "defaultIcon: phosphor:warning-circle duotone"
    if (line.startsWith('defaultIcon:') && !raw.startsWith(' ')) {
      defaultIcon = parseIconRef(line.slice(12), `${fileName}:${lineNum}`);
      continue;
    }

    // Backward compat: "icon: warning-circle" (deprecated — use defaultIcon:)
    if (line.startsWith('icon:') && !raw.startsWith(' ')) {
      warnings.push(`${fileName}:${lineNum}: deprecated "icon:" — use "defaultIcon:" instead`);
      defaultIcon = parseIconRef(line.slice(5), `${fileName}:${lineNum}`);
      continue;
    }

    // Slot start
    if (line.startsWith('slot ')) {
      closeBlocks(lineNum);
      const slotId = line.slice(5).trim();
      if (!isSlotIdShape(slotId)) throw new Error(`${fileName}:${lineNum}: invalid slot id "${slotId}" (lowercase letters, digits and hyphens, starting with a letter)`);
      if (isReservedSlotName(slotId)) throw new Error(`${fileName}:${lineNum}: "${slotId}" can't name a slot, the composition language reads it as a keyword`);
      currentSlot = { id: slotId as SlotId, samples: [], typography: {} as ParsedPurposeSlot['typography'] };
      slotLine = lineNum;
      slotLines.set(slotId, lineNum);
      continue;
    }

    // Lines of a bare `value:`: each 4-space line is one line of the fixed text
    if (inMultiLineValue && currentSlot) {
      if (raw.startsWith('    ')) {
        currentSlot.value = currentSlot.value ? `${currentSlot.value}\n${text}` : text;
        currentSlot.samples = [currentSlot.value];
        continue;
      }
      inMultiLineValue = false;
    }

    // Multi-line samples: continuation lines after a bare `samples:` line
    if (inMultiLineSamples && currentSlot) {
      const baseIndent = inMultiLineSamples === 'list' ? 6 : 4;
      const contIndent = baseIndent + 2;
      const isVariantLine = raw.length >= baseIndent && raw.slice(0, baseIndent) === ' '.repeat(baseIndent) && raw[baseIndent] === '-' && raw[baseIndent + 1] === ' ';
      const isContLine = raw.length > contIndent && raw.slice(0, contIndent) === ' '.repeat(contIndent) && raw[contIndent] !== '-';

      if (isVariantLine) {
        // "- text" starts a new sample variant
        const text = raw.slice(baseIndent + 2).trim();
        if (!text) throw new Error(`${fileName}:${lineNum}: empty sample variant`);
        currentSlot.samples!.push(text);
        continue;
      }
      if (isContLine && currentSlot.samples!.length > 0) {
        // Continuation line — append to the last sample variant with \n
        const text = raw.slice(contIndent).trim();
        if (!text) throw new Error(`${fileName}:${lineNum}: empty sample continuation line`);
        currentSlot.samples![currentSlot.samples!.length - 1] += '\n' + text;
        continue;
      }
      // Not a sample line — end multi-line mode and fall through
      inMultiLineSamples = false;
    }

    // 4-space indent: sub-block properties (override: or type: list)
    if (raw.startsWith('    ') && currentSlot && (inOverrideBlock || inListBlock)) {
      const prop = line;
      if (inOverrideBlock) {
        if (!currentSlot.typographyRef) throw new Error(`${fileName}:${lineNum}: "override:" block requires "typography:" on the slot`);
        if (!currentSlot.typographyOverrides) currentSlot.typographyOverrides = {};
        if (prop.startsWith('weight:')) {
          const n = parseInt(prop.slice(7).trim(), 10);
          if (isNaN(n) || n < 1 || n > 999) throw new Error(`${fileName}:${lineNum}: invalid weight "${prop.slice(7).trim()}"`);
          currentSlot.typographyOverrides.weight = n;
          continue;
        }
        if (prop.startsWith('size:')) {
          const n = parseFloat(prop.slice(5).trim());
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid size "${prop.slice(5).trim()}"`);
          currentSlot.typographyOverrides.size = n;
          continue;
        }
        if (prop.startsWith('lineHeight:')) {
          const n = parseLineHeight(prop.slice(11).replace(/\s+#.*$/, ''));
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid lineHeight "${prop.slice(11).trim()}"`);
          currentSlot.typographyOverrides.lineHeight = n;
          continue;
        }
        if (prop.startsWith('letterSpacing:')) {
          const n = parseFloat(prop.slice(14).trim());
          if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid letterSpacing "${prop.slice(14).trim()}"`);
          currentSlot.typographyOverrides.letterSpacing = n;
          continue;
        }
        if (prop.startsWith('opsz:')) {
          const n = parseFloat(prop.slice(5).trim());
          if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid opsz "${prop.slice(5).trim()}"`);
          currentSlot.typographyOverrides.opsz = n;
          continue;
        }
        if (prop === 'italic' || prop === 'italic: true') { currentSlot.typographyOverrides.italic = true; continue; }
        if (prop === 'italic: false') { currentSlot.typographyOverrides.italic = false; continue; }
        if (prop === 'uppercase' || prop === 'uppercase: true') { currentSlot.typographyOverrides.uppercase = true; continue; }
        if (prop === 'uppercase: false') { currentSlot.typographyOverrides.uppercase = false; continue; }
        if (prop === 'hyphenate' || prop === 'hyphenate: true') { currentSlot.typographyOverrides.hyphenate = true; continue; }
        if (prop === 'hyphenate: false') { currentSlot.typographyOverrides.hyphenate = false; continue; }
        if (prop === 'hyphenate: fit') { currentSlot.typographyOverrides.hyphenate = 'fit'; continue; }
        if (prop === 'autofit: none' || prop === 'autofit:none') {
          currentSlot.typographyOverrides.autofitMin = -1;
          currentSlot.typographyOverrides.autofitMax = -1;
          continue;
        }
        if (prop.startsWith('autofit-min:')) {
          const n = parseFloat(prop.slice(12).trim());
          if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid autofit-min "${prop.slice(12).trim()}"`);
          currentSlot.typographyOverrides.autofitMin = n;
          continue;
        }
        if (prop.startsWith('autofit-max:')) {
          const n = parseFloat(prop.slice(12).trim());
          if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid autofit-max "${prop.slice(12).trim()}"`);
          currentSlot.typographyOverrides.autofitMax = n;
          continue;
        }
        if (prop.startsWith('trim:')) {
          const raw = prop.slice(5).trim(), v = parseTextTrim(raw);
          if (!v) throw new Error(`${fileName}:${lineNum}: invalid trim "${raw}" — expected cap, side, cap side or none`);
          currentSlot.typographyOverrides.trim = v;
          continue;
        }
        if (prop.startsWith('wrap:')) {
          const v = prop.slice(5).trim();
          if (v !== 'balance' && v !== 'none') throw new Error(`${fileName}:${lineNum}: invalid wrap "${v}" — expected balance or none`);
          currentSlot.typographyOverrides.wrap = v;
          continue;
        }
        if (prop.startsWith('balance-shrink:')) {
          const v = prop.slice(15).trim();
          const n = parseBalanceShrink(v);
          if (n === undefined) throw new Error(`${fileName}:${lineNum}: invalid balance-shrink "${v}" — expected a percentage from 0% to 15%`);
          currentSlot.typographyOverrides.balanceShrink = n;
          continue;
        }
        if (prop.startsWith('textAlign:')) {
          const v = prop.slice(10).trim();
          if (v !== 'left' && v !== 'center' && v !== 'right' && v !== 'justify') {
            throw new Error(`${fileName}:${lineNum}: invalid textAlign "${v}" — expected left, center, right, or justify`);
          }
          currentSlot.typographyOverrides.textAlign = v;
          continue;
        }
        throw new Error(`${fileName}:${lineNum}: unknown override property "${prop}"`);
      }
      if (inListBlock) {
        if (prop.startsWith('maxItems:')) {
          const n = parseInt(prop.slice(9).trim(), 10);
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid maxItems "${prop.slice(9).trim()}"`);
          currentSlot.maxItems = n;
          continue;
        }
        if (prop.startsWith('maxLength:')) {
          const n = parseInt(prop.slice(10).trim(), 10);
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid maxLength "${prop.slice(10).trim()}"`);
          currentSlot.maxLength = n;
          continue;
        }
        if (prop.startsWith('samples:')) {
          legacySamplesLine ||= lineNum;
          const raw = prop.slice(8).trim();
          if (!raw) {
            // Bare `samples:` — enter multi-line mode
            currentSlot.samples = [];
            inMultiLineSamples = 'list';
            continue;
          }
          currentSlot.samples = raw.split('|').map(s => s.trim().replace(/\\n/g, '\n'));
          continue;
        }
        if (prop.startsWith('marker:')) {
          const m = prop.slice(7).trim();
          if (m !== 'none' && m !== 'counter' && m !== 'icon') throw new Error(`${fileName}:${lineNum}: invalid marker "${m}" — must be "none", "counter" or "icon"`);
          currentSlot.marker = m;
          continue;
        }
        if (prop.startsWith('defaultIcon:')) {
          currentSlot.defaultIcon = parseIconRef(prop.slice(12), `${fileName}:${lineNum}`);
          continue;
        }
        if (prop === 'icons: true' || prop === 'icons:true') {
          warnings.push(`${fileName}:${lineNum}: deprecated "icons: true" — use "marker: counter" or "marker: icon"`);
          currentSlot.marker = currentSlot.marker ?? 'counter';
          continue;
        }
        if (prop === 'icons: false' || prop === 'icons:false') {
          warnings.push(`${fileName}:${lineNum}: deprecated "icons: false" — use "marker: none"`);
          currentSlot.marker = currentSlot.marker ?? 'none';
          continue;
        }
        if (prop === 'iconOnly: true' || prop === 'iconOnly:true') { currentSlot.iconOnly = true; continue; }
        if (prop.startsWith('iconGap:')) {
          const n = parseFloat(prop.slice(8).trim());
          if (isNaN(n) || n < 0) throw new Error(`${fileName}:${lineNum}: invalid iconGap "${prop.slice(8).trim()}"`);
          currentSlot.iconGap = n;
          continue;
        }
        if (prop.startsWith('iconSize:')) {
          const n = parseFloat(prop.slice(9).trim());
          if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid iconSize "${prop.slice(9).trim()}"`);
          currentSlot.iconSize = n;
          continue;
        }
        if (prop.startsWith('itemGap:')) {
          const n = parseFloat(prop.slice(8).trim());
          if (isNaN(n) || n < 0) throw new Error(`${fileName}:${lineNum}: invalid itemGap "${prop.slice(8).trim()}"`);
          currentSlot.itemGap = n;
          continue;
        }
        if (prop.startsWith('direction:')) {
          const d = prop.slice(10).trim();
          if (d !== 'vertical' && d !== 'horizontal') throw new Error(`${fileName}:${lineNum}: invalid list direction "${d}" — must be "vertical" or "horizontal"`);
          currentSlot.listDirection = d;
          continue;
        }
        if (prop.startsWith('columns:')) {
          const n = Number(prop.slice(8).trim());
          if (!Number.isInteger(n) || n < 1 || n > 6) throw new Error(`${fileName}:${lineNum}: invalid columns "${prop.slice(8).trim()}" — must be 1 to 6`);
          currentSlot.listColumns = n;
          continue;
        }
        if (prop.startsWith('labels:')) {
          const l = prop.slice(7).trim();
          if (l !== 'none' && l !== 'above' && l !== 'below') throw new Error(`${fileName}:${lineNum}: invalid labels "${l}" — must be "none", "above" or "below"`);
          currentSlot.listLabels = l;
          continue;
        }
        if (prop.startsWith('labelSize:')) {
          const n = parseFloat(prop.slice(10).trim());
          if (isNaN(n) || n <= 0 || n > 1) throw new Error(`${fileName}:${lineNum}: invalid labelSize "${prop.slice(10).trim()}" — must be above 0 and at most 1`);
          currentSlot.labelSize = n;
          continue;
        }
        if (prop.startsWith('labelStep:')) {
          const n = parseFloat(prop.slice(10).trim());
          if (isNaN(n) || n <= 0 || n > 4) throw new Error(`${fileName}:${lineNum}: invalid labelStep "${prop.slice(10).trim()}" — must be above 0 and at most 4`);
          currentSlot.labelStep = n;
          continue;
        }
        if (prop.startsWith('divider:')) {
          const d = prop.slice(8).trim();
          if (d !== 'none' && d !== 'hairline') throw new Error(`${fileName}:${lineNum}: invalid list divider "${d}" — must be "none" or "hairline"`);
          currentSlot.listDivider = d;
          continue;
        }
        throw new Error(`${fileName}:${lineNum}: unknown list property "${prop}"`);
      }
    }

    // 2-space indent: slot properties (must be inside a slot block)
    if (raw.startsWith('  ') && currentSlot) {
      const prop = line;

      if (prop === 'override:') {
        if (!currentSlot.typographyRef) throw new Error(`${fileName}:${lineNum}: "override:" block requires "typography:" on the slot`);
        inOverrideBlock = true;
        inListBlock = false;
        continue;
      }
      if (prop.startsWith('type:')) {
        const t = prop.slice(5).trim();
        if (t !== 'text' && t !== 'list') throw new Error(`${fileName}:${lineNum}: invalid slot type "${t}" — must be "text" or "list"`);
        currentSlot.slotType = t;
        inListBlock = t === 'list';
        inOverrideBlock = false;
        continue;
      }
      // Any other 2-space line ends sub-blocks
      inOverrideBlock = false;
      inListBlock = false;
      inMultiLineSamples = false;

      if (prop.startsWith('label:')) {
        currentSlot.label = prop.slice(6).trim();
        continue;
      }
      if (prop.startsWith('value:')) {
        const val = prop.slice(6).trim();
        if (!val) {
          // Bare `value:`: the text follows on 4-space lines, one line each
          currentSlot.value = '';
          inMultiLineValue = true;
          continue;
        }
        currentSlot.value = val;
        // value implies a single-entry samples array for backward compat
        currentSlot.samples = [val];
        continue;
      }
      if (prop.startsWith('samples:')) {
        legacySamplesLine ||= lineNum;
        const raw = prop.slice(8).trim();
        if (!raw) {
          // Bare `samples:` — enter multi-line mode
          currentSlot.samples = [];
          inMultiLineSamples = 'slot';
          continue;
        }
        currentSlot.samples = raw.split('|').map(s => s.trim().replace(/\\n/g, '\n'));
        continue;
      }
      if (prop.startsWith('maxLength:')) {
        const n = parseInt(prop.slice(10).trim(), 10);
        if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid maxLength "${prop.slice(10).trim()}"`);
        currentSlot.maxLength = n;
        continue;
      }
      if (prop.startsWith('words:') || prop.startsWith('sentences:')) {
        const key = prop.startsWith('words:') ? 'words' : 'sentences';
        const v = prop.slice(key.length + 1).trim();
        const m = v.match(/^(\d+)(?:\.\.(\d+))?$/);
        const range = m ? { min: parseInt(m[1], 10), max: parseInt(m[2] ?? m[1], 10) } : null;
        if (!range || range.min <= 0 || range.max < range.min) throw new Error(`${fileName}:${lineNum}: invalid ${key} "${v}" — expected N or MIN..MAX`);
        currentSlot[key] = range;
        continue;
      }
      if (prop.startsWith('typography:')) {
        currentSlot.typographyRef = prop.slice(11).trim();
        continue;
      }
      if (prop.startsWith('color:')) {
        currentSlot.colorRef = prop.slice(6).trim();
        continue;
      }
      if (prop.startsWith('scrim:')) {
        const value = prop.slice(6).trim();
        if (value !== 'none' && value !== 'paragraph' && value !== 'line') throw new Error(`${fileName}:${lineNum}: invalid slot scrim "${value}" (expected none, paragraph or line)`);
        currentSlot.scrim = value;
        continue;
      }
      if (prop === 'editable' || prop === 'editable: true' || prop === 'editable:true') { currentSlot.editable = true; continue; }
      if (prop === 'editable: false' || prop === 'editable:false') { currentSlot.editable = false; continue; }
      if (prop === 'write-in: true') { currentSlot.writeIn = true; continue; }
      if (prop.startsWith('fit:')) {
        const v = prop.slice(4).trim();
        if (!/^[a-z0-9-]+$/.test(v)) throw new Error(`${fileName}:${lineNum}: invalid slot fit "${v}" — expected the name of a role`);
        currentSlot.fit = v;
        continue;
      }
      if (prop.startsWith('breaks:')) {
        const v = prop.slice(7).trim();
        if (v !== 'name' && v !== 'text') throw new Error(`${fileName}:${lineNum}: invalid slot breaks "${v}" — expected name or text`);
        currentSlot.breaks = v;
        continue;
      }
      if (prop.startsWith('font:')) {
        // "Die Grotesk 800" → family="Die Grotesk", weight=800  (legacy direct path)
        const value = prop.slice(5).trim();
        const lastSpace = value.lastIndexOf(' ');
        if (lastSpace === -1) throw new Error(`${fileName}:${lineNum}: font must be "FAMILY WEIGHT" (e.g. "Die Grotesk 800")`);
        const familyName = value.slice(0, lastSpace);
        const weight = parseInt(value.slice(lastSpace + 1), 10);
        if (isNaN(weight) || weight < 1 || weight > 999) throw new Error(`${fileName}:${lineNum}: invalid font weight "${value.slice(lastSpace + 1)}"`);
        currentSlot.typography!.fontFamily = resolveFontFamily(familyName);
        currentSlot.typography!.fontWeight = weight;
        continue;
      }
      if (prop.startsWith('size:')) {
        const n = parseFloat(prop.slice(5).trim());
        if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid size "${prop.slice(5).trim()}"`);
        currentSlot.typography!.fontSizeBase = n;
        continue;
      }
      if (prop.startsWith('align:')) {
        // Ignored — textAlign is a layout concern, defined in .composition files
        continue;
      }
      if (prop.startsWith('lineHeight:')) {
        const n = parseLineHeight(prop.slice(11).replace(/\s+#.*$/, ''));
        if (isNaN(n) || n <= 0) throw new Error(`${fileName}:${lineNum}: invalid lineHeight "${prop.slice(11).trim()}"`);
        currentSlot.typography!.lineHeight = n;
        continue;
      }
      if (prop.startsWith('letterSpacing:')) {
        const n = parseFloat(prop.slice(14).trim());
        if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid letterSpacing "${prop.slice(14).trim()}"`);
        currentSlot.typography!.letterSpacing = n;
        continue;
      }
      if (prop.startsWith('opsz:')) {
        const n = parseFloat(prop.slice(5).trim());
        if (isNaN(n)) throw new Error(`${fileName}:${lineNum}: invalid opsz "${prop.slice(5).trim()}"`);
        currentSlot.typography!.opticalSize = n;
        continue;
      }

      throw new Error(`${fileName}:${lineNum}: unknown slot property "${prop}"`);
    }

    // Unknown line
    throw new Error(`${fileName}:${lineNum}: unexpected "${line}"`);
  } });

  // Finalize last block
  closeBlocks(lines.length);

  // Backward compat: if no id: line but we have a first # line, use it as id
  if (!id) {
    if (firstHashText) {
      warnings.push(`${fileName}: deprecated — add "id: ${firstHashText}" line (first # line used as fallback id)`);
      id = firstHashText;
    } else {
      if (!failedKey('id')) report(`${fileName}: missing purpose id (add "id:" line)`);
    }
  }

  // Validate required fields
  if (!compositions && !failedKey('compositions')) report(`${fileName}: missing "compositions:" line`);
  // No slots: a page that carries no text, only its picture or video and what the composition places besides
  // (the logo). It needs no example, and takes none: an example fills slots.

  // Derive display name from id if not provided: capitalize first letter of each word
  if (!name) {
    name = id.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  // Finalize context from block lines (if any)
  if (contextLines.length > 0 && !context) {
    context = contextLines.join('\n').trim();
  }

  // An item's slots are slots of the purpose, each in one item at most
  for (const it of items) {
    for (const slotId of it.slots) {
      if (!slots.some(s => s.id === slotId)) throw new Error(`${fileName}:${it.line}: item "${it.id}" names slot "${slotId}", which the purpose does not declare`);
      const other = items.find(o => o !== it && o.slots.includes(slotId));
      if (other || it.slots.indexOf(slotId) !== it.slots.lastIndexOf(slotId)) throw new Error(`${fileName}:${it.line}: slot "${slotId}" stands in more than one item`);
    }
  }
  const parsedItems = items.map(({ line: _line, ...it }) => it);
  const parsedExamples = resolveExamples(examples, slots, slotLines, legacySamplesLine, fileName, warnings, parsedItems);

  return { id, name, description, preferredCompositions: compositions!, ...(use ? { use } : {}), slots, ...(parsedItems.length ? { items: parsedItems } : {}), density, palette, scope, context, voice, defaultLogo, photos, defaultVideo, illustrations, camera, cameraFacing, ...(scrim ? { scrim } : {}), framing, goal, ...(person ? { person } : {}), ...(group ? { group } : {}), ...(work ? { work } : {}), analyze, defaultIcon, bgPrompt, examples: parsedExamples, warnings };
}

/** Validate `example` blocks against the declared slots, or build examples from deprecated slot
 *  `samples:` (paired by position) when the file has none. Mixing both is an error. */
function resolveExamples(
  examples: (ParsedExample & { line: number; keyLines: Partial<Record<string, number>> })[],
  slots: ParsedPurposeSlot[],
  slotLines: Map<string, number>,
  legacySamplesLine: number,
  fileName: string,
  warnings: string[],
  items: ParsedPurposeItem[] = [],
): ParsedExample[] {
  const byId = new Map(slots.map(s => [s.id, s]));
  const itemOf = (slotId: SlotId) => items.find(it => it.slots.includes(slotId));
  // A credit is filled by the implementation (a data source, a photo credit), so no example has to.
  const contentSlots = slots.filter(s => !s.value && !s.iconOnly && !s.writeIn && s.id !== 'credit');

  if (examples.length > 0) {
    if (legacySamplesLine) report(`${fileName}:${legacySamplesLine}: slot "samples:" next to "example" blocks — move the texts into the examples`);
    for (const ex of examples) attempt(() => {
      const at = (key: string) => `${fileName}:${ex.keyLines[key] ?? ex.line}`;
      const filled = Object.keys(ex.texts) as SlotId[];
      if (filled.length === 0 && !ex.items?.length && !failedWithin(ex.line, ex.line + Object.keys(ex.keyLines).length + 1)) throw new Error(`${fileName}:${ex.line}: example without slot texts`);
      // An item's slots are written in its blocks, every other slot outside them
      for (const slotId of filled) {
        const item = itemOf(slotId);
        if (item) throw new Error(`${at(slotId)}: slot "${slotId}" belongs to item "${item.id}": write it in a "${item.id}" block`);
      }
      for (const entry of ex.items ?? []) {
        const item = items.find(it => it.id === entry.item);
        if (!item) throw new Error(`${fileName}:${ex.line}: example lists an item "${entry.item}", which the purpose does not declare${items.length ? ` (it has ${items.map(it => it.id).join(', ')})` : ''}`);
        for (const slotId of Object.keys(entry.texts) as SlotId[]) {
          if (!item.slots.includes(slotId)) throw new Error(`${fileName}:${ex.line}: item "${item.id}" has no slot "${slotId}" (its slots: ${item.slots.join(' ')})`);
        }
      }
      for (const [slotId, target] of [...filled.map(id => [id, ex.texts] as const), ...(ex.items ?? []).flatMap(e => (Object.keys(e.texts) as SlotId[]).map(id => [id, e.texts] as const))]) {
        const slot = byId.get(slotId);
        if (!slot) throw new Error(`${at(slotId)}: example fills slot "${slotId}", which the purpose does not declare`);
        if (slot.value) throw new Error(`${at(slotId)}: slot "${slotId}" has a fixed value and takes no example text`);
        // A list has items, not paragraphs: a blank line between two items is only spacing in the file
        if (slot.slotType === 'list') target[slotId] = target[slotId]!.replace(/\n{2,}/g, '\n');
        const text = target[slotId]!;
        if (text.split('\n').some(l => SAMPLE_WINDOW_MARKER.test(l))) throw new Error(`${at(slotId)}: window marker in example text — use "when:" on the example`);
        if (slot.slotType === 'list') {
          text.split('\n').forEach((item, i) => {
            const { icon } = parseListItem(item);
            if (icon && slot.marker !== 'icon') throw new Error(`${at(slotId)}: slot "${slotId}": item "${item}" names an icon, but the list has no "marker: icon"`);
            // In one column, a line without a label continues the item above; the first needs one
            const continues = i > 0 && !(slot.listColumns && slot.listColumns > 1);
            if ((slot.listLabels === 'above' || slot.listLabels === 'below') && !continues && !splitLabelledItem(item).label) throw new Error(`${at(slotId)}: slot "${slotId}": item "${item}" needs a label ("Label: value") for "labels: ${slot.listLabels}"`);
          });
        }
      }
    }, ex.line);
    for (const slot of contentSlots) {
      if (!examples.some(ex => ex.texts[slot.id] || ex.items?.some(e => e.texts[slot.id])) && !failedKey(slot.id)) report(`${fileName}: slot "${slot.id}" is filled by no example`, slotLines.get(slot.id));
    }
    return examples.map(({ line: _line, keyLines: _keyLines, ...ex }) => ex.items ? { ...ex, items: ex.items.map(({ item, texts }) => ({ item, texts })) } : ex);
  }

  for (const slot of contentSlots) {
    if (slot.samples.length === 0 && !failedKey('value') && !failedKey('example')) report(`${fileName}: slot "${slot.id}" has no text — add "example" blocks or a "value:"`, slotLines.get(slot.id));
  }
  if (!legacySamplesLine) return [];
  warnings.push(`${fileName}:${legacySamplesLine}: deprecated slot "samples:" — write whole pages as "example" blocks`);
  const sampled = slots.filter(s => !s.value && s.samples.length > 0);
  const count = Math.max(...sampled.map(s => s.samples.length));
  return Array.from({ length: count }, (_, i) => {
    const texts: Partial<Record<SlotId, string>> = {};
    let when: string | undefined;
    for (const slot of sampled) {
      const idx = i % slot.samples.length;
      texts[slot.id] = slot.samples[idx];
      when ??= slot.sampleWindows?.[idx];
    }
    return { texts, ...(when ? { when } : {}), legacy: true };
  });
}

// ── Cross-file checks ─────────────────────────────────────────────────────────

/** Checks a purpose against the brand's fact files. Returns problems as "file: message"; empty when it fits.
 *  `time`: the brand's `.time`, or `null` when it has none (then every example `when:` is unknown);
 *  undefined = not checked. `works`: the brand's `.work` files (empty = none); undefined = not checked. */
export function checkPurpose(purpose: Pick<ParsedPurpose, 'examples'>, facts: { time?: ParsedTime | null; works?: Pick<ParsedWork, 'id'>[] }, fileName: string): string[] {
  const problems: string[] = [];
  const names = facts.time ? timeEntryNames(facts.time) : [];
  purpose.examples.forEach((ex, i) => {
    if (facts.time !== undefined && ex.when && !names.includes(ex.when)) problems.push(`${fileName}: example ${i + 1}: when "${ex.when}" is not in the .time${facts.time ? '' : ' (the brand has no .time)'}`);
    if (facts.works && ex.work && !facts.works.some(w => w.id === ex.work)) problems.push(`${fileName}: example ${i + 1}: work "${ex.work}" does not exist`);
  });
  return problems;
}
