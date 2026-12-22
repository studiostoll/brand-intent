/**
 * Parser for .brand brand definition files.
 *
 * Line-based format, same conventions as .purpose / .composition / .format / .identity.
 * Strategic/narrative content belongs in the sibling `.identity` file — this parser
 * handles expression-layer primitives only (colors, typography, dividers, assets, badge styles).
 */

import type {
  BrandColorGroup,
  BrandColorEntry,
  ColorMode,
  PaletteStrategy,
  Adherence,
  AdherenceTolerances,
  ColorBounds,
  StateColors,
  GroupKey,
  NeutralRole,
  ColorRules,
  ColorFamilies,
  ColorFamily,
  FamilyColor,
  FamilyRole,
  FamilyOrder,
  FamilyBorrow,
  ToneClass,
  ThemePair,
  Tones,
  Levels,
  LevelSlot,
} from './types';
import {
  DEFAULT_COLOR_RULES,
  isHex6,
  contrastRatio,
  derivePairSlots,
  resolveTextColor,
  checkFamilyPair,
  toneAnchorsFrom,
  reachCoversAll,
  cycleMembers,
  LEVEL_SLOTS,
  levelRuleViolations,
} from './colorSystem';
import { parseIconSource, isIconId } from './icons';
import { NUMBER_MARK_DEFAULTS } from './numberMark';
import { timeEntryNames, type ParsedTime } from './timeParser';
import type { ParsedPerson } from './personParser';
import type { ParsedGroup } from './groupParser';
import type { ParsedWork } from './workParser';
import type { ParsedIconDef } from './icons';
import { attempt, failedKey, failedUnder, mute, problemCount, readLines, report } from './recover';

// ── Parsed type ────────────────────────────────────────────────────────────────

/** What a role of a kind of use stands for: one of the brand's typography styles, with what the role changes. */
export interface ParsedRole extends TypographyExtras {
  style: string;
  font?: string;
  weight?: number;
  letterSpacing?: number;
  /** Fits the text between two heights, in x: [min, max]. */
  autofit?: [number, number];
  /** Line height of the role, as the style's `lineHeight`. */
  lineHeight?: number;
}

export interface ParsedBrand {
  id: string;
  name: string;
  language: string;
  locale: string;
  /** `unbroken: A, B`: names and words no line ever breaks, with or without a hyphen. Each word of an entry on its own. */
  unbroken?: string[];
  /** Named font primitives: name → font definition. First entry is the brand default. */
  fonts?: Record<string, ParsedFontDef>;
  /** Core brand color primitives: name → hex (e.g. primary, secondary, accent1, accent2, white).
   *  Always present when any colors are declared — grouped-syntax brands get a flat projection
   *  generated from all entries, so legacy consumers keep working unchanged. */
  brandColors?: Record<string, string>;
  /** Structured print specs per brand color: name → {pantone?, hks?, cmyk?} */
  brandColorPrint?: Record<string, BrandColorPrintSpec>;
  /** Grouped-syntax representation (v0.8.0+). Present only when the `brand-colors` block uses the grouped form. */
  colorGroups?: BrandColorGroup[];
  /** Per-brand fixed state colors (problem/warning/success/info/inactive). */
  stateColors?: StateColors;
  /** Bounds for guided derivation (luminance + saturation floor). */
  colorBounds?: ColorBounds;
  /** Color resolution mode. Defaults behave as `static` when absent. */
  colorMode?: ColorMode;
  /** Palette strategy default for Path A (guided shuffle). Optional. */
  colorStrategy?: PaletteStrategy;
  /** Adherence level for guided derivation. Optional — engine-side default per level. */
  colorAdherence?: Adherence;
  /** Per-brand tolerance overrides for the declared adherence level. */
  colorAdherenceOverrides?: AdherenceTolerances;
  /** Contrast + tone rules (`color-rules` block). Absent when not declared. */
  colorRules?: ColorRules;
  /** Declared tone ladders (`tones` block). Referenced as `$name.step`. */
  tones?: Tones;
  /** Resolved `levels`: every family × level with all slots. Requires `color-families`. */
  levels?: Levels;
  /** Color families (`color-families` block): ordered sets with roles, reach config and checked pairs. */
  colorFamilies?: ColorFamilies;
  /** Ground / figure / text for every pair theme (authored `ground:`/`figure:` themes and emitted family pairs). */
  themePairs?: Record<string, ThemePair>;
  /** The `combine:` lines: in each, a theme's ground may take another's text colors where the pair reads well enough (`combinations`, `combinedThemeSlots`). */
  combine?: string[][];
  /** The backgrounds under the page (`background NAME` blocks), in declared order. */
  backgrounds?: ParsedBackgroundDef[];
  /** The finishes over the page (`finish NAME` blocks), in declared order. */
  finishes?: ParsedFinishDef[];
  /** Non-fatal color findings: rule violations, rejected family pairs, reach config hints. */
  colorWarnings?: string[];
  /** Non-fatal findings outside colour: blocks that moved to another file and are ignored here. */
  warnings?: string[];
  /** Inline themes: theme name → slot name → resolved hex color */
  themes?: Record<string, Record<string, string>>;
  /** Print annotations from inline # comments: slot name → annotation text */
  themeDescriptions?: Record<string, string>;
  /** Spacing scale */
  spacing?: { unit: string; xs: number; s: number; m: number; l: number; xl: number; '2xl'?: number; '3xl'?: number };
  /** Divider style definitions: name → divider config */
  dividers?: Record<string, ParsedDividerDef>;
  /** Roles by kind of use (`roles <kind>`): kind → role → the style it stands for, with overrides */
  roles?: Record<string, Record<string, ParsedRole>>;
  /** A kind of use's own x (`x: short/24` in `roles <kind>`): kind → the share of the short side. The kind's sizes in x
   *  (its styles' `cap:`, its autofit heights, the spacers, the logo) are counted in it; a kind without one takes the
   *  `print` block's. The x says how far the piece is read from. */
  rolesX?: Record<string, number>;
  /** A kind of use's own logo height (`logo-height: 3x` in `roles <kind>`): kind → a count of the kind's x, in place of
   *  the `print` block's `logo-height:` for pieces of that kind. */
  rolesLogoHeight?: Record<string, number>;
  /** A kind of use's letter spacing (`letter-spacing: 0.07em` in `roles <kind>`): kind → em, for every line of the kind
   *  set in the primary face; a role whose face is another of the brand's fonts keeps its own. */
  rolesLetterSpacing?: Record<string, number>;
  /** A kind of use's spacing tokens (`spacing <kind>`): kind → token (`xs`, `s`, `m`, `l`, `xl` …) → a step of the
   *  kind's x (`m: 0.75x` → 0.75). The tokens are the names the compositions use for gaps and dividers. */
  spacingByKind?: Record<string, Record<string, number>>;
  /** Lab: a `roles KIND` or `spacing KIND` block that is refused is left out of `roles` / `spacingByKind` and named here with its line and message; the rest of the file reads as it is. */
  kindProblems?: Array<{ block: 'roles' | 'spacing'; kind: string; line: number; message: string }>;
  /** Named typography styles: name → style definition */
  typographies?: Record<string, ParsedTypographyDef>;
  /** Brand-declared assets: curated logos, photos, videos, illustrations with labels and metadata */
  assets?: { logos?: ParsedAssetDef[]; photos?: ParsedAssetDef[]; videos?: ParsedAssetDef[]; illustrations?: ParsedAssetDef[] };
  /** Label badge style — padding (top/right/bottom/left in cqmin) and corner radius (cqmin) */
  label?: ParsedBadgeStyle;
  /** CTA pill style — padding (top/right/bottom/left in cqmin) and corner radius (cqmin, or 999 for full pill) */
  cta?: ParsedBadgeStyle;
  /** The look of a number in a circle, `((1))` in a slot's text (`number-mark:` block). Absent when not declared: the
   *  defaults (`NUMBER_MARK_DEFAULTS`) and the body face. */
  numberMark?: ParsedNumberMarkDef;
  /** Brand icon set (`icons` block), in declaration order. Absent → the brand has no set. */
  icons?: ParsedIconDef[];
  /** List counter component (`counter` block). */
  counter?: ParsedCounterDef;
  /** Photo framing modules (`framing NAME` blocks), in declaration order. Absent → no camera guides. */
  framings?: ParsedFramingDef[];
  /** Camera defaults (`camera` block). Absent → rear camera, no grid. */
  camera?: ParsedCameraDef;
  /** Photo treatment (`photo-look` block). Absent → photos stay as taken. */
  photoLook?: ParsedPhotoLookDef;
  /** Where the brand is (`location` block). Sky and weather story variables need it. */
  location?: ParsedLocationDef;
  /** The brand's measures for print (`print` block). Absent → the brand sets no print measures. */
  print?: ParsedPrintDef;
}

/** The `print` block. Every measure is a count of x, the unit: the sheet's short side divided by `unit`. */
export interface ParsedPrintDef {
  /** The divisor of the unit (`x: short/30` → 30). Absent → the block names no unit and no measure. */
  unit?: number;
  /** The margin on all four sides, in x. */
  margin?: number;
  /** The least the margin may be, in mm (`margin: max(2x, 6mm)`): on a small sheet x is small, the margin not. */
  marginMinMm?: number;
  /** The distance between two columns, in x. */
  gutter?: number;
  /** Id of the logo printed matter carries (a `logo NAME` block). */
  logo?: string;
  /** The logo's height, in x. */
  logoHeight?: number;
  /** The room every mark keeps free around it, in x. */
  clearSpace?: number;
  /** The distances a layout may use, in x, ascending. */
  spacers?: number[];
  /** The distances a layout may use on a format with a line grid, in lines, ascending (`lines: 1l, 2l, 4l`). */
  lines?: number[];
}

export type PhotoLookKey = 'saturation' | 'contrast' | 'warmth' | 'fade' | 'mono' | 'duotone';

export interface ParsedPhotoLookDef {
  /** -100..100, 0 = unchanged. */
  saturation: number;
  /** -100..100, 0 = unchanged. */
  contrast: number;
  /** -100 (cool) .. 100 (warm), 0 = unchanged. */
  warmth: number;
  /** Lifted black point, 0..100. */
  fade: number;
  /** Grayscale (monochrome). */
  mono: boolean;
  /** Map luminance onto two colors (resolved hex), shadows → highlights. Excludes `mono`. */
  duotone?: { shadow: string; highlight: string };
  /** Keys the person cannot change. All others are starting values. */
  fixed: PhotoLookKey[];
  /** Darkest a gradient under light text on a photo may get, 0..100 (%). Absent → no scrim. */
  scrim?: number;
  /** Paragraph and line scrim: space between the text and the edge of its ground, top/right/bottom/left in cqmin. */
  scrimPadding?: [number, number, number, number];
  /** Paragraph and line scrim: space between two grounds, in cqmin. */
  scrimGap?: number;
  /** Paragraph and line scrim: what the ground takes. Absent = `figure`: the theme's figure (logo colour), the text
   *  on it the background. `background`: the theme's background, the text its text colour. */
  scrimGround?: 'background' | 'figure';
  /** Paragraph and line scrim: opacity of the ground, 1..100 (%). Absent = 100 (opaque). */
  scrimOpacity?: number;
}

export interface ParsedCameraDef {
  /** Which camera opens first. */
  facing: 'front' | 'rear';
  /** Viewfinder grid as rows × columns of cells. Absent → no grid. */
  grid?: { rows: number; cols: number };
}

export interface ParsedLocationDef {
  /** Place name, as people say it. */
  name: string;
  /** Decimal degrees, north positive. */
  latitude: number;
  /** Decimal degrees, east positive. */
  longitude: number;
}

/** A background: the layer under the page, above the theme's plain `background` colour and below photos. */
export interface ParsedBackgroundDef {
  id: string;
  /** Display name. Defaults to the id. */
  label: string;
  kind: 'gradient' | 'pattern';
  /** The themes it lies under by default. Absent (patterns only): it fits every theme and is picked, never laid by default. */
  themes?: string[];
  /** Gradient: the image, relative to the brand folder. A gradient has one of `src`, `points` or `mesh`. */
  src?: string;
  /** Gradient drawn from colour points (`points` sub-block): each point's colour weighs most at its place and
   *  less with distance, as a bell of width `size`. Places and sizes in % of the square sheet. */
  points?: GradientPoint[];
  /** Gradient drawn from a mesh (`mesh` sub-block): rows of colours, top to bottom, on an even grid from edge to
   *  edge of the square sheet; the surface passes through every colour and runs smoothly between them. */
  mesh?: string[][];
  /** Gradient from points or a mesh: the side of its square sheet, in canvas px. */
  size?: number;
  /** How the gradient moves. Absent: it stands still. */
  motion?: GradientMotion;
  /** Pattern: the generator id, provided by the implementation (e.g. `ripples`, `swell`, `wind`). */
  generator?: string;
  /** Pattern: its one colour is a shade (darker) or a tint (lighter) of the ground. */
  tone?: 'shade' | 'tint';
}

/** A colour point of a generated gradient: `#RRGGBB at X% Y% size S%`. */
export interface GradientPoint {
  color: string;
  /** % of the sheet, may lie outside 0–100 */
  x: number;
  y: number;
  /** Width of the point's bell, % of the sheet */
  size: number;
}

/** `motion: drift 24s`: the gradient flows slowly (points wander around their places; a mesh or an image is
 *  gently warped) and is back after one period. */
export interface GradientMotion {
  kind: 'drift';
  /** Seconds for one round; the movement loops without a seam. */
  period: number;
}

/** How a finish meets what lies under it. The four modes CSS and PDF both have. */
/** The blend modes a browser (`mix-blend-mode`) and a PDF (the transparency model's blend modes) both have. */
export const FINISH_BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'] as const;
export type FinishBlend = typeof FINISH_BLENDS[number];

/** A finish: the surface over the whole page (ground, photos, text, logo), on screen and in print. */
export interface ParsedFinishDef {
  id: string;
  /** Display name. Defaults to the id. */
  label: string;
  kind: 'grain' | 'image';
  /** The themes whose pages it lies on. Absent: every page. */
  themes?: string[];
  /** Default `overlay`. */
  blend: FinishBlend;
  /** 0–100 (%). Default 100. */
  opacity: number;
  /** Grain: share of the surface that carries a grain, 1–100 (%). */
  amount?: number;
  /** Grain: size of one grain, in cqmin (% of the canvas's shorter side). */
  size?: number;
  /** Image: the texture, relative to the brand folder. */
  src?: string;
  /** Image: repeated (`tile`) or stretched over the page (`cover`). */
  fit?: 'tile' | 'cover';
  /** Image, tile: width of one tile, in cqmin. Absent where `scalePx` is set. */
  scale?: number;
  /** Image, tile: width of one tile in pixels of the format's output (`scale: 475px`), instead of `scale`. */
  scalePx?: number;
}

export interface ParsedFramingDef {
  id: string;
  /** Display name. Defaults to the id. */
  label: string;
  /** Horizon position as % of image height, measured from the top. null → no horizon (close-ups). */
  horizon: number | null;
  /** The photographic task, one line. */
  description?: string;
  /** What a text adds to a photo in this framing, one line. */
  caption?: string;
  /** Identity goal ids this framing serves. */
  goals?: string[];
}

export type CounterFormat = '1' | '01' | '1.' | '(1)' | 'i';
export type CounterShape = 'none' | 'circle' | 'square' | 'pill';

export interface ParsedCounterDef {
  /** Number format: 1 | 01 | 1. | (1) | i (lowercase roman). */
  format: CounterFormat;
  /** Typography style for the digits. Absent → the list item's typography. */
  typography?: string;
  /** Background shape, coloured with the theme's counter-bg / counter-fg. */
  shape: CounterShape;
  /** Counter height in em, relative to the list item text. */
  size: number;
  /** Inner padding in em. */
  padding: number;
}

export interface ParsedAssetDef {
  id: string;
  label: string;
  src: string;
  aspectRatio?: number;
  scale?: number;
  lottieSrc?: string;
  animated?: boolean;
  loop?: boolean;
  /** Path to a glTF/GLB 3D model. When present, the asset renders as a live 3D object; `src` remains the 2D fallback. */
  gltfSrc?: string;
  /** Procedural generator id (e.g. "mobius", "spiral", "ribbon"). Renders as live geometry; `src` is the 2D fallback. */
  generator?: string;
  /** Default parameters for the procedural generator, keyed by param name. Declared via the indented `generator-params` sub-block. */
  generatorParams?: Record<string, number>;
  /** Logos only: artwork per horizontal placement, declared via `align-left` / `align-center` / `align-right`
   *  sub-blocks. Consumers render the variant matching where the logo sits, else the base `src`. */
  alignVariants?: Partial<Record<LogoAlign, { src: string; aspectRatio?: number }>>;
  /** Library section: the subfolder the file sits in (`media/photos/Tasting/x.jpg` → "Tasting"), exactly as named.
   *  Absent for a file directly in its top folder. Consumers list each section after the assets without one.
   *  Since v0.46; before, a `section:` key. Photos and videos get it from `photoLibrary` and `videoLibrary`. */
  section?: string;
  /** Photos and videos: the second folder level (`media/photos/Releases/Nachtfahrt/x.jpg` → section "Releases",
   *  subsection "Nachtfahrt"). Set by `photoLibrary` and `videoLibrary`. */
  subsection?: string;
  /** Photos only: name of the `.time` entry the photo fits (`when:`): a window or a season.
   *  Absent → all year. `checkBrand` checks it against the `.time`. */
  when?: string;
  /** Photos only: the framing module the photo was taken in. */
  framing?: string;
  /** Photos only: where the photo was taken. */
  place?: string;
  /** Photos only: id of the `.person` shown. `checkBrand` checks it against the people. */
  person?: string;
  /** Photos only: id of the `.group` shown. `checkBrand` checks it against the groups. */
  group?: string;
  /** Photos only: id of the `.work` shown. `checkBrand` checks it against the works. */
  work?: string;
  /** Photos only: date taken, YYYY-MM-DD. */
  taken?: string;
  /** Photos only: the main subject (`focus: X% Y%`, 0–100 from top left). `null` = `focus: none`
   *  (no subject). Absent → not declared. */
  focus?: { x: number; y: number } | null;
  /** Photos only: height of the horizon line (`horizon: N%`, 0–100 from top; the mean height when tilted).
   *  `null` = `horizon: none` (no horizon visible). Absent → not declared. */
  horizon?: number | null;
}

export type LogoAlign = 'left' | 'center' | 'right';

export interface ParsedNumberMarkDef {
  /** The digits' face: a key of a `font` block. Absent: the body face. */
  font?: string;
  weight: number;
  /** The circle's diameter, in em of the surrounding type. */
  diameter: number;
  /** The digits' size, in em of the surrounding type. */
  digit: number;
}

export interface ParsedBadgeStyle {
  /** Padding in cqmin: [top, right, bottom, left] */
  padding: [number, number, number, number];
  /** Corner radius in cqmin. Use 999 for a full pill. */
  radius: number;
}

export interface ParsedFontDef {
  /** Display name, e.g. "Matter", "system-ui", "Inter" */
  name: string;
  /** CSS fallback stack, e.g. "sans-serif", "serif" */
  fallback: string;
  /** Font source: 'local' (bundled in public/fonts/), 'system' (no @font-face), 'google' (future) */
  source: 'local' | 'system' | 'google';
  /** Variable font filename, relative to the brand's fonts/ directory. Used by preview where weight interpolation matters. */
  variable?: string;
  /** Variable italic font filename, when the family ships separate Roman/Italic variable files. */
  variableItalic?: string;
  /**
   * Static font instances, keyed by `{weight}` or `{weight}i` (italic).
   * E.g. `{ "400": "Pangea-Regular.ttf", "400i": "Pangea-Italic.ttf", "600": "Pangea-SemiBold.ttf" }`.
   * Required for export pipelines (Chromium PDF, print) that cannot embed variable or WOFF2 fonts.
   * Filenames are relative to the brand's `fonts/` directory and may contain subdirectories.
   */
  static?: Record<string, string>;
}

export interface BrandColorPrintSpec {
  /** PANTONE color name, e.g. "286 C" */
  pantone?: string;
  /** HKS color name, e.g. "44 K" */
  hks?: string;
  /** CMYK values as "C/M/Y/K" string, e.g. "97/80/0/31" */
  cmyk?: string;
}

export interface ParsedTypographyDef {
  /** Font key referencing a named font block (e.g. "mono"). Defaults to the brand primary font. */
  font?: string;
  weight: number;
  size: number;
  opsz?: number;
  lineHeight: number;
  letterSpacing?: number;
  italic?: boolean;
  uppercase?: boolean;
  /** The figures the text is set in: `tabular`, all as wide as each other, or `proportional`. Absent: the font's own. */
  figures?: TextFigures;
  /** Weight to use for **strong** inline markup. If absent, strong renders as normal. */
  strong?: number;
  /** Autofit minimum font size in cqmin. If absent, autofit is disabled (fixed size). */
  autofitMin?: number;
  /** Autofit maximum font size in cqmin. If absent, autofit is disabled (fixed size). */
  autofitMax?: number;
  /** Height of the capitals in print, in x (`cap: 2x`), the unit of the `print` block. Absent → the style has no print size. */
  cap?: number;
  /** The style's name where the brand's scale is shown (`label: Headline 1`). Absent → its id. */
  label?: string;
  /** The group of the scale the style stands in (`group: Erzählen`); styles of one group share it, groups in the order they first appear. */
  group?: string;
  /** `cap`: the text box runs from the first line's cap height to the last line's baseline. `side`: each line stands
   *  with its ink on the edge it is aligned to, without its outer glyph's side bearing. `cap side`: both. Absent: `none`. */
  trim?: TextTrim;
  /** `balance`: a paragraph's lines are of even length, in as few lines as it takes anyway. Absent: `none`, each line is filled. */
  wrap?: TextWrap;
  /** With `wrap: balance` and autofit: how much smaller, in percent, the text may be set to save a line. Absent: 0. */
  balanceShrink?: number;
}

/** A line height: a multiplier (`1.1`) or a percentage (`110%`), the same value. NaN when it is neither. */
export function parseLineHeight(value: string): number {
  const m = value.trim().match(/^(\d+(?:\.\d+)?)(%?)$/);
  return m ? (m[2] ? parseFloat(m[1]) / 100 : parseFloat(m[1])) : NaN;
}

/** How a text is trimmed: `cap` its box to cap height and baseline, `side` its lines to their ink on the alignment
 *  edge, `cap side` both, `none` not at all. */
export type TextTrim = 'cap' | 'side' | 'cap side' | 'none';
export const TEXT_TRIMS: readonly TextTrim[] = ['cap', 'side', 'cap side', 'none'];
/** A `trim:` value with its spaces evened out; undefined for a value the language doesn't have. */
export function parseTextTrim(value: string): TextTrim | undefined {
  const v = value.trim().replace(/\s+/g, ' ');
  return (TEXT_TRIMS as readonly string[]).includes(v) ? v as TextTrim : undefined;
}

/** How a paragraph breaks into lines: `balance` evens their lengths, `none` fills each line. */
export type TextWrap = 'balance' | 'none';
export const TEXT_WRAPS: readonly TextWrap[] = ['balance', 'none'];

/** Which figures a text is set in. */
export type TextFigures = 'tabular' | 'proportional';
export const TEXT_FIGURES: readonly TextFigures[] = ['tabular', 'proportional'];

/** `balance-shrink:` as a number of percent, 0 to 15; undefined for any other value. */
export function parseBalanceShrink(value: string): number | undefined {
  const m = /^(\d+(?:\.\d+)?)%$/.exec(value);
  const n = m ? Number(m[1]) : NaN;
  return n <= 15 ? n : undefined;
}

/** The typography keys a style and a role both take, with the type they fill in. One reading for both. */
export type TypographyExtras = Partial<Pick<ParsedTypographyDef, 'opsz' | 'italic' | 'uppercase' | 'figures' | 'strong' | 'cap' | 'trim' | 'wrap' | 'balanceShrink'>>;
export const TYPOGRAPHY_EXTRA_KEYS = ['opsz', 'italic', 'uppercase', 'figures', 'strong', 'cap', 'trim', 'wrap', 'balance-shrink', 'lineHeight'] as const;

/** Refuses a value a typography key does not take; `where` names the style or role for the message. */
export function checkTypographyKey(key: string, value: string, where: string): void {
  if (key === 'trim' && !parseTextTrim(value)) throw new Error(`${where} trim: must be cap, side, cap side or none, got "${value}"`);
  if (key === 'wrap' && !(TEXT_WRAPS as readonly string[]).includes(value)) throw new Error(`${where} wrap: must be balance or none, got "${value}"`);
  if (key === 'balance-shrink' && parseBalanceShrink(value) === undefined) throw new Error(`${where} balance-shrink: must be a percentage from 0% to 15%, got "${value}"`);
  if (key === 'figures' && !(TEXT_FIGURES as readonly string[]).includes(value)) throw new Error(`${where} figures: must be tabular or proportional, got "${value}"`);
  if (key === 'cap') {
    const m = value.match(/^(\d+(?:\.\d+)?)x$/);
    if (!m || parseFloat(m[1]) <= 0) throw new Error(`${where}: cap is the height of the capitals in x (e.g. "2x"), got "${value}"`);
  }
  if (key === 'lineHeight' && isNaN(parseLineHeight(value))) throw new Error(`${where} lineHeight: must be a number or a percentage, got "${value}"`);
}

/** What the raw keys of a style (or of a role) say beyond weight, size and line height. */
export function typographyExtras(raw: Record<string, string>): TypographyExtras {
  const def: TypographyExtras = {};
  if (raw['opsz'] !== undefined) def.opsz = parseFloat(raw['opsz']);
  if (raw['italic'] === 'true' || raw['italic'] === '') def.italic = true;
  if (raw['uppercase'] === 'true' || raw['uppercase'] === '') def.uppercase = true;
  if (raw['figures'] !== undefined) def.figures = raw['figures'] as TextFigures;
  if (raw['strong'] !== undefined) def.strong = parseInt(raw['strong'], 10);
  if (raw['cap'] !== undefined) def.cap = parseFloat(raw['cap']);
  const trim = parseTextTrim(raw['trim'] ?? '');
  if (trim && trim !== 'none') def.trim = trim;
  if (raw['wrap'] === 'balance') def.wrap = 'balance';
  const balanceShrink = parseBalanceShrink(raw['balance-shrink'] ?? '');
  if (balanceShrink) def.balanceShrink = balanceShrink;
  return def;
}

export interface ParsedDividerDef {
  /** Line thickness in cqmin */
  thickness: number;
  /** Line width — percentage string (e.g. '15%') or '100%' */
  width: string;
  /** Spacing token name applied above and below the divider (xs | s | m | l | xl) */
  spacing: string;
  /** Horizontal alignment of a partial-width divider (default: 'left') */
  align: 'left' | 'center' | 'right';
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const GROUP_KEYWORDS = new Set<string>(['primary', 'secondary', 'accent', 'neutral']);
const NEUTRAL_ROLES = new Set<NeutralRole>(['light', 'subtle', 'mid', 'muted', 'dark']);
const STATE_KEYS = new Set<string>(['problem', 'warning', 'success', 'info', 'inactive']);
const VALID_COLOR_MODES = new Set<ColorMode>(['static', 'dynamic', 'guided', 'brand']);
const VALID_STRATEGIES = new Set<PaletteStrategy>(['monochrome', 'duotone', 'tricolor', 'spectrum']);
const VALID_ADHERENCES = new Set<Adherence>(['strict', 'on-brand', 'flexible']);
const TONE_CLASSES = new Set<ToneClass>(['light', 'mid', 'dark']);
const FAMILY_ROLES = new Set<FamilyRole>(['core', 'accent', 'contrast']);

const FAMILY_ORDERS = new Set<FamilyOrder>(['cycle', 'sequence']);
const FAMILY_BORROWS = new Set<FamilyBorrow>(['previous', 'next', 'both', 'none']);
const PAIR_KEYS = ['ground', 'figure', 'text'] as const;

/** Flat-projection key for a display name: lowercased, spaces → hyphens. */
function colorKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-');
}

/**
 * Expand a 3-digit hex to 6-digit. Pass-through for 6 or 8-digit.
 * Returns null for invalid input.
 */
function normalizeHex(hex: string): string | null {
  const m = hex.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (!m) return null;
  const body = m[1];
  if (body.length === 3) {
    return '#' + body.split('').map(c => c + c).join('').toUpperCase();
  }
  return '#' + body.toUpperCase();
}

/** Parse a 6-digit hex into [r, g, b]. Input must be normalised to 6 digits. */
function hexToRgb(hex6: string): [number, number, number] {
  const body = hex6.slice(1);
  return [
    parseInt(body.slice(0, 2), 16),
    parseInt(body.slice(2, 4), 16),
    parseInt(body.slice(4, 6), 16),
  ];
}

/**
 * Look up a color reference name (without `$`): a brand color, or `name.step` for a declared tone.
 * Returns the raw stored value, undefined when unknown.
 */
function lookupColorRef(
  refName: string,
  brandColors: Record<string, string>,
  tones?: Record<string, Record<number, string>>,
): string | undefined {
  if (brandColors[refName]) return brandColors[refName];
  const m = refName.match(/^(.+)\.(\d+)$/);
  return m ? tones?.[m[1]]?.[Number(m[2])] : undefined;
}

/**
 * Resolve a theme-slot value string to a final CSS color.
 *
 * Supports: `$ref`, `$ref.step`, `$ref NN%`, `#HEX`, `#HEX NN%`, raw rgba(...) pass-through.
 * Throws on malformed alpha or unresolved `$ref`.
 */
function resolveThemeSlotValue(
  raw: string,
  brandColors: Record<string, string>,
  fileName: string,
  slot: string,
  tones?: Record<string, Record<number, string>>,
): string {
  const value = raw.trim();

  // Legacy rgba(...) literal — pass through unchanged.
  if (/^rgba?\s*\(/i.test(value)) return value;

  // Detect an alpha suffix: "<base> NN%" (one or more spaces, numeric, trailing %).
  // If the line contains a % but the shape doesn't match, it's malformed.
  let base = value;
  let alpha: number | null = null;
  const alphaMatch = value.match(/^(\S+)\s+([0-9]+(?:\.[0-9]+)?)%$/);
  if (alphaMatch) {
    base = alphaMatch[1];
    alpha = parseFloat(alphaMatch[2]);
    if (alpha < 0 || alpha > 100) {
      throw new Error(
        `${fileName}: theme slot "${slot}" alpha must be between 0 and 100, got ${alpha}`,
      );
    }
  } else if (value.includes('%')) {
    throw new Error(
      `${fileName}: theme slot "${slot}" alpha syntax is "<value> NN%" with a single space, got "${value}"`,
    );
  }

  // Resolve base to a hex string.
  let hex: string | null = null;
  if (base.startsWith('$')) {
    const refName = base.slice(1);
    const resolved = lookupColorRef(refName, brandColors, tones);
    if (!resolved) {
      throw new Error(
        `${fileName}: theme slot "${slot}" references unknown brand color "$${refName}"`,
      );
    }
    hex = normalizeHex(resolved);
    if (!hex) {
      throw new Error(
        `${fileName}: theme slot "${slot}" base "$${refName}" resolves to "${resolved}", which is not a valid hex color`,
      );
    }
  } else {
    hex = normalizeHex(base);
    if (!hex) {
      // Not a hex, not a $ref — but it might be a bare keyword like "currentColor" or
      // a semantic slot name used for dividers historically. Pass through only when
      // no alpha was requested; with alpha, the base must be concrete.
      if (alpha !== null) {
        throw new Error(
          `${fileName}: theme slot "${slot}" base "${base}" must be "$ref" or "#HEX" when using alpha`,
        );
      }
      return value;
    }
  }

  // No alpha → solid hex.
  if (alpha === null) return hex;

  // 100% alpha → emit solid hex (keep output clean).
  if (alpha === 100) return hex;

  const [r, g, b] = hexToRgb(hex);
  // Drop trailing zeros for cleanliness: 0.7 not 0.70, 0.5 not 0.50.
  const a = Number((alpha / 100).toFixed(4)).toString();
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** One entry of a list: what it parses to, or nothing when it failed while collecting. */
function each<T>(line: number, parse: () => T): T[] {
  let out: T[] = [];
  attempt(() => { out = [parse()]; }, line);
  return out;
}

const muteUnknownColors = () => mute(/unknown brand color|unknown color|unknown theme|not a known|is not a brand color|is not set \(level|requires at least one theme|is not one of the family/);

// ── Parser ─────────────────────────────────────────────────────────────────────

export function parseBrandFile(content: string, fileName: string): ParsedBrand {
  const lines = content.split('\n');

  /** `slot: value` inside a level (defaults or family override); slot must be a level slot. */
  const parseSlotLine = (trimmed: string, lineNum: number, where: string) => {
    const colonIdx = trimmed.indexOf(':');
    const slot = colonIdx !== -1 ? trimmed.slice(0, colonIdx).trim() : '';
    if (!(LEVEL_SLOTS as readonly string[]).includes(slot)) {
      throw new Error(`${fileName}:${lineNum}: ${where}: unknown slot "${slot || trimmed}" (slots: ${LEVEL_SLOTS.join(', ')})`);
    }
    const value = trimmed.slice(colonIdx + 1).replace(/\s+#\s.*$/, '').trim();
    if (!value) throw new Error(`${fileName}:${lineNum}: ${where}: slot "${slot}" has no value`);
    return { slot, value, line: lineNum };
  };

  const result: Partial<ParsedBrand> = {};

  type ActiveBlock = 'none' | 'brand-colors' | 'state-colors' | 'color-bounds' | 'color-adherence' | 'color-rules' | 'tones' | 'levels' | 'color-families' | 'theme' | 'spacing' | 'divider' | 'typography' | 'font' | 'logo' | 'photo' | 'video' | 'illustration' | 'label' | 'cta' | 'number-mark' | 'icons' | 'counter' | 'framing' | 'camera' | 'photo-look' | 'windows' | 'location' | 'print' | 'roles' | 'kind-spacing' | 'background' | 'finish';
  let activeBlock: ActiveBlock = 'none';
  let currentThemeName = '';
  let currentDividerName = '';
  let currentTypographyName = '';
  let currentFontName = '';
  let currentRolesKind = '';
  const kindSpacingRaw: Array<{ kind: string; line: number; problem?: string; tokens: Array<{ name: string; value: string; line: number }> }> = [];
  const rolesRaw: Array<{ kind: string; line: number; problem?: string; roles: Array<{ name: string; value: string; line: number }> }> = [];
  const brandColors: Record<string, string> = {};
  const brandColorPrint: Record<string, BrandColorPrintSpec> = {};
  let currentBrandColorName = '';

  // Grouped brand-colors state (v0.8.0+).
  // Shape is detected lazily: when the first non-blank indented line inside `brand-colors`
  // is a bare group keyword, the block switches to grouped mode. Otherwise it stays flat.
  type GroupedShape = 'unknown' | 'flat' | 'grouped';
  let brandColorsShape: GroupedShape = 'unknown';
  const colorGroups: BrandColorGroup[] = [];
  let currentGroup: BrandColorGroup | null = null;
  let currentGroupedEntry: BrandColorEntry | null = null;
  const stateColorsRaw: Record<string, string> = {};
  const colorBoundsRaw: Record<string, string> = {};
  const adherenceOverridesRaw: Record<string, string> = {};
  const colorRulesRaw: Record<string, string> = {};
  let colorRulesDeclared = false;
  let tonesDeclared = false;
  let tonesStepsRaw = null as { value: string; line: number } | null;
  const tonesRaw: Array<{ name: string; values: string[]; line: number }> = [];
  type RawSlot = { slot: string; value: string; line: number };
  type RawLevel = { name: string; line: number; slots: RawSlot[] };
  type RawFamily = { name: string; line: number; season?: string; colors: Array<{ role: string; value: string; line: number }>; pairs: Array<{ ground: string; figure: string; line: number }>; signal?: { value: string; line: number }; strong?: { value: string; line: number }; levels: RawLevel[] };
  const levelsRaw: RawLevel[] = [];
  let levelsDeclared = false;
  let currentLevel: RawLevel | null = null;
  /** Level override inside a family (`level Strong` under `family Dusk`) and its indent. */
  let currentFamilyLevel: RawLevel | null = null;
  let familyLevelIndent = 0;
  const familiesProps: Record<string, string> = {};
  const familiesRaw: RawFamily[] = [];
  let familiesDeclared = false;
  let currentFamily: RawFamily | null = null;
  let inPairs = false;
  const themes: Record<string, Record<string, string>> = {};
  const combineRaw: Array<{ value: string; line: number }> = [];
  const themeDescriptions: Record<string, string> = {};
  /** Where each block starts, for the problems of a whole theme or asset. */
  const themeLines = new Map<string, number>();
  const slotLines = new Map<string, number>();
  const assetLines = new Map<string, number>();
  const spacingRaw: Record<string, string> = {};
  const dividersRaw: Record<string, Record<string, string>> = {};
  const typographiesRaw: Record<string, Record<string, string>> = {};
  const fontsRaw: Array<{ name: string; props: Record<string, string> }> = [];
  const logosRaw: Array<{ id: string; props: Record<string, string> }> = [];
  const photosRaw: Array<{ id: string; props: Record<string, string> }> = [];
  const videosRaw: Array<{ id: string; props: Record<string, string> }> = [];
  const illustrationsRaw: Array<{ id: string; props: Record<string, string> }> = [];
  let currentAssetId = '';
  let currentSubBlock: string | null = null;
  const labelRaw: Record<string, string> = {};
  const ctaRaw: Record<string, string> = {};
  const numberMarkRaw: Record<string, { value: string; line: number }> = {};
  let numberMarkLine = 0;
  const icons: ParsedIconDef[] = [];
  let iconsDeclared = false;
  const counterRaw: Record<string, { value: string; line: number }> = {};
  let counterDeclared = false;
  const cameraRaw: Record<string, { value: string; line: number }> = {};
  let cameraDeclared = false;
  const locationRaw: Record<string, { value: string; line: number }> = {};
  let locationDeclared = false;
  const printRaw: Record<string, { value: string; line: number }> = {};
  let printDeclared = false;
  const photoLookRaw: Record<string, { value: string; line: number }> = {};
  let photoLookDeclared = false;
  const warnings: string[] = [];
  const framingsRaw: Array<{ id: string; line: number; props: Record<string, { value: string; line: number }> }> = [];
  const finishesRaw: Array<{ id: string; line: number; props: Record<string, { value: string; line: number }> }> = [];
  const backgroundsRaw: Array<{ id: string; line: number; props: Record<string, { value: string; line: number }>; points?: Array<{ value: string; line: number }>; mesh?: Array<{ value: string; line: number }>; sub?: 'points' | 'mesh' }> = [];

  let i = 0;
  readLines(lines, () => i, n => { i = n; }, () => { for (; i < lines.length; i++) {
    const raw = lines[i];
    const lineNum = i + 1;
    const isIndented = raw.startsWith('  ') || raw.startsWith('\t');

    // Comment — end any active block and skip
    if (raw.startsWith('#')) {
      activeBlock = 'none';
      continue;
    }

    // Indented continuation line — route to the active block
    if (isIndented) {
      if (activeBlock === 'brand-colors') {
        const trimmed = raw.trimStart();
        if (trimmed === '') continue;
        // An indented comment: `#` then a space (or nothing). A hex entry has no space after `#`.
        if (/^#(\s|$)/.test(trimmed)) continue;
        const indentLen = raw.length - trimmed.length;

        // Shape detection: first non-blank indented line decides.
        // Grouped = bare group keyword (`primary`/`secondary`/`accent`/`neutral`) at 2-space indent.
        // Flat    = `key: value` at 2-space indent.
        if (brandColorsShape === 'unknown') {
          if (GROUP_KEYWORDS.has(trimmed) && indentLen <= 2) {
            brandColorsShape = 'grouped';
          } else {
            brandColorsShape = 'flat';
          }
        }

        if (brandColorsShape === 'grouped') {
          // ── Grouped shape ────────────────────────────────────────────────
          const groupKwMatch = GROUP_KEYWORDS.has(trimmed) && indentLen <= 2;
          if (groupKwMatch) {
            const key = trimmed as GroupKey;
            if (colorGroups.some(g => g.key === key)) {
              throw new Error(`${fileName}:${lineNum}: duplicate color group "${key}"`);
            }
            currentGroup = { key, entries: [] };
            colorGroups.push(currentGroup);
            currentGroupedEntry = null;
            continue;
          }
          if (!currentGroup) {
            throw new Error(
              `${fileName}:${lineNum}: grouped brand-colors entries must appear inside a group block (primary/secondary/accent/neutral)`,
            );
          }
          // Group-level properties at 4-space indent OR color-entry header / sub-properties.
          // We distinguish by: entry header = starts with `#` or `$`.
          if (trimmed.startsWith('#') || trimmed.startsWith('$')) {
            // New entry. Header forms:
            //   "#HEX  Display Name"
            //   "$group.role"
            if (trimmed.startsWith('#')) {
              // Split header: "#HEX  Name" — hex then whitespace then name
              const headerMatch = trimmed.match(/^(#[0-9a-fA-F]{3,8})(?:\s+(.+))?$/);
              if (!headerMatch) {
                throw new Error(
                  `${fileName}:${lineNum}: expected "#HEX  Name" entry header, got "${trimmed}"`,
                );
              }
              const hex = normalizeHex(headerMatch[1]);
              if (!hex) {
                throw new Error(
                  `${fileName}:${lineNum}: invalid hex "${headerMatch[1]}"`,
                );
              }
              const name = (headerMatch[2] ?? '').trim();
              if (!name) {
                throw new Error(
                  `${fileName}:${lineNum}: color entry needs a display name after the hex`,
                );
              }
              currentGroupedEntry = { hex, name };
              currentGroup.entries.push(currentGroupedEntry);
            } else {
              // $group.role reference — resolved in finalisation pass.
              const refMatch = trimmed.match(/^\$([a-z]+)\.([a-z-]+)$/i);
              if (!refMatch) {
                throw new Error(
                  `${fileName}:${lineNum}: expected "$group.role" reference, got "${trimmed}"`,
                );
              }
              currentGroupedEntry = {
                hex: '',
                name: '',
                referencedFrom: `${refMatch[1]}.${refMatch[2]}`,
              };
              currentGroup.entries.push(currentGroupedEntry);
            }
            continue;
          }
          // `key: value` line — either group property (indent ≤ 4) or entry sub-property.
          const colonIdx = trimmed.indexOf(':');
          if (colonIdx === -1) continue;
          const key = trimmed.slice(0, colonIdx).trim();
          const value = trimmed.slice(colonIdx + 1).trim();
          // Group property lives at indent 4 and only appears before the first entry.
          if (indentLen <= 4 && !currentGroupedEntry) {
            if (key === 'meaning') {
              currentGroup.meaning = value;
            } else if (key === 'distribution') {
              if (currentGroup.key === 'neutral') {
                throw new Error(
                  `${fileName}:${lineNum}: neutral group cannot declare distribution — it's the scale, not a selection target`,
                );
              }
              const pct = parseFloat(value.replace(/%$/, ''));
              if (isNaN(pct)) {
                throw new Error(
                  `${fileName}:${lineNum}: distribution "${value}" is not a number`,
                );
              }
              currentGroup.distribution = pct;
            }
            continue;
          }
          // Entry sub-property.
          if (!currentGroupedEntry) continue;
          if (key === 'role') {
            currentGroupedEntry.role = value;
            if (value === 'default') currentGroupedEntry.isDefault = true;
          } else if (key === 'meaning') {
            currentGroupedEntry.meaning = value;
          } else if (key === 'pantone' || key === 'hks' || key === 'cmyk') {
            if (!currentGroupedEntry.print) currentGroupedEntry.print = {};
            currentGroupedEntry.print[key] = value;
          }
          continue;
        }

        // ── Flat shape (legacy) ────────────────────────────────────────────
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const key = trimmed.slice(0, colonIdx).trim();
          // The value starts with "#" (hex), so a comment is the first "#" after whitespace: "white: #FAF6F0   # flour"
          const value = trimmed.slice(colonIdx + 1).trim().replace(/\s+#.*$/, '');
          if (indentLen <= 2) {
            // Top-level color line: "  primary: #0324B1"
            // Brand colors are solid primitives only — alpha belongs in theme slots.
            if (/%/.test(value) || /rgba\s*\(/i.test(value)) {
              throw new Error(
                `${fileName}:${lineNum}: brand color "${key}" must be a solid hex — alpha syntax (e.g. "$ref 75%" or rgba()) is only allowed in theme slots`,
              );
            }
            brandColors[key] = value;
            currentBrandColorName = key;
          } else if (currentBrandColorName) {
            // Print sub-key: "    pantone: 286 C" / "    hks: 44 K" / "    cmyk: 97/80/0/31"
            if (!brandColorPrint[currentBrandColorName]) brandColorPrint[currentBrandColorName] = {};
            const spec = brandColorPrint[currentBrandColorName];
            if (key === 'pantone') spec.pantone = value;
            else if (key === 'hks') spec.hks = value;
            else if (key === 'cmyk') spec.cmyk = value;
          }
        }
        continue;
      }
      if (activeBlock === 'state-colors') {
        const trimmed = raw.trimStart();
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const key = trimmed.slice(0, colonIdx).trim();
          const value = trimmed.slice(colonIdx + 1).trim();
          stateColorsRaw[key] = value;
        }
        continue;
      }
      if (activeBlock === 'color-bounds') {
        const trimmed = raw.trimStart();
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const key = trimmed.slice(0, colonIdx).trim();
          const value = trimmed.slice(colonIdx + 1).trim();
          colorBoundsRaw[key] = value;
        }
        continue;
      }
      if (activeBlock === 'color-adherence') {
        const trimmed = raw.trimStart();
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const key = trimmed.slice(0, colonIdx).trim();
          const value = trimmed.slice(colonIdx + 1).trim();
          adherenceOverridesRaw[key] = value;
        }
        continue;
      }
      if (activeBlock === 'color-rules') {
        const trimmed = raw.trim();
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          colorRulesRaw[trimmed.slice(0, colonIdx).trim()] = trimmed.slice(colonIdx + 1).trim();
        }
        continue;
      }
      if (activeBlock === 'tones') {
        // Hex values start with `#`, so only ` # ` (hash between spaces) starts a comment here.
        const trimmed = raw.trim().replace(/\s+#\s.*$/, '');
        if (trimmed === '' || trimmed.startsWith('# ')) continue;
        const colonIdx = trimmed.indexOf(':');
        const key = colonIdx !== -1 ? trimmed.slice(0, colonIdx).trim() : '';
        const value = trimmed.slice(colonIdx + 1).trim();
        if (key === 'steps') {
          if (tonesStepsRaw) throw new Error(`${fileName}:${lineNum}: tones declares steps: twice`);
          tonesStepsRaw = { value, line: lineNum };
        } else if (key.startsWith('$') && key.length > 1) {
          const name = key.slice(1);
          if (tonesRaw.some(t => t.name === name)) throw new Error(`${fileName}:${lineNum}: tones declares "${key}" twice`);
          tonesRaw.push({ name, values: value.split(/\s+/).filter(Boolean), line: lineNum });
        } else {
          throw new Error(`${fileName}:${lineNum}: expected "steps: …" or "$color: #HEX …" in tones, got "${trimmed}"`);
        }
        continue;
      }
      if (activeBlock === 'levels') {
        const trimmed = raw.trim();
        if (trimmed === '' || trimmed.startsWith('#')) continue;
        const levelMatch = trimmed.match(/^level\s+(\S+)$/);
        if (levelMatch) {
          if (levelsRaw.some(l => l.name === levelMatch[1])) throw new Error(`${fileName}:${lineNum}: duplicate level "${levelMatch[1]}"`);
          currentLevel = { name: levelMatch[1], line: lineNum, slots: [] };
          levelsRaw.push(currentLevel);
          continue;
        }
        if (!currentLevel) throw new Error(`${fileName}:${lineNum}: expected "level NAME" in levels, got "${trimmed}"`);
        currentLevel.slots.push(parseSlotLine(trimmed, lineNum, `level ${currentLevel.name}`));
        continue;
      }
      if (activeBlock === 'color-families') {
        const trimmed = raw.trim();
        if (trimmed === '') continue;
        const familyMatch = trimmed.match(/^family\s+(\S+)$/);
        if (familyMatch) {
          if (familiesRaw.some(f => f.name === familyMatch[1])) {
            throw new Error(`${fileName}:${lineNum}: duplicate family "${familyMatch[1]}"`);
          }
          currentFamily = { name: familyMatch[1], line: lineNum, colors: [], pairs: [], levels: [] };
          currentFamilyLevel = null;
          familiesRaw.push(currentFamily);
          inPairs = false;
          continue;
        }
        if (!currentFamily) {
          const colonIdx = trimmed.indexOf(':');
          if (colonIdx === -1) {
            throw new Error(`${fileName}:${lineNum}: expected "key: value" or "family NAME" in color-families, got "${trimmed}"`);
          }
          familiesProps[trimmed.slice(0, colonIdx).trim()] = trimmed.slice(colonIdx + 1).trim();
          continue;
        }
        const indent = raw.length - raw.trimStart().length;
        if (currentFamilyLevel && indent > familyLevelIndent) {
          currentFamilyLevel.slots.push(parseSlotLine(trimmed, lineNum, `family "${currentFamily.name}" level ${currentFamilyLevel.name}`));
          continue;
        }
        currentFamilyLevel = null;
        const familyLevelMatch = trimmed.match(/^level\s+(\S+)$/);
        if (familyLevelMatch) {
          if (currentFamily.levels.some(l => l.name === familyLevelMatch[1])) {
            throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares level ${familyLevelMatch[1]} twice`);
          }
          currentFamilyLevel = { name: familyLevelMatch[1], line: lineNum, slots: [] };
          familyLevelIndent = indent;
          currentFamily.levels.push(currentFamilyLevel);
          inPairs = false;
          continue;
        }
        if (trimmed === 'pairs') {
          inPairs = true;
          continue;
        }
        if (inPairs && trimmed.includes('/')) {
          const parts = trimmed.split('/').map(p => p.trim());
          if (parts.length !== 2 || !parts[0] || !parts[1]) {
            throw new Error(`${fileName}:${lineNum}: pair must be "ground / figure", got "${trimmed}"`);
          }
          currentFamily.pairs.push({ ground: parts[0], figure: parts[1], line: lineNum });
          continue;
        }
        const colonIdx = trimmed.indexOf(':');
        const key = colonIdx !== -1 ? trimmed.slice(0, colonIdx).trim() : trimmed;
        if (key === 'season' && colonIdx !== -1) {
          const value = trimmed.slice(colonIdx + 1).trim();
          if (currentFamily.season !== undefined) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares season: twice`);
          if (!/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" season: must name a .time season (lowercase kebab-case), got "${value}"`);
          inPairs = false;
          currentFamily.season = value;
          continue;
        }
        if (key === 'from' && colonIdx !== -1) {
          // Seasons moved to the .time: a family names its season, the .time says when it starts
          warnings.push(`${fileName}:${lineNum}: family "${currentFamily.name}" from: is ignored — seasons live in the .time; name the family's season with "season: NAME"`);
          inPairs = false;
          continue;
        }
        if (key === 'signal' && colonIdx !== -1) {
          if (currentFamily.signal) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares signal: twice`);
          currentFamily.signal = { value: trimmed.slice(colonIdx + 1).trim(), line: lineNum };
          inPairs = false;
          continue;
        }
        if (key === 'strong') {
          if (currentFamily.strong) throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}" declares strong: twice`);
          currentFamily.strong = { value: trimmed.slice(colonIdx + 1).trim(), line: lineNum };
          inPairs = false;
          continue;
        }
        if (colonIdx === -1 || !FAMILY_ROLES.has(key as FamilyRole)) {
          throw new Error(`${fileName}:${lineNum}: family "${currentFamily.name}": expected season / core / accent / contrast / strong / signal / level / pairs, got "${trimmed}"`);
        }
        inPairs = false;
        currentFamily.colors.push({ role: key, value: trimmed.slice(colonIdx + 1).trim(), line: lineNum });
        continue;
      }
      if (activeBlock === 'theme' && currentThemeName) {
        // slot: #HEX or $ref  # optional comment
        const colonIdx = raw.indexOf(':');
        if (colonIdx !== -1) {
          const slot = raw.slice(0, colonIdx).trim();
          const rest = raw.slice(colonIdx + 1).trim();
          // Split on first ' #' to separate value from inline comment
          const commentIdx = rest.search(/\s+#/);
          const value = commentIdx !== -1 ? rest.slice(0, commentIdx).trim() : rest.trim();
          const comment = commentIdx !== -1 ? rest.slice(commentIdx).replace(/^\s+#\s*/, '') : '';
          if (!themes[currentThemeName]) themes[currentThemeName] = {};
          themes[currentThemeName][slot] = value; // may be $ref — resolved after parsing
          slotLines.set(`${currentThemeName} ${slot}`, lineNum);
          if (comment && !themeDescriptions[slot]) {
            themeDescriptions[slot] = comment;
          }
        }
        continue;
      }
      if (activeBlock === 'spacing') {
        const colonIdx = raw.indexOf(':');
        if (colonIdx !== -1) {
          const key = raw.slice(0, colonIdx).trim();
          const value = raw.slice(colonIdx + 1).trim();
          spacingRaw[key] = value;
        }
        continue;
      }
      if (activeBlock === 'divider' && currentDividerName) {
        const colonIdx = raw.indexOf(':');
        if (colonIdx !== -1) {
          const key = raw.slice(0, colonIdx).trim();
          const value = raw.slice(colonIdx + 1).trim();
          if (key === 'color') {
            throw new Error(
              `${fileName}:${lineNum}: divider "${currentDividerName}": color is no longer configurable. Remove the "color:" line — divider color is sourced from the theme's "divider" slot.`,
            );
          }
          if (!dividersRaw[currentDividerName]) dividersRaw[currentDividerName] = {};
          dividersRaw[currentDividerName][key] = value;
        }
        continue;
      }
      if (activeBlock === 'typography' && currentTypographyName) {
        const trimmed = raw.trim();
        if (!typographiesRaw[currentTypographyName]) typographiesRaw[currentTypographyName] = {};
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const key = trimmed.slice(0, colonIdx).trim();
          const value = trimmed.slice(colonIdx + 1).replace(/\s+#.*$/, '').trim();
          if (key !== 'cap') checkTypographyKey(key, value, `${fileName}:${lineNum}: typography "${currentTypographyName}"`);
          typographiesRaw[currentTypographyName][key] = value;
        } else if (trimmed === 'italic' || trimmed === 'uppercase') {
          // Bare flag — presence means true
          typographiesRaw[currentTypographyName][trimmed] = 'true';
        }
        continue;
      }
      if (activeBlock === 'roles' && currentRolesKind) {
        const trimmed = raw.trim();
        if (trimmed === '') continue;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) { rolesRaw[rolesRaw.length - 1].problem ??= `${fileName}:${lineNum}: roles ${currentRolesKind}: expected "role: style", got "${trimmed}"`; continue; }
        rolesRaw[rolesRaw.length - 1].roles.push({ name: trimmed.slice(0, colonIdx).trim(), value: trimmed.slice(colonIdx + 1).replace(/\s+#.*$/, '').trim(), line: lineNum });
        continue;
      }
      if (activeBlock === 'kind-spacing' && kindSpacingRaw.length) {
        const trimmed = raw.trim();
        if (trimmed === '') continue;
        const kind = kindSpacingRaw[kindSpacingRaw.length - 1].kind, colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) { kindSpacingRaw[kindSpacingRaw.length - 1].problem ??= `${fileName}:${lineNum}: spacing ${kind}: expected "token: Nx", got "${trimmed}"`; continue; }
        kindSpacingRaw[kindSpacingRaw.length - 1].tokens.push({ name: trimmed.slice(0, colonIdx).trim(), value: trimmed.slice(colonIdx + 1).replace(/\s+#.*$/, '').trim(), line: lineNum });
        continue;
      }
      if (activeBlock === 'font' && currentFontName) {
        const colonIdx = raw.indexOf(':');
        if (colonIdx !== -1) {
          const key = raw.slice(0, colonIdx).trim();
          const value = raw.slice(colonIdx + 1).trim();
          const last = fontsRaw[fontsRaw.length - 1];
          if (last && last.name === currentFontName) last.props[key] = value;
        }
        continue;
      }
      if ((activeBlock === 'logo' || activeBlock === 'photo' || activeBlock === 'video' || activeBlock === 'illustration') && currentAssetId) {
        const indent = raw.match(/^(\s*)/)?.[1].length ?? 0;
        const colonIdx = raw.indexOf(':');
        if (colonIdx !== -1) {
          const key = raw.slice(0, colonIdx).trim();
          const value = raw.slice(colonIdx + 1).trim();
          const arr = activeBlock === 'logo' ? logosRaw : activeBlock === 'photo' ? photosRaw : activeBlock === 'video' ? videosRaw : illustrationsRaw;
          const last = arr[arr.length - 1];
          if (last && last.id === currentAssetId) {
            // 4+ space indent after a bare sub-block keyword (e.g. generator-params) → nested param.
            // Store under "subBlock.key" so toAssetDef can split it out.
            if (indent >= 4 && currentSubBlock) {
              last.props[`${currentSubBlock}.${key}`] = value;
            } else {
              last.props[key] = value;
              currentSubBlock = null;
            }
          }
        } else {
          const trimmed = raw.trim();
          if (trimmed === 'animated' || trimmed === 'loop') {
            const arr = activeBlock === 'logo' ? logosRaw : activeBlock === 'photo' ? photosRaw : activeBlock === 'video' ? videosRaw : illustrationsRaw;
            const last = arr[arr.length - 1];
            if (last && last.id === currentAssetId) last.props[trimmed] = 'true';
            currentSubBlock = null;
          } else if (trimmed === 'generator-params' || (activeBlock === 'logo' && /^align-(left|center|right)$/.test(trimmed))) {
            // Open a nested sub-block — subsequent deeper-indented key: value lines attach here.
            currentSubBlock = trimmed;
          }
        }
        continue;
      }
      if (activeBlock === 'number-mark') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('#')) continue;
        const commentIdx = trimmed.search(/\s+#/);
        const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
        const colonIdx = entry.indexOf(':');
        const key = entry.slice(0, colonIdx).trim();
        if (colonIdx === -1 || !['font', 'weight', 'diameter', 'digit'].includes(key)) throw new Error(`${fileName}:${lineNum}: number-mark takes "font:", "weight:", "diameter:" and "digit:", got "${trimmed}"`);
        numberMarkRaw[key] = { value: entry.slice(colonIdx + 1).trim(), line: lineNum };
        continue;
      }
      if (activeBlock === 'label' || activeBlock === 'cta') {
        const colonIdx = raw.indexOf(':');
        if (colonIdx !== -1) {
          const key = raw.slice(0, colonIdx).trim();
          const value = raw.slice(colonIdx + 1).trim();
          const target = activeBlock === 'label' ? labelRaw : ctaRaw;
          target[key] = value;
        }
        continue;
      }
      if (activeBlock === 'icons') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('#')) continue;
        const commentIdx = trimmed.search(/\s+#/);
        const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
        const colonIdx = entry.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: icons entry must be "ID: SOURCE", got "${trimmed}"`);
        const id = entry.slice(0, colonIdx).trim();
        if (!isIconId(id)) throw new Error(`${fileName}:${lineNum}: invalid icon id "${id}" — use lowercase kebab-case`);
        if (icons.some(ic => ic.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate icon "${id}"`);
        icons.push({ id, source: parseIconSource(entry.slice(colonIdx + 1), `${fileName}:${lineNum}`) });
        continue;
      }
      if (activeBlock === 'counter') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('#')) continue;
        const commentIdx = trimmed.search(/\s+#/);
        const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
        const colonIdx = entry.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: counter property must be "KEY: VALUE", got "${trimmed}"`);
        counterRaw[entry.slice(0, colonIdx).trim()] = { value: entry.slice(colonIdx + 1).trim(), line: lineNum };
        continue;
      }
      if (activeBlock === 'camera') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('#')) continue;
        const commentIdx = trimmed.search(/\s+#/);
        const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
        const colonIdx = entry.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: camera property must be "KEY: VALUE", got "${trimmed}"`);
        cameraRaw[entry.slice(0, colonIdx).trim()] = { value: entry.slice(colonIdx + 1).trim(), line: lineNum };
        continue;
      }
      if (activeBlock === 'location') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('#')) continue;
        const entry = trimmed.replace(/\s+#.*$/, '');
        const colonIdx = entry.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: location property must be "KEY: VALUE", got "${trimmed}"`);
        locationRaw[entry.slice(0, colonIdx).trim()] = { value: entry.slice(colonIdx + 1).trim(), line: lineNum };
        continue;
      }
      if (activeBlock === 'print') {
        const trimmed = raw.trim();
        if (trimmed === '' || trimmed.startsWith('#')) continue;
        const entry = trimmed.replace(/\s+#.*$/, '');
        const colonIdx = entry.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: print property must be "KEY: VALUE", got "${trimmed}"`);
        const key = entry.slice(0, colonIdx).trim();
        if (printRaw[key]) throw new Error(`${fileName}:${lineNum}: print names ${key}: twice`);
        printRaw[key] = { value: entry.slice(colonIdx + 1).trim(), line: lineNum };
        continue;
      }
      if (activeBlock === 'photo-look') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('#')) continue;
        // `# …` is a comment, but `#RGB` / `#RRGGBB` is a duotone color
        const commentIdx = trimmed.search(/\s+#(?![0-9a-f]{3}(?:[0-9a-f]{3}(?:[0-9a-f]{2})?)?(?:\s|$))/i);
        const entry = commentIdx !== -1 ? trimmed.slice(0, commentIdx) : trimmed;
        const colonIdx = entry.indexOf(':');
        // Bare flag (`mono`) or KEY: VALUE
        if (colonIdx === -1) photoLookRaw[entry.trim()] = { value: '', line: lineNum };
        else photoLookRaw[entry.slice(0, colonIdx).trim()] = { value: entry.slice(colonIdx + 1).trim(), line: lineNum };
        continue;
      }
      // A leftover windows block (moved to the .time) is skipped line by line
      if (activeBlock === 'windows') continue;
      if (activeBlock === 'framing') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('#')) continue;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: framing property must be "KEY: VALUE", got "${trimmed}"`);
        framingsRaw[framingsRaw.length - 1].props[trimmed.slice(0, colonIdx).trim()] = { value: trimmed.slice(colonIdx + 1).trim(), line: lineNum };
        continue;
      }
      if (activeBlock === 'background') {
        const trimmed = raw.trim();
        if (trimmed === '' || trimmed.startsWith('# ')) continue;
        const bg = backgroundsRaw[backgroundsRaw.length - 1];
        const indent = raw.length - raw.trimStart().length;
        // `points` and `mesh` open a sub-block: one colour point, or one row of the mesh, per line, indented deeper
        if (trimmed === 'points' || trimmed === 'mesh') {
          if (bg[trimmed]) throw new Error(`${fileName}:${lineNum}: background "${bg.id}" has ${trimmed} twice`);
          bg[trimmed] = []; bg.sub = trimmed;
          continue;
        }
        if (bg.sub && indent >= 4) {
          bg[bg.sub]!.push({ value: trimmed.replace(/\s+#\s.*$/, ''), line: lineNum });
          continue;
        }
        bg.sub = undefined;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: background property must be "KEY: VALUE", got "${trimmed}"`);
        const key = trimmed.slice(0, colonIdx).trim();
        if (bg.props[key]) throw new Error(`${fileName}:${lineNum}: background "${bg.id}" has ${key}: twice`);
        bg.props[key] = { value: trimmed.slice(colonIdx + 1).replace(/\s+#\s.*$/, '').trim(), line: lineNum };
        continue;
      }
      if (activeBlock === 'finish') {
        const trimmed = raw.trim();
        if (trimmed === '' || trimmed.startsWith('# ')) continue;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) throw new Error(`${fileName}:${lineNum}: finish property must be "KEY: VALUE", got "${trimmed}"`);
        const key = trimmed.slice(0, colonIdx).trim();
        const fin = finishesRaw[finishesRaw.length - 1];
        if (fin.props[key]) throw new Error(`${fileName}:${lineNum}: finish "${fin.id}" has ${key}: twice`);
        fin.props[key] = { value: trimmed.slice(colonIdx + 1).replace(/\s+#\s.*$/, '').trim(), line: lineNum };
        continue;
      }
      // Indented line with no active block — ignore
      continue;
    }

    // Blank lines are ignored — they don't close active blocks (grouped brand-colors
    // relies on blank lines between groups for readability).
    if (raw.trim() === '') continue;

    // Non-indented non-blank line ends any active block
    activeBlock = 'none';

    // brand-colors — starts the brand color primitives block
    if (raw.trim() === 'brand-colors') {
      activeBlock = 'brand-colors';
      currentGroup = null;
      currentGroupedEntry = null;
      continue;
    }

    // state-colors — flat block of problem/warning/success/info/inactive
    if (raw.trim() === 'state-colors') {
      activeBlock = 'state-colors';
      continue;
    }

    // color-bounds — luminance + saturation floor for guided derivation
    if (raw.trim() === 'color-bounds') {
      activeBlock = 'color-bounds';
      continue;
    }

    // color-rules — contrast minimums and tone rules
    if (raw.trim() === 'color-rules') {
      activeBlock = 'color-rules';
      colorRulesDeclared = true;
      continue;
    }

    // tones — declared tone ladders per color (optional trailing comment)
    if (/^tones(\s+#.*)?$/.test(raw.trim())) {
      if (tonesDeclared) throw new Error(`${fileName}:${lineNum}: duplicate tones block`);
      activeBlock = 'tones';
      tonesDeclared = true;
      continue;
    }

    // levels — slot defaults per level (families override)
    if (raw.trim() === 'levels') {
      if (levelsDeclared) throw new Error(`${fileName}:${lineNum}: duplicate levels block`);
      activeBlock = 'levels';
      levelsDeclared = true;
      currentLevel = null;
      continue;
    }

    // color-families — ordered color sets with roles, reach and pairs
    if (raw.trim() === 'color-families') {
      if (familiesDeclared) throw new Error(`${fileName}:${lineNum}: duplicate color-families block`);
      activeBlock = 'color-families';
      familiesDeclared = true;
      currentFamily = null;
      inPairs = false;
      continue;
    }

    // icons — the brand icon set
    if (raw.trim() === 'icons') {
      if (iconsDeclared) throw new Error(`${fileName}:${lineNum}: duplicate icons block`);
      iconsDeclared = true;
      activeBlock = 'icons';
      continue;
    }

    // counter — list counter component
    if (raw.trim() === 'counter') {
      if (counterDeclared) throw new Error(`${fileName}:${lineNum}: duplicate counter block`);
      counterDeclared = true;
      activeBlock = 'counter';
      continue;
    }

    // camera — camera defaults (facing, viewfinder grid)
    if (raw.trim() === 'camera') {
      if (cameraDeclared) throw new Error(`${fileName}:${lineNum}: duplicate camera block`);
      cameraDeclared = true;
      activeBlock = 'camera';
      continue;
    }

    // location — where the brand is (sky and weather variables)
    if (raw.trim() === 'location') {
      if (locationDeclared) throw new Error(`${fileName}:${lineNum}: duplicate location block`);
      locationDeclared = true;
      activeBlock = 'location';
      continue;
    }

    // print — the brand's measures for print, in x
    if (raw.trim() === 'print') {
      if (printDeclared) throw new Error(`${fileName}:${lineNum}: duplicate print block`);
      printDeclared = true;
      activeBlock = 'print';
      continue;
    }

    // photo-look — photo treatment (saturation)
    if (raw.trim() === 'photo-look') {
      if (photoLookDeclared) throw new Error(`${fileName}:${lineNum}: duplicate photo-look block`);
      photoLookDeclared = true;
      activeBlock = 'photo-look';
      continue;
    }

    // windows — moved to the .time; the block is ignored with a warning
    if (raw.trim() === 'windows') {
      warnings.push(`${fileName}:${lineNum}: windows block is ignored — windows live in the .time now; move it to "${result.id || 'brand'}.time"`);
      activeBlock = 'windows';
      continue;
    }

    // framing <id> — photo framing module (horizon position)
    const framingMatch = raw.match(/^framing\s+(\S+)\s*$/);
    if (framingMatch) {
      const id = framingMatch[1];
      if (framingsRaw.some(f => f.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate framing "${id}"`);
      framingsRaw.push({ id, line: lineNum, props: {} });
      activeBlock = 'framing';
      continue;
    }

    // background <id> — the layer under the page: a gradient or a pattern
    const backgroundMatch = raw.match(/^background\s+(\S+)\s*(?:#\s.*)?$/);
    if (backgroundMatch) {
      const id = backgroundMatch[1];
      if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`${fileName}:${lineNum}: background name must be lowercase kebab-case, got "${id}"`);
      if (backgroundsRaw.some(b => b.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate background "${id}"`);
      backgroundsRaw.push({ id, line: lineNum, props: {} });
      activeBlock = 'background';
      continue;
    }

    // finish <id> — the surface over the whole page: grain or an image
    const finishMatch = raw.match(/^finish\s+(\S+)\s*(?:#\s.*)?$/);
    if (finishMatch) {
      const id = finishMatch[1];
      if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`${fileName}:${lineNum}: finish name must be lowercase kebab-case, got "${id}"`);
      if (finishesRaw.some(f => f.id === id)) throw new Error(`${fileName}:${lineNum}: duplicate finish "${id}"`);
      finishesRaw.push({ id, line: lineNum, props: {} });
      activeBlock = 'finish';
      continue;
    }

    // theme ThemeName — starts a theme block
    const themeMatch = raw.match(/^theme\s+(\S+)/);
    if (themeMatch) {
      currentThemeName = themeMatch[1];
      themeLines.set(currentThemeName, lineNum);
      activeBlock = 'theme';
      continue;
    }

    // divider name — starts a divider block
    const dividerMatch = raw.match(/^divider\s+(\S+)/);
    if (dividerMatch) {
      currentDividerName = dividerMatch[1];
      activeBlock = 'divider';
      continue;
    }

    // typography name — starts a typography block
    const typographyMatch = raw.match(/^typography\s+(\S+)/);
    if (typographyMatch) {
      currentTypographyName = typographyMatch[1];
      activeBlock = 'typography';
      continue;
    }

    // roles <kind> — starts a block of roles for one kind of use
    const rolesMatch = raw.match(/^roles\s+(\S+)\s*$/);
    if (rolesMatch) {
      if (!/^[a-z][a-z0-9-]*$/.test(rolesMatch[1])) throw new Error(`${fileName}:${lineNum}: invalid kind "${rolesMatch[1]}" (lowercase letters, digits and hyphens, starting with a letter)`);
      if (rolesRaw.some(r => r.kind === rolesMatch[1])) throw new Error(`${fileName}:${lineNum}: duplicate "roles ${rolesMatch[1]}"`);
      currentRolesKind = rolesMatch[1];
      rolesRaw.push({ kind: currentRolesKind, line: lineNum, roles: [] });
      activeBlock = 'roles';
      continue;
    }

    // spacing <kind> — starts a block of spacing tokens for one kind of use (`spacing:` alone is the brand's scale)
    const kindSpacingMatch = raw.match(/^spacing\s+(\S+)\s*$/);
    if (kindSpacingMatch) {
      if (!/^[a-z][a-z0-9-]*$/.test(kindSpacingMatch[1])) throw new Error(`${fileName}:${lineNum}: invalid kind "${kindSpacingMatch[1]}" (lowercase letters, digits and hyphens, starting with a letter)`);
      if (kindSpacingRaw.some(r => r.kind === kindSpacingMatch[1])) throw new Error(`${fileName}:${lineNum}: duplicate "spacing ${kindSpacingMatch[1]}"`);
      kindSpacingRaw.push({ kind: kindSpacingMatch[1], line: lineNum, tokens: [] });
      activeBlock = 'kind-spacing';
      continue;
    }

    // font <name> or bare "font" — starts a font primitive block
    // Bare "font" (no name) uses "_default" internally; first font is always the brand default.
    const fontBlockMatch = raw.match(/^font(?:\s+(\S+))?$/);
    if (fontBlockMatch) {
      currentFontName = fontBlockMatch[1] ?? '_default';
      fontsRaw.push({ name: currentFontName, props: {} });
      activeBlock = 'font';
      continue;
    }

    // logo/photo/video/illustration <id> — starts an asset block
    const assetMatch = raw.match(/^(logo|photo|video|illustration)\s+(\S+)/);
    if (assetMatch) {
      const [, type, id] = assetMatch;
      assetLines.set(`${type} ${id}`, lineNum);
      currentAssetId = id;
      activeBlock = type as 'logo' | 'photo' | 'video' | 'illustration';
      const arr = type === 'logo' ? logosRaw : type === 'photo' ? photosRaw : type === 'video' ? videosRaw : illustrationsRaw;
      arr.push({ id, props: {} });
      continue;
    }

    const colonIdx = raw.indexOf(':');
    if (colonIdx === -1) continue;

    const key = raw.slice(0, colonIdx).trim();
    const value = raw.slice(colonIdx + 1).trim();

    switch (key) {
      case 'id':           result.id = value; break;
      case 'name':         result.name = value; break;
      case 'language':     result.language = value; break;
      case 'locale':       result.locale = value; break;
      case 'unbroken': {
        const words = value.split(',').map(w => w.trim()).filter(Boolean);
        if (!words.length) throw new Error(`${fileName}:${lineNum}: unbroken: names no word (e.g. "unbroken: Moonwalker, Zima")`);
        result.unbroken = words;
        break;
      }
      case 'spacing':
        activeBlock = 'spacing';
        break;
      case 'label':
        activeBlock = 'label';
        break;
      case 'cta':
        activeBlock = 'cta';
        break;
      case 'number-mark':
        activeBlock = 'number-mark';
        numberMarkLine = lineNum;
        break;
      case 'combine':
        combineRaw.push({ value, line: lineNum });
        break;
      case 'color-mode':
        if (!VALID_COLOR_MODES.has(value as ColorMode)) {
          throw new Error(`${fileName}:${lineNum}: color-mode must be "static", "dynamic", "guided", or "brand", got "${value}"`);
        }
        result.colorMode = value as ColorMode;
        break;
      case 'color-strategy':
        if (!VALID_STRATEGIES.has(value as PaletteStrategy)) {
          throw new Error(`${fileName}:${lineNum}: color-strategy must be one of monochrome/duotone/tricolor/spectrum, got "${value}"`);
        }
        result.colorStrategy = value as PaletteStrategy;
        break;
      case 'color-adherence':
        if (!VALID_ADHERENCES.has(value as Adherence)) {
          throw new Error(`${fileName}:${lineNum}: color-adherence must be "strict", "on-brand", or "flexible", got "${value}"`);
        }
        result.colorAdherence = value as Adherence;
        // Optional indented overrides follow.
        activeBlock = 'color-adherence';
        break;
      default:
        // Unknown keys silently ignored for forward compatibility
        break;
    }
  } });

  // While collecting: what a colour definition that did not parse would have named is unknown for a reason
  const colorsFrom = problemCount();
  if (failedUnder(lines, /^(brand-colors|tones|color-families|levels)\b/)) muteUnknownColors();

  // ── Finalise grouped brand-colors (v0.8.0+) ────────────────────────────────
  if (colorGroups.length > 0) {
    // Resolve $group.role references in declaration order — a reference may only point
    // to a group earlier in the list than its containing group.
    const resolvedNames = new Set<string>();
    for (let gi = 0; gi < colorGroups.length; gi++) {
      const group = colorGroups[gi];
      for (const entry of group.entries) attempt(() => {
        if (!entry.referencedFrom) {
          // Normal entry — ensure its name doesn't collide (important for flat projection).
          if (resolvedNames.has(entry.name)) {
            throw new Error(`${fileName}: duplicate color name "${entry.name}" in brand-colors`);
          }
          resolvedNames.add(entry.name);
          return;
        }
        // Reference shape: "<group>.<role>"
        const [refGroupKey, refRole] = entry.referencedFrom.split('.');
        const refGroupIdx = colorGroups.findIndex(g => g.key === refGroupKey);
        if (refGroupIdx === -1) {
          throw new Error(`${fileName}: reference "$${entry.referencedFrom}" targets unknown group "${refGroupKey}"`);
        }
        if (refGroupIdx >= gi) {
          throw new Error(`${fileName}: reference "$${entry.referencedFrom}" must point to a group declared earlier (forward/self references forbidden)`);
        }
        const refGroup = colorGroups[refGroupIdx];
        // Find the target entry. `default` matches explicit or first-declared default.
        let target: BrandColorEntry | undefined;
        if (refRole === 'default') {
          target = refGroup.entries.find(e => e.isDefault) ?? refGroup.entries[0];
        } else {
          target = refGroup.entries.find(e => e.role === refRole);
        }
        if (!target) {
          throw new Error(`${fileName}: reference "$${entry.referencedFrom}" — no entry with role "${refRole}" in group "${refGroupKey}"`);
        }
        entry.hex = target.hex;
        entry.name = target.name;
        // Don't add referenced name to resolvedNames — it's already registered under the target.
      });

      // Apply default selection rule for identity groups.
      if (group.key !== 'neutral' && group.entries.length > 0) {
        const explicit = group.entries.find(e => e.isDefault);
        if (!explicit) {
          // First-declared wins implicitly.
          group.entries[0].isDefault = true;
        }
      }

      // Neutral-group role validation.
      if (group.key === 'neutral') {
        for (const entry of group.entries) {
          if (entry.role && !NEUTRAL_ROLES.has(entry.role as NeutralRole)) {
            report(
              `${fileName}: neutral entry "${entry.name}" role "${entry.role}" is not in the fixed vocabulary (light | subtle | mid | muted | dark)`,
            );
          }
        }
      }
    }

    result.colorGroups = colorGroups;

    // Build flat projection so legacy consumers keep working unchanged.
    // Key convention: the entry's display name lowercased, spaces → hyphens.
    // Name collisions already rejected above, so the projection is deterministic.
    for (const group of colorGroups) {
      for (const entry of group.entries) {
        const key = entry.name.toLowerCase().replace(/\s+/g, '-');
        if (!brandColors[key]) {
          brandColors[key] = entry.hex;
          if (entry.print) brandColorPrint[key] = entry.print;
        }
      }
    }
  }

  const colorWarnings: string[] = [];

  // ── Finalise color-rules ──────────────────────────────────────────────────
  const rules: ColorRules = { ...DEFAULT_COLOR_RULES, avoid: [], tones: [...DEFAULT_COLOR_RULES.tones] as [number, number] };
  if (colorRulesDeclared) {
    const num = (key: string) => {
      const n = parseFloat(colorRulesRaw[key]);
      if (isNaN(n) || n < 1 || n > 21) {
        throw new Error(`${fileName}: color-rules "${key}" must be a contrast ratio between 1 and 21, got "${colorRulesRaw[key]}"`);
      }
      return n;
    };
    if (colorRulesRaw.text !== undefined) attempt(() => { rules.text = num('text'); });
    if (colorRulesRaw.figure !== undefined) attempt(() => { rules.figure = num('figure'); });
    if (colorRulesRaw.avoid !== undefined) {
      for (const combo of colorRulesRaw.avoid.split(',').map(c => c.trim()).filter(Boolean)) {
        const parts = combo.split('+').map(c => c.trim());
        if (parts.length !== 2 || !parts.every(t => TONE_CLASSES.has(t as ToneClass))) {
          report(`${fileName}: color-rules avoid "${combo}" must be two of light / mid / dark joined by "+"`);
        }
        rules.avoid.push([parts[0] as ToneClass, parts[1] as ToneClass]);
      }
    }
    if (colorRulesRaw.tones !== undefined) {
      const t = colorRulesRaw.tones.split(',').map(v => parseFloat(v.trim()));
      if (t.length !== 2 || t.some(isNaN) || t[0] >= t[1]) {
        report(`${fileName}: color-rules tones must be two ascending contrast values, e.g. "1.8, 4.5"`);
      }
      rules.tones = [t[0], t[1]];
    }
    result.colorRules = rules;
  }

  // ── Finalise tones: ladders now, names + anchors after the families joined brandColors ──
  let tones = undefined as Tones | undefined;
  if (tonesDeclared) attempt(() => {
    if (!tonesStepsRaw) throw new Error(`${fileName}: tones needs a "steps:" line`);
    const stepsLine = tonesStepsRaw.line;
    const steps = tonesStepsRaw.value.split(',').map(s => s.trim()).map(s => /^\d+$/.test(s) ? Number(s) : NaN);
    if (steps.length === 0 || steps.some(isNaN) || steps.some((s, i) => i > 0 && s <= steps[i - 1])) {
      throw new Error(`${fileName}:${stepsLine}: tones steps must be ascending whole numbers, e.g. "10, 20, 30", got "${tonesStepsRaw.value}"`);
    }
    tones = { steps, colors: {} };
    for (const t of tonesRaw) attempt(() => {
      if (t.values.length !== steps.length) {
        throw new Error(`${fileName}:${t.line}: tones "$${t.name}" has ${t.values.length} values, steps declares ${steps.length}`);
      }
      const ladder: Record<number, string> = {};
      t.values.forEach((v, i) => {
        const hex = normalizeHex(v);
        if (!hex || !isHex6(hex)) throw new Error(`${fileName}:${t.line}: tones "$${t.name}" value "${v}" is not a 6-digit hex`);
        ladder[steps[i]] = hex;
      });
      tones!.colors[t.name] = ladder;
    });
  });

  // ── Finalise color-families: colors + flat projection (pairs later, after themes) ──
  let colorFamilies: ColorFamilies | undefined;
  if (familiesDeclared) {
    const order = (familiesProps.order ?? 'cycle') as FamilyOrder;
    if (!FAMILY_ORDERS.has(order)) report(`${fileName}: color-families order must be "cycle" or "sequence", got "${order}"`);
    const borrow = (familiesProps.borrow ?? 'both') as FamilyBorrow;
    if (!FAMILY_BORROWS.has(borrow)) report(`${fileName}: color-families borrow must be previous / next / both / none, got "${borrow}"`);
    const distance = familiesProps.distance !== undefined ? Number(familiesProps.distance) : 1;
    if (!Number.isInteger(distance) || distance < 1) report(`${fileName}: color-families distance must be a whole number ≥ 1, got "${familiesProps.distance}"`);
    if (familiesRaw.length === 0) report(`${fileName}: color-families declares no family`);

    /** Comma-separated `$refs` to brand-colors (`shared:`, `photo-fallback:`). */
    const colorRefs = (key: string): Array<{ name: string; hex: string }> =>
      (familiesProps[key] ?? '').split(',').map(r => r.trim()).filter(Boolean).map(ref => {
        if (!ref.startsWith('$')) throw new Error(`${fileName}: color-families ${key} entries must be $refs to brand-colors, got "${ref}"`);
        const found = lookupColorRef(ref.slice(1), brandColors, tones?.colors);
        const hex = found ? normalizeHex(found) : null;
        if (!hex || !isHex6(hex)) throw new Error(`${fileName}: color-families ${key} "${ref}" is not a known 6-digit brand color`);
        return { name: ref.slice(1), hex };
      });
    let shared: Array<{ name: string; hex: string }> = [];
    let photoFallback: Array<{ name: string; hex: string }> = [];
    attempt(() => { shared = colorRefs('shared'); });
    attempt(() => { photoFallback = colorRefs('photo-fallback'); });

    const families: ColorFamily[] = [];
    for (const raw of familiesRaw) attempt(() => {
      const counts: Record<string, number> = {};
      for (const c of raw.colors) counts[c.role] = (counts[c.role] ?? 0) + 1;
      if (counts.core !== 1) throw new Error(`${fileName}:${raw.line}: family "${raw.name}" needs exactly one core color`);
      if ((counts.contrast ?? 0) > 1) throw new Error(`${fileName}:${raw.line}: family "${raw.name}" declares more than one contrast color`);
      const seen: Record<string, number> = {};
      const refs = new Set<FamilyColor>();
      const colors: FamilyColor[] = raw.colors.map(c => {
        if (c.value.startsWith('$')) {
          // A reference to a color declared once elsewhere (shared between families); it doesn't join brandColors again.
          const ref = c.value.slice(1);
          const found = lookupColorRef(ref, brandColors, tones?.colors);
          const hex = found ? normalizeHex(found) : null;
          if (!hex || !isHex6(hex)) throw new Error(`${fileName}:${c.line}: family "${raw.name}" ${c.role} "${c.value}" is not a known 6-digit color`);
          seen[c.role] = (seen[c.role] ?? 0) + 1;
          const color = { role: c.role as FamilyRole, hex, name: ref, key: ref };
          refs.add(color);
          return color;
        }
        const m = c.value.match(/^(#[0-9a-fA-F]{3,6})(?:\s+(.+))?$/);
        const hex = m ? normalizeHex(m[1]) : null;
        if (!m || !hex || !isHex6(hex)) {
          throw new Error(`${fileName}:${c.line}: family "${raw.name}" ${c.role} must be "#HEX", "#HEX  Name" or "$ref", got "${c.value}"`);
        }
        seen[c.role] = (seen[c.role] ?? 0) + 1;
        const generated = `${raw.name.toLowerCase()}-${c.role}${counts[c.role] > 1 ? `-${seen[c.role]}` : ''}`;
        const name = m[2]?.trim() || generated;
        return { role: c.role as FamilyRole, hex, name, key: colorKey(name) };
      });
      for (const c of colors) {
        if (refs.has(c)) continue;
        if (brandColors[c.key]) {
          throw new Error(`${fileName}: family "${raw.name}" color name "${c.name}" collides with an existing brand color`);
        }
        brandColors[c.key] = c.hex;
      }
      families.push({ name: raw.name, ...(raw.season ? { season: raw.season } : {}), colors, pairs: [] });
    }, raw.line);
    // Families without a season next to seasonal ones are hand-picked contexts: off the cycle, never in season.
    const seasonal = familiesRaw.filter(f => f.season !== undefined);
    for (const f of seasonal) {
      const twin = seasonal.find(o => o !== f && o.season === f.season);
      if (twin) report(`${fileName}:${f.line}: families "${twin.name}" and "${f.name}" both name season "${f.season}"`);
    }
    colorFamilies = { order, borrow, distance, shared, ...(photoFallback.length > 0 ? { photoFallback } : {}), families };
    if (borrow !== 'none' && reachCoversAll(cycleMembers(families).length, { order, borrow, distance })) {
      colorWarnings.push(`color-families: borrow "${borrow}" with distance ${distance} reaches every family — the borrow rule has no effect`);
    }
    result.colorFamilies = colorFamilies;
  }

  // Tones belong to a declared color, and that color's own hex sits on its ladder (the anchor).
  if (tones) {
    for (const t of tonesRaw) attempt(() => {
      if (!tones!.colors[t.name]) return; // its ladder did not parse
      const own = brandColors[t.name] ? normalizeHex(brandColors[t.name]) : null;
      if (!own) throw new Error(`${fileName}:${t.line}: tones "$${t.name}" is not a brand color or family color`);
      if (!Object.values(tones!.colors[t.name]).includes(own)) {
        throw new Error(`${fileName}:${t.line}: tones "$${t.name}" must contain its own hex ${own} on one of its steps`);
      }
    });
    result.tones = tones;
  }

  if (problemCount() > colorsFrom) muteUnknownColors();

  // ── Finalise levels: every family × level resolves all slots ──────────────
  if (levelsDeclared) attempt(() => {
    if (!colorFamilies) throw new Error(`${fileName}: levels needs a color-families block`);
    if (levelsRaw.length === 0) throw new Error(`${fileName}: levels declares no level`);
    const names = levelsRaw.map(l => l.name);
    const levelByKey = new Map(levelsRaw.map(l => [l.name.toLowerCase(), l]));
    for (const l of levelsRaw) {
      if (/^(p|a1|a2)$/i.test(l.name)) throw new Error(`${fileName}:${l.line}: level name "${l.name}" is reserved (family shorthand)`);
    }
    const cells: Levels['cells'] = {};
    colorFamilies.families.forEach(family => attempt(() => {
      const raw = familiesRaw.find(f => f.name === family.name)!;
      for (const o of raw.levels) {
        if (!levelByKey.has(o.name.toLowerCase())) throw new Error(`${fileName}:${o.line}: family "${family.name}" overrides unknown level "${o.name}"`);
      }
      let signal: Partial<Record<LevelSlot, RawSlot>> = {};
      if (raw.signal) {
        const parts = raw.signal.value.split('/').map(p => p.trim());
        if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error(`${fileName}:${raw.signal.line}: family "${family.name}" signal must be "signal / on-signal", got "${raw.signal.value}"`);
        signal = { 'signal': { slot: 'signal', value: parts[0], line: raw.signal.line }, 'on-signal': { slot: 'on-signal', value: parts[1], line: raw.signal.line } };
      }
      /** Authored value for a cell: family level override, then family signal, then level default. */
      const authored = (level: RawLevel, slot: LevelSlot): RawSlot | undefined =>
        raw.levels.find(o => o.name.toLowerCase() === level.name.toLowerCase())?.slots.find(s => s.slot === slot)
        ?? signal[slot]
        ?? level.slots.find(s => s.slot === slot);
      const role = (shorthand: string): FamilyColor => {
        const core = family.colors.find(c => c.role === 'core')!;
        const accents = family.colors.filter(c => c.role === 'accent');
        return shorthand === 'p' ? core : shorthand === 'a1' ? accents[0] ?? core : accents[1] ?? core;
      };
      const memo = new Map<string, string>();
      const resolve = (level: RawLevel, slot: LevelSlot, stack: string[]): string => {
        const id = `${level.name.toLowerCase()}.${slot}`;
        const cached = memo.get(id);
        if (cached) return cached;
        if (stack.includes(id)) throw new Error(`${fileName}: family "${family.name}": circular cell reference ${[...stack, id].join(' → ')}`);
        const a = authored(level, slot);
        const where = `family "${family.name}" level ${level.name} ${slot}`;
        if (!a) throw new Error(`${fileName}: ${where} is not set (level default or family override)`);
        if (a.value === 'required') throw new Error(`${fileName}:${a.line}: ${where} is required: set it in family "${family.name}" (level ${level.name})`);
        const at = `${fileName}:${a.line}: ${where}`;
        let hex: string | null = null;
        const short = a.value.match(/^(p|a1|a2)(?:\.(\d+))?$/);
        const cellRef = a.value.match(/^([^$#.\s]+)\.(\S+)$/);
        if (short) {
          const color = role(short[1]);
          if (short[2] === undefined) hex = color.hex;
          else {
            hex = tones?.colors[color.key]?.[Number(short[2])] ?? null;
            if (!hex) throw new Error(`${at}: "${a.value}" — ${color.name} has no tone ${short[2]}`);
          }
        } else if (a.value.startsWith('$')) {
          const found = lookupColorRef(a.value.slice(1), brandColors, tones?.colors);
          hex = found ? normalizeHex(found) : null;
          if (!hex) throw new Error(`${at}: unknown color "${a.value}"`);
        } else if (a.value.startsWith('#')) {
          hex = normalizeHex(a.value);
        } else if (cellRef) {
          const target = levelByKey.get(cellRef[1].toLowerCase());
          if (!target || !(LEVEL_SLOTS as readonly string[]).includes(cellRef[2])) throw new Error(`${at}: "${a.value}" is not a cell (level.slot)`);
          hex = resolve(target, cellRef[2] as LevelSlot, [...stack, id]);
        }
        if (!hex || !isHex6(hex)) throw new Error(`${at}: value "${a.value}" must be p / a1 / a2 [.step], $ref [.step], #HEX or level.slot`);
        memo.set(id, hex);
        return hex;
      };
      cells[family.name] = {};
      for (const level of levelsRaw) attempt(() => {
        const cell = {} as Record<LevelSlot, string>;
        for (const slot of LEVEL_SLOTS) cell[slot] = resolve(level, slot, []);
        cells[family.name][level.name] = cell;
        if (colorRulesDeclared) colorWarnings.push(...levelRuleViolations(family.name, level.name, cell, rules));
      });
    }, familiesRaw.find(f => f.name === family.name)!.line));
    result.levels = { names, cells };
  });
  else if (familiesRaw.some(f => f.signal || f.levels.length > 0)) {
    report(`${fileName}: family signal: / level overrides need a levels block`);
  }

  // Store brand colors (flat projection)
  if (Object.keys(brandColors).length > 0) {
    result.brandColors = brandColors;
    if (Object.keys(brandColorPrint).length > 0) result.brandColorPrint = brandColorPrint;
  }

  // ── Finalise state-colors / color-bounds / adherence overrides ────────────
  if (Object.keys(stateColorsRaw).length > 0) {
    const state: StateColors = {};
    for (const [key, value] of Object.entries(stateColorsRaw)) {
      if (!STATE_KEYS.has(key)) continue; // forward-compat: ignore unknown
      const hex = normalizeHex(value);
      if (!hex) {
        report(`${fileName}: state-colors "${key}" value "${value}" is not a valid hex`);
        continue;
      }
      (state as Record<string, string>)[key] = hex;
    }
    if (Object.keys(state).length > 0) result.stateColors = state;
  }

  if (Object.keys(colorBoundsRaw).length > 0) {
    const bounds: ColorBounds = {};
    if (colorBoundsRaw.light !== undefined) bounds.light = parseFloat(colorBoundsRaw.light);
    if (colorBoundsRaw.dark !== undefined) bounds.dark = parseFloat(colorBoundsRaw.dark);
    if (colorBoundsRaw['saturation-floor'] !== undefined) {
      bounds.saturationFloor = parseFloat(colorBoundsRaw['saturation-floor']);
    }
    result.colorBounds = bounds;
  }

  if (Object.keys(adherenceOverridesRaw).length > 0) {
    const overrides: AdherenceTolerances = {};
    if (adherenceOverridesRaw['hue-tolerance'] !== undefined) {
      overrides.hueTolerance = parseFloat(adherenceOverridesRaw['hue-tolerance']);
    }
    if (adherenceOverridesRaw['sat-tolerance'] !== undefined) {
      overrides.satTolerance = parseFloat(adherenceOverridesRaw['sat-tolerance']);
    }
    if (Object.keys(overrides).length > 0) result.colorAdherenceOverrides = overrides;
  }

  // ── Minimum-structure validation for color-mode: guided ───────────────────
  if (result.colorMode === 'guided' && !(colorFamilies && colorFamilies.families.length >= 2)) attempt(() => {
    if (colorGroups.length === 0) {
      throw new Error(
        `${fileName}: color-mode: guided requires grouped brand-colors syntax or a color-families block with at least two families — flat syntax alone is not sufficient.`,
      );
    }
    const primary = colorGroups.find(g => g.key === 'primary');
    const neutral = colorGroups.find(g => g.key === 'neutral');
    if (!primary) {
      throw new Error(`${fileName}: color-mode: guided requires a "primary" group`);
    }
    if (!neutral) {
      throw new Error(`${fileName}: color-mode: guided requires a "neutral" group`);
    }
    const neutralRoles = new Set(neutral.entries.map(e => e.role).filter(Boolean));
    if (!neutralRoles.has('light')) {
      throw new Error(`${fileName}: color-mode: guided requires neutral group to declare at least role "light"`);
    }
    if (!neutralRoles.has('dark')) {
      throw new Error(`${fileName}: color-mode: guided requires neutral group to declare at least role "dark"`);
    }
    if (primary.entries.length === 0) {
      throw new Error(`${fileName}: color-mode: guided requires primary group to have at least one color`);
    }
  });

  // Finalise inline tokens — resolve $ref values against brandColors, apply optional alpha.
  //
  // Theme slot grammar:
  //   slot: $ref              → resolve ref to hex
  //   slot: $ref 75%          → resolve ref, then apply alpha (rgba)
  //   slot: #HEX              → pass through
  //   slot: #HEX 30%          → apply alpha (rgba)
  //   slot: rgba(...)         → pass through (legacy, discouraged)
  //
  // Alpha is expressed as `<number>%`, 0–100, separated from the base value by exactly one space.
  // 100% emits solid hex (not rgba) to keep output clean.
  //
  // Pair themes: `ground:` + `figure:` (+ optional `text:`) derive every slot not written explicitly.
  const themePairs: Record<string, ThemePair> = {};
  const neutral = colorGroups.find(g => g.key === 'neutral');
  const neutralText = ['dark', 'light']
    .map(role => neutral?.entries.find(e => e.role === role)?.hex)
    .filter((h): h is string => !!h);
  for (const [name, theme] of Object.entries(themes)) attempt(() => {
    if (theme['gradient'] !== undefined) {
      const id = theme['gradient'].split('/').pop()?.replace(/\.[a-z]+$/i, '').toLowerCase() || name.toLowerCase();
      throw new Error(`${fileName}: theme "${name}": gradient: is replaced by a background block (v0.61). Write:\n\nbackground ${id}\n  kind:   gradient\n  src:    ${theme['gradient']}\n  themes: ${name}\n`);
    }
    const pairRaw: Partial<Record<typeof PAIR_KEYS[number], string>> = {};
    for (const key of PAIR_KEYS) {
      if (theme[key] !== undefined) { pairRaw[key] = theme[key]; delete theme[key]; }
    }
    for (const [slot, value] of Object.entries(theme)) {
      attempt(() => { theme[slot] = resolveThemeSlotValue(value, brandColors, fileName, slot, tones?.colors); }, slotLines.get(`${name} ${slot}`));
    }
    if (Object.keys(pairRaw).length === 0) return;
    if (!pairRaw.ground || !pairRaw.figure) {
      throw new Error(`${fileName}: theme "${name}" needs both "ground:" and "figure:" (pair theme), or neither`);
    }
    const solid = (key: string, value: string) => {
      const hex = resolveThemeSlotValue(value, brandColors, fileName, key, tones?.colors);
      if (!isHex6(hex)) throw new Error(`${fileName}: theme "${name}" ${key} must be a solid 6-digit color, got "${value}"`);
      return hex;
    };
    const ground = solid('ground', pairRaw.ground);
    const figure = solid('figure', pairRaw.figure);
    let text: string;
    if (pairRaw.text) {
      text = solid('text', pairRaw.text);
    } else {
      const resolved = resolveTextColor(ground, neutralText, rules);
      text = resolved.text;
      if (!resolved.passes) {
        colorWarnings.push(`theme "${name}": no text color reaches ${rules.text}:1 on ${ground} — using ${text} (${resolved.ratio.toFixed(1)}:1)`);
      }
    }
    themes[name] = { ...derivePairSlots(ground, figure, text), ...theme };
    themePairs[name] = { ground, figure, text };
  }, themeLines.get(name));

  // Family pairs → checked; valid ones become themes named `{Family}-{n}` (n = declared position).
  if (colorFamilies) {
    const config = { order: colorFamilies.order, borrow: colorFamilies.borrow, distance: colorFamilies.distance };
    const toneAnchors = toneAnchorsFrom(tones?.colors, name => {
      const raw = brandColors[name];
      return raw ? normalizeHex(raw) ?? undefined : undefined;
    });
    colorFamilies.families.forEach((family, index) => {
      const raw = familiesRaw.find(f => f.name === family.name)!;
      raw.pairs.forEach((p, n) => attempt(() => {
        const resolve = (value: string) => {
          const found = value.startsWith('$') ? lookupColorRef(value.slice(1), brandColors, tones?.colors) : value;
          const hex = found ? normalizeHex(found) : null;
          if (!hex || !isHex6(hex)) throw new Error(`${fileName}:${p.line}: pair color "${value}" is not a known 6-digit color`);
          return hex;
        };
        const check = checkFamilyPair(resolve(p.ground), resolve(p.figure), index, colorFamilies!, config, rules, neutralText, toneAnchors);
        const themeName = `${family.name}-${n + 1}`;
        if (check.valid) {
          if (themes[themeName]) throw new Error(`${fileName}: family pair theme "${themeName}" collides with an authored theme`);
          themes[themeName] = derivePairSlots(check.ground, check.figure, check.text);
          themePairs[themeName] = { ground: check.ground, figure: check.figure, text: check.text, family: family.name };
          family.pairs.push({ ...check, theme: themeName });
          if (!check.textPasses) {
            colorWarnings.push(`${themeName}: no text color reaches ${rules.text}:1 on ${check.ground} — using ${check.text} (${check.textRatio.toFixed(1)}:1)`);
          }
        } else {
          family.pairs.push(check);
          colorWarnings.push(`${themeName} (${check.ground} / ${check.figure}) rejected: ${check.reasons.join('; ')}`);
        }
      }, p.line));
      if (raw.strong) attempt(() => {
        const { value, line } = raw.strong!;
        const parts = value.split('/').map(p => p.trim());
        if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error(`${fileName}:${line}: family "${family.name}" strong must be "ground / figure", got "${value}"`);
        const [ground, figure] = parts.map(part => {
          const found = part.startsWith('$') ? lookupColorRef(part.slice(1), brandColors, tones?.colors) : part;
          const hex = found ? normalizeHex(found) : null;
          if (!hex || !isHex6(hex)) throw new Error(`${fileName}:${line}: strong color "${part}" is not a known 6-digit color`);
          return hex;
        });
        const pair = family.pairs.find(p => p.theme && p.ground === ground && p.figure === figure);
        if (pair) {
          family.strong = pair.theme;
          // The strong pair is set in its two colors: its text is the figure, also where that misses the text rule.
          const ratio = contrastRatio(ground, figure);
          themes[pair.theme!] = derivePairSlots(ground, figure, figure);
          themePairs[pair.theme!] = { ...themePairs[pair.theme!], text: figure };
          const stale = colorWarnings.findIndex(w => w.startsWith(`${pair.theme}: no text color`));
          if (stale >= 0) colorWarnings.splice(stale, 1);
          pair.text = figure;
          pair.textRatio = ratio;
          pair.textPasses = ratio >= rules.text;
          if (!pair.textPasses) colorWarnings.push(`${pair.theme}: strong pair text ${figure} on ${ground} is ${ratio.toFixed(2)}:1, below ${rules.text}:1`);
        }
        else colorWarnings.push(`${family.name}: strong: ${value} is not one of the family's valid pairs — ignored`);
      }, raw.strong.line);
    });
  }

  // Counter colours default to the label badge's, headline to text-primary.
  for (const theme of Object.values(themes)) {
    if (theme['headline'] === undefined && theme['text-primary'] !== undefined) theme['headline'] = theme['text-primary'];
    if (theme['counter-bg'] === undefined && theme['label-bg'] !== undefined) theme['counter-bg'] = theme['label-bg'];
    if (theme['counter-fg'] === undefined && theme['label-fg'] !== undefined) theme['counter-fg'] = theme['label-fg'];
  }

  // Backgrounds: a gradient names its themes (its colours are theirs);
  // a pattern takes its one colour from the ground, so it fits any theme.
  const backgrounds: ParsedBackgroundDef[] = backgroundsRaw.flatMap(entry => each(entry.line, () => {
    const { id, line, props, points, mesh } = entry;
    const kind = props['kind']?.value;
    if (kind !== 'gradient' && kind !== 'pattern') throw new Error(`${fileName}:${line}: background "${id}" needs "kind: gradient" or "kind: pattern"${kind ? `, got "${kind}"` : ''}`);
    const known = new Set(kind === 'gradient' ? (points || mesh ? ['label', 'kind', 'themes', 'size', 'motion'] : ['label', 'kind', 'themes', 'src', 'motion']) : ['label', 'kind', 'themes', 'generator', 'tone']);
    if (points && kind !== 'gradient') throw new Error(`${fileName}:${points[0]?.line ?? line}: background "${id}" (${kind}) has no points`);
    if (mesh && kind !== 'gradient') throw new Error(`${fileName}:${mesh[0]?.line ?? line}: background "${id}" (${kind}) has no mesh`);
    if (points && mesh) throw new Error(`${fileName}:${mesh[0]?.line ?? line}: background "${id}" has points and a mesh, one of them`);
    for (const [key, { line: l }] of Object.entries(props)) {
      if (!known.has(key)) throw new Error(`${fileName}:${l}: background "${id}" (${kind}) has no "${key}:" (keys: ${[...known].join(', ')})`);
    }
    const def: ParsedBackgroundDef = { id, label: props['label']?.value || id, kind };
    if (props['themes']) {
      const names = props['themes'].value.split(',').map(t => t.trim()).filter(Boolean);
      if (names.length === 0) throw new Error(`${fileName}:${props['themes'].line}: background "${id}" themes: names no theme`);
      for (const t of names) {
        if (!themes[t]) throw new Error(`${fileName}:${props['themes'].line}: background "${id}" names unknown theme "${t}"`);
      }
      def.themes = names;
    } else if (kind === 'gradient') {
      throw new Error(`${fileName}:${line}: background "${id}" is a gradient and needs "themes:", the themes whose colours it carries`);
    }
    if (kind === 'gradient' && mesh) {
      def.mesh = mesh.map(({ value, line: l }) => {
        const row = value.split(/\s+/);
        if (row.some(c => !/^#[0-9a-fA-F]{6}$/.test(c))) throw new Error(`${fileName}:${l}: background "${id}" mesh row must be colours "#RRGGBB #RRGGBB …", got "${value}"`);
        return row.map(c => c.toUpperCase());
      });
      if (def.mesh.length < 2 || def.mesh[0].length < 2) throw new Error(`${fileName}:${mesh[0]?.line ?? line}: background "${id}" mesh needs at least two rows of at least two colours`);
      const bad = mesh.find((_, i) => def.mesh![i].length !== def.mesh![0].length);
      if (bad) throw new Error(`${fileName}:${bad.line}: background "${id}" mesh rows must have the same number of colours (${def.mesh[0].length})`);
    }
    if (kind === 'gradient' && points) {
      if (points.length < 2) throw new Error(`${fileName}:${line}: background "${id}" points: a gradient needs at least two`);
      def.points = points.map(({ value, line: l }) => {
        const m = value.match(/^(#[0-9a-fA-F]{6})\s+at\s+(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%\s+size\s+(\d+(?:\.\d+)?)%$/);
        if (!m) throw new Error(`${fileName}:${l}: background "${id}" point must be "#RRGGBB at X% Y% size S%", got "${value}"`);
        const size = Number(m[4]);
        if (size <= 0) throw new Error(`${fileName}:${l}: background "${id}" point size must be more than 0%`);
        return { color: m[1].toUpperCase(), x: Number(m[2]), y: Number(m[3]), size };
      });
    }
    if (kind === 'gradient' && (points || mesh)) {
      const size = props['size'];
      if (!size) throw new Error(`${fileName}:${line}: background "${id}" needs "size:", the side of its square sheet in px`);
      if (!/^\d+$/.test(size.value) || Number(size.value) <= 0) throw new Error(`${fileName}:${size.line}: background "${id}" size must be whole px, got "${size.value}"`);
      def.size = Number(size.value);
    }
    const motion = kind === 'gradient' ? props['motion'] : undefined;
    if (motion) {
      const m = motion.value.match(/^drift\s+(\d+(?:\.\d+)?)s$/);
      if (!m || Number(m[1]) <= 0) throw new Error(`${fileName}:${motion.line}: background "${id}" motion must be "drift Ns" (seconds for one round), got "${motion.value}"`);
      def.motion = { kind: 'drift', period: Number(m[1]) };
    }
    if (kind === 'gradient' && !points && !mesh) {
      const src = props['src'];
      if (!src) throw new Error(`${fileName}:${line}: background "${id}" needs "src:", the gradient as an image in the brand folder, "points" or "mesh"`);
      if (!/^[^/.][^:]*\.(png|jpe?g|webp)$/i.test(src.value) || src.value.split('/').includes('..')) {
        throw new Error(`${fileName}:${src.line}: background "${id}" src must be a .png, .jpg or .webp path inside the brand folder, got "${src.value}"`);
      }
      def.src = src.value;
    } else if (kind === 'pattern') {
      const gen = props['generator']?.value;
      if (!gen) throw new Error(`${fileName}:${line}: background "${id}" is a pattern and needs "generator:" (e.g. ripples)`);
      if (!/^[a-z][a-z0-9-]*$/.test(gen)) throw new Error(`${fileName}:${props['generator'].line}: background "${id}" generator must be a lowercase id, got "${gen}"`);
      def.generator = gen;
      const tone = props['tone']?.value;
      if (tone !== 'shade' && tone !== 'tint') throw new Error(`${fileName}:${props['tone']?.line ?? line}: background "${id}" needs "tone: shade" or "tone: tint"${tone ? `, got "${tone}"` : ''}`);
      def.tone = tone;
    }
    return def;
  }));

  // Finishes: grain or an image over the whole page. A page has at most one,
  // so two finishes may not cover the same theme.
  const finishes: ParsedFinishDef[] = finishesRaw.flatMap(entry => each(entry.line, () => {
    const { id, line, props } = entry;
    const kind = props['kind']?.value;
    if (kind !== 'grain' && kind !== 'image') throw new Error(`${fileName}:${line}: finish "${id}" needs "kind: grain" or "kind: image"${kind ? `, got "${kind}"` : ''}`);
    const common = ['label', 'kind', 'themes', 'blend', 'opacity'];
    const known = new Set(kind === 'grain' ? [...common, 'amount', 'size'] : [...common, 'src', 'fit', 'scale']);
    for (const [key, { line: l }] of Object.entries(props)) {
      if (!known.has(key)) throw new Error(`${fileName}:${l}: finish "${id}" (${kind}) has no "${key}:" (keys: ${[...known].join(', ')})`);
    }
    const percent = (key: string, min: number): number => {
      const p = props[key];
      const m = p.value.match(/^(\d+(?:\.\d+)?)%$/);
      const n = m ? parseFloat(m[1]) : NaN;
      if (!(n >= min && n <= 100)) throw new Error(`${fileName}:${p.line}: finish "${id}" ${key}: must be a percentage from ${min}% to 100%, got "${p.value}"`);
      return n;
    };
    const cqmin = (key: string): number => {
      const p = props[key];
      const n = /^\d+(?:\.\d+)?$/.test(p.value) ? parseFloat(p.value) : NaN;
      if (!(n > 0)) throw new Error(`${fileName}:${p.line}: finish "${id}" ${key}: must be a number above 0, in cqmin (% of the canvas's shorter side; scale: also takes output pixels, e.g. 475px), got "${p.value}"`);
      return n;
    };
    const blend = props['blend']?.value ?? 'overlay';
    if (!(FINISH_BLENDS as readonly string[]).includes(blend)) throw new Error(`${fileName}:${props['blend'].line}: finish "${id}" blend: must be one of ${FINISH_BLENDS.join(', ')}, got "${blend}"`);
    const def: ParsedFinishDef = { id, label: props['label']?.value || id, kind, blend: blend as FinishBlend, opacity: props['opacity'] ? percent('opacity', 1) : 100 };
    if (props['themes']) {
      const names = props['themes'].value.split(',').map(t => t.trim()).filter(Boolean);
      if (names.length === 0) throw new Error(`${fileName}:${props['themes'].line}: finish "${id}" themes: names no theme`);
      for (const t of names) {
        if (!themes[t]) throw new Error(`${fileName}:${props['themes'].line}: finish "${id}" names unknown theme "${t}"`);
      }
      def.themes = names;
    }
    if (kind === 'grain') {
      if (!props['amount']) throw new Error(`${fileName}:${line}: finish "${id}" is grain and needs "amount:", the share of the surface that carries a grain (e.g. 12%)`);
      if (!props['size']) throw new Error(`${fileName}:${line}: finish "${id}" is grain and needs "size:", one grain in cqmin (e.g. 0.15)`);
      def.amount = percent('amount', 1);
      def.size = cqmin('size');
    } else {
      const src = props['src'];
      if (!src) throw new Error(`${fileName}:${line}: finish "${id}" is an image and needs "src:", the texture in the brand folder`);
      if (!/^[^/.][^:]*\.(png|jpe?g|webp)$/i.test(src.value) || src.value.split('/').includes('..')) {
        throw new Error(`${fileName}:${src.line}: finish "${id}" src must be a .png, .jpg or .webp path inside the brand folder, got "${src.value}"`);
      }
      def.src = src.value;
      const fit = props['fit']?.value;
      if (fit !== 'tile' && fit !== 'cover') throw new Error(`${fileName}:${props['fit']?.line ?? line}: finish "${id}" needs "fit: tile" or "fit: cover"${fit ? `, got "${fit}"` : ''}`);
      def.fit = fit;
      if (fit === 'tile') {
        if (!props['scale']) throw new Error(`${fileName}:${line}: finish "${id}" is tiled and needs "scale:", the width of one tile in cqmin`);
        const px = props['scale'].value.match(/^(\d+(?:\.\d+)?)px$/);
        if (px) {
          if (!(parseFloat(px[1]) > 0)) throw new Error(`${fileName}:${props['scale'].line}: finish "${id}" scale: must be above 0 px, got "${props['scale'].value}"`);
          def.scalePx = parseFloat(px[1]);
        } else def.scale = cqmin('scale');
      } else if (props['scale']) {
        throw new Error(`${fileName}:${props['scale'].line}: finish "${id}" has scale:, but only a tiled image takes one (fit: cover fills the page)`);
      }
    }
    return def;
  }));
  for (let i = 0; i < finishes.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = finishes[j], b = finishes[i];
      const shared = !a.themes || !b.themes ? (a.themes ?? b.themes ?? Object.keys(themes)) : a.themes.filter(t => b.themes!.includes(t));
      if (!a.themes && !b.themes) report(`${fileName}:${finishesRaw.find(f => f.id === b.id)!.line}: finishes "${a.id}" and "${b.id}" both lie on every page; a page has one finish, so give them themes:`);
      if (shared.length > 0) report(`${fileName}:${finishesRaw.find(f => f.id === b.id)!.line}: finishes "${a.id}" and "${b.id}" both lie on theme "${shared[0]}"; a page has one finish`);
    }
  }

  // Rule checks on every theme (only when the brand declares color-rules)
  if (colorRulesDeclared) {
    for (const [name, theme] of Object.entries(themes)) {
      const bg = theme['background'];
      if (!bg || !isHex6(bg)) continue;
      const txt = theme['text-primary'];
      if (txt && isHex6(txt) && contrastRatio(bg, txt) < rules.text && !themePairs[name]) {
        colorWarnings.push(`theme "${name}": text-primary ${txt} on ${bg} is ${contrastRatio(bg, txt).toFixed(1)}:1, below ${rules.text}:1`);
      }
      const fig = theme['logo'];
      if (fig && isHex6(fig) && contrastRatio(bg, fig) < rules.figure && !themePairs[name]?.family) {
        colorWarnings.push(`theme "${name}": logo ${fig} on ${bg} is ${contrastRatio(bg, fig).toFixed(1)}:1, below ${rules.figure}:1`);
      }
    }
  }

  // combine: themes whose grounds and text colors may be put together
  const combined = new Set<string>();
  const combine = combineRaw.flatMap(({ value, line }) => each(line, () => {
    const names = value.split(',').map(t => t.trim()).filter(Boolean);
    if (names.length < 2) throw new Error(`${fileName}:${line}: combine: needs two or more themes, got "${value}"`);
    for (const t of names) {
      if (!themes[t]) throw new Error(`${fileName}:${line}: combine: names unknown theme "${t}"`);
      if (!themes[t]['background']) throw new Error(`${fileName}:${line}: combine: theme "${t}" has no background`);
      if (combined.has(t)) throw new Error(`${fileName}:${line}: combine: names theme "${t}" twice; a theme stands in one line`);
      combined.add(t);
    }
    return names;
  }));
  if (combine.length > 0) result.combine = combine;

  // color-mode: brand starts pages from a declared theme, so it needs at least one.
  if (result.colorMode === 'brand' && Object.keys(themes).length === 0 && !result.levels) {
    report(`${fileName}: color-mode: brand requires at least one theme (a theme block or a valid color-families pair)`);
  }

  if (Object.keys(themes).length > 0) {
    result.themes = themes;
    result.themeDescriptions = themeDescriptions;
  }
  if (Object.keys(themePairs).length > 0) result.themePairs = themePairs;
  if (backgrounds.length > 0) result.backgrounds = backgrounds;
  if (finishes.length > 0) result.finishes = finishes;
  if (colorWarnings.length > 0) result.colorWarnings = colorWarnings;
  if (Object.keys(spacingRaw).length > 0) {
    result.spacing = {
      unit: spacingRaw['unit'] ?? 'cqmin',
      xs: parseFloat(spacingRaw['xs'] ?? '1.5'),
      s:  parseFloat(spacingRaw['s']  ?? '2'),
      m:  parseFloat(spacingRaw['m']  ?? '3'),
      l:  parseFloat(spacingRaw['l']  ?? '5'),
      xl: parseFloat(spacingRaw['xl'] ?? '6.5'),
      ...(spacingRaw['2xl'] !== undefined ? { '2xl': parseFloat(spacingRaw['2xl']) } : {}),
      ...(spacingRaw['3xl'] !== undefined ? { '3xl': parseFloat(spacingRaw['3xl']) } : {}),
    };
  }

  // Finalise dividers — color is always sourced from the active theme's "divider" slot.
  if (Object.keys(dividersRaw).length > 0) {
    const dividers: Record<string, ParsedDividerDef> = {};
    for (const [name, raw] of Object.entries(dividersRaw)) {
      const alignRaw = raw['align'] ?? 'left';
      const align: ParsedDividerDef['align'] =
        alignRaw === 'center' ? 'center' : alignRaw === 'right' ? 'right' : 'left';
      dividers[name] = {
        thickness: parseFloat(raw['thickness'] ?? '0.2'),
        width: raw['width'] ?? '100%',
        spacing: raw['spacing'] ?? 'xs',
        align,
      };
    }
    result.dividers = dividers;
  }

  // Finalise font primitives
  if (fontsRaw.length > 0) {
    const fonts: Record<string, ParsedFontDef> = {};
    for (const { name, props } of fontsRaw) {
      const fontName = props['name'];
      if (!fontName) {
        console.warn(`${fileName}: font block "${name}" missing "name:" property — skipping`);
        continue;
      }
      const rawSource = props['source'];
      const source: ParsedFontDef['source'] =
        rawSource === 'system' ? 'system' : rawSource === 'google' ? 'google' : 'local';
      const fallback = props['fallback'] ?? 'sans-serif';
      const def: ParsedFontDef = { name: fontName, fallback, source };
      if (props['variable']) def.variable = props['variable'];
      if (props['variable-italic']) def.variableItalic = props['variable-italic'];
      const staticInstances: Record<string, string> = {};
      for (const [key, value] of Object.entries(props)) {
        const match = key.match(/^static-(\d{3})(i)?$/);
        if (match) staticInstances[match[1] + (match[2] ?? '')] = value;
      }
      if (Object.keys(staticInstances).length > 0) def.static = staticInstances;
      fonts[name] = def;
    }
    if (Object.keys(fonts).length > 0) result.fonts = fonts;
  }

  // Finalise typographies
  if (Object.keys(typographiesRaw).length > 0) {
    const typographies: Record<string, ParsedTypographyDef> = {};
    for (const [name, raw] of Object.entries(typographiesRaw)) {
      const weight = parseInt(raw['weight'] ?? '400', 10);
      const size = parseFloat(raw['size'] ?? '3');
      const lineHeight = parseLineHeight(raw['lineHeight'] ?? '1.4');
      if (isNaN(weight) || isNaN(size) || isNaN(lineHeight)) {
        console.warn(`${fileName}: typography "${name}" has invalid numeric values — skipping`);
        continue;
      }
      const def: ParsedTypographyDef = { weight, size, lineHeight };
      if (raw['font'] !== undefined) def.font = raw['font'].replace(/^\$/, '');
      if (raw['letterSpacing'] !== undefined) def.letterSpacing = parseFloat(raw['letterSpacing']);
      if (raw['autofit-min'] !== undefined) def.autofitMin = parseFloat(raw['autofit-min']);
      if (raw['autofit-max'] !== undefined) def.autofitMax = parseFloat(raw['autofit-max']);
      if (raw['cap'] !== undefined) checkTypographyKey('cap', raw['cap'], `${fileName}: typography "${name}"`);
      Object.assign(def, typographyExtras(raw));
      if (raw['label'] !== undefined) {
        if (!raw['label']) throw new Error(`${fileName}: typography "${name}": label: names the style, got nothing`);
        def.label = raw['label'];
      }
      if (raw['group'] !== undefined) {
        if (!raw['group']) throw new Error(`${fileName}: typography "${name}": group: names a group of the scale, got nothing`);
        def.group = raw['group'];
      }
      typographies[name] = def;
    }
    result.typographies = typographies;
  }

  const kindProblem = (block: 'roles' | 'spacing', kind: string, kindLine: number, err: unknown): void => {
    const message = err instanceof Error ? err.message : String(err);
    const at = /^[^:\n]*:(\d+): /.exec(message);
    (result.kindProblems ??= []).push({ block, kind, line: at ? Number(at[1]) : kindLine, message });
  };

  // Finalise roles: a role is a name of the use, a style is a size of the brand's scale
  if (rolesRaw.length > 0) {
    const ID = /^[a-z][a-z0-9-]*$/;
    const num = (v: string | undefined, what: string, kind: string, name: string, line: number): number => {
      const n = v === undefined ? NaN : Number(v);
      if (!Number.isFinite(n)) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": ${what} is a number, got "${v ?? ''}"`);
      return n;
    };
    const roles: Record<string, Record<string, ParsedRole>> = {};
    for (const { kind, roles: list, line: kindLine, problem } of rolesRaw) try {
      if (problem) throw new Error(problem);
      if (list.every(r => r.name === 'x' || r.name === 'logo-height' || r.name === 'letter-spacing')) throw new Error(`${fileName}:${kindLine}: roles ${kind} names no role`);
      roles[kind] = {};
      for (const { name, value, line } of list) {
        if (name === 'x') {
          const m = value.match(/^short\/(\d+(?:\.\d+)?)$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: roles ${kind}: x is a share of the short side ("x: short/24"), got "${value}"`);
          (result.rolesX ??= {})[kind] = parseFloat(m[1]);
          continue;
        }
        if (name === 'letter-spacing') {
          const m = value.match(/^(-?\d+(?:\.\d+)?)em$/);
          if (!m) throw new Error(`${fileName}:${line}: roles ${kind}: letter-spacing is a share of the type's size ("letter-spacing: 0.07em"), got "${value}"`);
          (result.rolesLetterSpacing ??= {})[kind] = parseFloat(m[1]);
          continue;
        }
        if (name === 'logo-height') {
          const m = value.match(/^(\d+(?:\.\d+)?)x$/);
          if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: roles ${kind}: logo-height is a count of x ("logo-height: 3x"), got "${value}"`);
          (result.rolesLogoHeight ??= {})[kind] = parseFloat(m[1]);
          continue;
        }
        if (!ID.test(name)) throw new Error(`${fileName}:${line}: roles ${kind}: invalid role name "${name}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (roles[kind][name]) throw new Error(`${fileName}:${line}: roles ${kind}: duplicate role "${name}"`);
        // `[key: value; key; …]`: the keys a typography style takes, read by the style's own functions
        const extraRaw: Record<string, string> = {};
        const rest = value.replace(/\[([^\]]*)\]/g, (_m, inner: string) => {
          for (const part of inner.split(';').map(x => x.trim()).filter(Boolean)) {
            const ci = part.indexOf(':');
            const k = ci === -1 ? part : part.slice(0, ci).trim();
            const v = ci === -1 ? 'true' : part.slice(ci + 1).trim();
            if (!(TYPOGRAPHY_EXTRA_KEYS as readonly string[]).includes(k)) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": "${k}" is no typography key a role takes (${TYPOGRAPHY_EXTRA_KEYS.join(', ')})`);
            if ((k === 'italic' || k === 'uppercase') && ci !== -1 && v !== 'true') throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": ${k} is a flag`);
            checkTypographyKey(k, v, `${fileName}:${line}: roles ${kind}: "${name}"`);
            extraRaw[k] = v;
          }
          return ' ';
        });
        const words = rest.split(/\s+/).filter(Boolean);
        const style = words.shift();
        if (!style) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}" names no style`);
        if (!result.typographies?.[style]) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": style "${style}" is no typography of the brand`);
        const role: ParsedRole = { style };
        while (words.length) {
          const word = words.shift()!;
          if (word === 'font') {
            const key = words.shift();
            if (!key || !(key in (result.fonts ?? {}))) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": font "${key ?? ''}" is not a font of the brand`);
            role.font = key.replace(/^\$/, '');
          } else if (word === 'weight') {
            role.weight = num(words.shift(), 'weight', kind, name, line);
          } else if (word === 'spacing') {
            role.letterSpacing = num(words.shift(), 'spacing', kind, name, line);
          } else if (word === 'autofit') {
            const a = words.shift()?.match(/^(\d+(?:\.\d+)?)x$/);
            const b = words.shift()?.match(/^(\d+(?:\.\d+)?)x$/);
            if (!a || !b || parseFloat(a[1]) <= 0 || parseFloat(b[1]) < parseFloat(a[1])) throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": autofit is two heights in x, the smaller first (e.g. "autofit 1.5x 3x")`);
            role.autofit = [parseFloat(a[1]), parseFloat(b[1])];
          } else {
            throw new Error(`${fileName}:${line}: roles ${kind}: "${name}": unknown word "${word}" (expected font, weight, spacing or autofit)`);
          }
        }
        Object.assign(role, typographyExtras(extraRaw));
        if (extraRaw['lineHeight'] !== undefined) role.lineHeight = parseLineHeight(extraRaw['lineHeight']);
        roles[kind][name] = role;
      }
    } catch (err) {
      // A kind that is refused is left out and named (`kindProblems`): the file and every other kind stay readable
      delete roles[kind];
      for (const own of [result.rolesX, result.rolesLetterSpacing, result.rolesLogoHeight]) if (own) delete own[kind];
      kindProblem('roles', kind, kindLine, err);
    }
    result.roles = roles;
  }

  // Finalise spacing by kind of use: each token a count of the kind's x
  if (kindSpacingRaw.length > 0) {
    const byKind: Record<string, Record<string, number>> = {};
    for (const { kind, tokens, line: kindLine, problem } of kindSpacingRaw) try {
      if (problem) throw new Error(problem);
      if (!tokens.length) throw new Error(`${fileName}:${kindLine}: spacing ${kind} names no token`);
      byKind[kind] = {};
      for (const { name, value, line } of tokens) {
        if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`${fileName}:${line}: spacing ${kind}: invalid token "${name}" (lowercase letters, digits and hyphens, starting with a letter)`);
        if (name in byKind[kind]) throw new Error(`${fileName}:${line}: spacing ${kind}: duplicate token "${name}"`);
        const m = value.match(/^(\d+(?:\.\d+)?)x$/);
        if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: spacing ${kind}: "${name}" is a count of x ("${name}: 0.75x"), got "${value}"`);
        byKind[kind][name] = parseFloat(m[1]);
      }
    } catch (err) {
      delete byKind[kind];
      kindProblem('spacing', kind, kindLine, err);
    }
    result.spacingByKind = byKind;
  }

  // Finalise brand-declared assets
  const parsePercent = (v: string): number => parseFloat(v);
  const toAssetDef = (raw: { id: string; props: Record<string, string> }): ParsedAssetDef => {
    const def: ParsedAssetDef = { id: raw.id, label: raw.props['label'] ?? raw.id, src: raw.props['src'] ?? '' };
    if (raw.props['aspect']) def.aspectRatio = parseFloat(raw.props['aspect']);
    if (raw.props['scale']) def.scale = parseFloat(raw.props['scale']);
    if (raw.props['lottie']) def.lottieSrc = raw.props['lottie'];
    if (raw.props['animated'] === 'true') def.animated = true;
    if (raw.props['loop'] === 'true') def.loop = true;
    if (raw.props['gltf']) def.gltfSrc = raw.props['gltf'];
    if (raw.props['generator']) def.generator = raw.props['generator'];
    const folders = def.src.split('/').slice(1, -1);
    if (folders.length === 1) def.section = folders[0].normalize('NFC');
    // A photo's or video's file, section and subsection come from the folder (`photoLibrary`, `videoLibrary`); the block holds facts only.
    if (raw.props['when']) def.when = raw.props['when'];
    for (const key of ['framing', 'place', 'person', 'group', 'work', 'taken'] as const) {
      if (raw.props[key]) def[key] = raw.props[key];
    }
    const focus = raw.props['focus'];
    if (focus) def.focus = focus === 'none' ? null : (() => { const [x, y] = focus.split(/\s+/).map(parsePercent); return { x, y }; })();
    const horizon = raw.props['horizon'];
    if (horizon) def.horizon = horizon === 'none' ? null : parsePercent(horizon);
    // generator-params are stored as "generator-params.KEY" by the sub-block parser.
    const paramEntries: [string, number][] = [];
    for (const [k, v] of Object.entries(raw.props)) {
      if (k.startsWith('generator-params.')) {
        const paramKey = k.slice('generator-params.'.length);
        const n = parseFloat(v);
        if (!Number.isNaN(n)) paramEntries.push([paramKey, n]);
      }
    }
    if (paramEntries.length > 0) def.generatorParams = Object.fromEntries(paramEntries);
    // align-* sub-blocks are stored as "align-left.src" / "align-left.aspect".
    for (const align of ['left', 'center', 'right'] as const) {
      const src = raw.props[`align-${align}.src`];
      if (!src) continue;
      const aspect = raw.props[`align-${align}.aspect`];
      def.alignVariants = { ...def.alignVariants, [align]: { src, ...(aspect ? { aspectRatio: parseFloat(aspect) } : {}) } };
    }
    return def;
  };
  const photoOnly = ['when', 'framing', 'place', 'person', 'group', 'work', 'taken', 'focus', 'horizon'];
  for (const [kind, arr] of [['logo', logosRaw], ['video', videosRaw], ['illustration', illustrationsRaw]] as const) {
    for (const key of photoOnly) {
      const a = arr.find(r => r.props[key]);
      if (a && key === 'group') { report(`${fileName}: ${kind} "${a.id}": group: names a .group and is for photos only; a library section is the subfolder since v0.46`, assetLines.get(`${kind} ${a.id}`)); continue; }
      if (a) report(`${fileName}: ${kind} "${a.id}": ${key}: is for photos only`, assetLines.get(`${kind} ${a.id}`));
    }
  }
  // The library section is the subfolder, never a key.
  // A photo or video names no file at all: its file is media/photos/…/<id>.<ext> or media/videos/…/<id>.<ext>,
  // found by `photoLibrary` and `videoLibrary`.
  for (const [kind, arr, since, ext] of [['photo', photosRaw, 'v0.46', 'jpg'], ['video', videosRaw, 'v0.52', 'mp4']] as const) {
    for (const p of arr) {
      if (p.props['src'] !== undefined) report(`${fileName}: ${kind} "${p.id}": src: is gone since ${since}; the file name is the id, put the file at media/${kind}s/${p.id}.${ext} or in a folder below media/${kind}s/`, assetLines.get(`${kind} ${p.id}`));
      if (!/^[a-z][a-z0-9-]*$/.test(p.id)) report(`${fileName}: ${kind} "${p.id}": the id is the file name and must be lowercase kebab-case`, assetLines.get(`${kind} ${p.id}`));
    }
  }
  for (const [kind, arr] of [['logo', logosRaw], ['photo', photosRaw], ['video', videosRaw], ['illustration', illustrationsRaw]] as const) {
    for (const a of arr) {
      if (a.props['section'] !== undefined) report(`${fileName}: ${kind} "${a.id}": section: is gone since v0.46; the section is the subfolder, put the file in ${kind === 'illustration' ? 'its folder' : kind === 'logo' ? 'logos' : `media/${kind}s`}/<section>/`, assetLines.get(`${kind} ${a.id}`));
      const src = a.props['src'] ?? '';
      if (src.split('/').length > 3) report(`${fileName}: ${kind} "${a.id}": src: "${src}" is nested too deep; one subfolder (the section) is the limit`, assetLines.get(`${kind} ${a.id}`));
    }
  }
  for (const p of photosRaw) attempt(() => {
    // when:, person:, group: and work: name .time, .person, .group and .work entries; `checkBrand` resolves them
    for (const key of ['when', 'person', 'group', 'work'] as const) {
      const value = p.props[key];
      if (value && !/^[a-z][a-z0-9-]*$/.test(value)) throw new Error(`${fileName}: photo "${p.id}": ${key}: must be an id (lowercase kebab-case), got "${value}"${key === 'group' ? ' (a library section is the subfolder since v0.46)' : ''}`);
    }
    const taken = p.props['taken'];
    if (taken && !/^\d{4}-\d{2}-\d{2}$/.test(taken)) throw new Error(`${fileName}: photo "${p.id}": taken: must be YYYY-MM-DD, got "${taken}"`);
    const framing = p.props['framing'];
    if (framing && !framingsRaw.some(f => f.id === framing)) throw new Error(`${fileName}: photo "${p.id}" references unknown framing "${framing}"`);
    const focus = p.props['focus'];
    if (focus && focus !== 'none' && !/^\d+(\.\d+)?%\s+\d+(\.\d+)?%$/.test(focus)) throw new Error(`${fileName}: photo "${p.id}": focus: must be "X% Y%" or "none", got "${focus}"`);
    const horizon = p.props['horizon'];
    if (horizon && horizon !== 'none' && !/^\d+(\.\d+)?%$/.test(horizon)) throw new Error(`${fileName}: photo "${p.id}": horizon: must be "N%" or "none", got "${horizon}"`);
    for (const v of [...(focus && focus !== 'none' ? focus.split(/\s+/) : []), ...(horizon && horizon !== 'none' ? [horizon] : [])]) {
      if (parsePercent(v) > 100) throw new Error(`${fileName}: photo "${p.id}": ${v} is above 100%`);
    }
  }, assetLines.get(`photo ${p.id}`));

  if (logosRaw.length > 0 || photosRaw.length > 0 || videosRaw.length > 0 || illustrationsRaw.length > 0) {
    result.assets = {};
    if (logosRaw.length > 0) result.assets.logos = logosRaw.map(toAssetDef);
    if (photosRaw.length > 0) result.assets.photos = photosRaw.map(toAssetDef);
    if (videosRaw.length > 0) result.assets.videos = videosRaw.map(toAssetDef);
    if (illustrationsRaw.length > 0) result.assets.illustrations = illustrationsRaw.map(toAssetDef);
  }

  // Finalise label / cta badge styles
  const parseBadgeStyle = (raw: Record<string, string>, defaults: ParsedBadgeStyle): ParsedBadgeStyle => {
    const padding = (() => {
      const p = raw['padding'];
      if (!p) return defaults.padding;
      const nums = p.split(/\s+/).map(parseFloat).filter(n => !isNaN(n));
      if (nums.length === 1) return [nums[0], nums[0], nums[0], nums[0]] as [number, number, number, number];
      if (nums.length === 2) return [nums[0], nums[1], nums[0], nums[1]] as [number, number, number, number];
      if (nums.length === 3) return [nums[0], nums[1], nums[2], nums[1]] as [number, number, number, number];
      if (nums.length >= 4) return [nums[0], nums[1], nums[2], nums[3]] as [number, number, number, number];
      return defaults.padding;
    })();
    const radius = raw['radius'] !== undefined ? parseFloat(raw['radius']) : defaults.radius;
    return { padding, radius: isNaN(radius) ? defaults.radius : radius };
  };
  if (Object.keys(labelRaw).length > 0) {
    result.label = parseBadgeStyle(labelRaw, { padding: [0.89, 1.78, 1.24, 1.78], radius: 0 });
  }
  if (Object.keys(ctaRaw).length > 0) {
    result.cta = parseBadgeStyle(ctaRaw, { padding: [1.42, 4.44, 1.42, 4.44], radius: 999 });
  }

  if (numberMarkLine) {
    const number = (key: 'weight' | 'diameter' | 'digit') => {
      const entry = numberMarkRaw[key];
      if (!entry) return NUMBER_MARK_DEFAULTS[key];
      const n = Number(entry.value);
      if (Number.isFinite(n) && n > 0) return n;
      report(`${fileName}:${entry.line}: number-mark ${key}: needs a number above 0, got "${entry.value}"`);
      return NUMBER_MARK_DEFAULTS[key];
    };
    const face = numberMarkRaw['font'];
    const font = face?.value.replace(/^\$/, '');
    if (face && !result.fonts?.[font!]) report(`${fileName}:${face.line}: number-mark font: "${face.value}" is no font of the brand`);
    result.numberMark = { ...(font ? { font } : {}), weight: number('weight'), diameter: number('diameter'), digit: number('digit') };
  }

  // Finalise icon set — font glyphs need a declared font (bare `font U+…` → first font).
  if (iconsDeclared) {
    if (icons.length === 0 && !failedUnder(lines, /^icons\b/)) report(`${fileName}: icons block is empty`);
    const fontNames = Object.keys(result.fonts ?? {});
    for (const icon of icons) {
      if (icon.source.kind !== 'font') continue;
      if (!icon.source.font) {
        if (fontNames.length === 0) report(`${fileName}: icon "${icon.id}" uses a font glyph, but no font block is declared`);
        icon.source.font = fontNames[0];
      } else if (!fontNames.includes(icon.source.font)) {
        report(`${fileName}: icon "${icon.id}" references unknown font "$${icon.source.font}"`);
      }
    }
    result.icons = icons;
  }

  // Finalise counter component
  if (counterDeclared) {
    const known = new Set(['format', 'typography', 'shape', 'size', 'padding']);
    for (const [key, { line }] of Object.entries(counterRaw)) {
      if (!known.has(key)) report(`${fileName}:${line}: unknown counter property "${key}"`);
    }
    const formats: CounterFormat[] = ['1', '01', '1.', '(1)', 'i'];
    const shapes: CounterShape[] = ['none', 'circle', 'square', 'pill'];
    const em = (key: string, fallback: number): number => {
      const entry = counterRaw[key];
      if (!entry) return fallback;
      const m = entry.value.match(/^(\d+(?:\.\d+)?)(?:em)?$/);
      if (!m) { report(`${fileName}:${entry.line}: counter ${key} must be a number in em (e.g. "1.2em"), got "${entry.value}"`); return fallback; }
      return parseFloat(m[1]);
    };
    const format = counterRaw['format']?.value ?? '1';
    if (!formats.includes(format as CounterFormat)) {
      report(`${fileName}:${counterRaw['format'].line}: counter format must be one of ${formats.join(' | ')}, got "${format}"`);
    }
    const shape = counterRaw['shape']?.value ?? 'circle';
    if (!shapes.includes(shape as CounterShape)) {
      report(`${fileName}:${counterRaw['shape'].line}: counter shape must be one of ${shapes.join(' | ')}, got "${shape}"`);
    }
    const counter: ParsedCounterDef = {
      format: format as CounterFormat,
      shape: shape as CounterShape,
      size: em('size', 1),
      padding: em('padding', 0.2),
    };
    const typo = counterRaw['typography'];
    if (typo) {
      if (!result.typographies?.[typo.value]) report(`${fileName}:${typo.line}: counter typography "${typo.value}" is not a declared typography`);
      counter.typography = typo.value;
    }
    result.counter = counter;
  }

  // Finalise print measures
  if (printDeclared) {
    const measures = { margin: 'margin', gutter: 'gutter', 'logo-height': 'logoHeight', 'clear-space': 'clearSpace' } as const;
    const known = new Set(['x', 'logo', 'spacers', 'lines', ...Object.keys(measures)]);
    for (const [key, { line }] of Object.entries(printRaw)) {
      if (key === 'roles' || key === 'steps') throw new Error(`${fileName}:${line}: print takes no ${key}: a type size for print is "cap:" on a typography style`);
      if (!known.has(key)) throw new Error(`${fileName}:${line}: unknown print property "${key}"`);
    }
    const inX = (key: string, value: string, line: number): number => {
      const m = value.match(/^(\d+(?:\.\d+)?)x$/);
      if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${line}: print ${key} is a count of x (e.g. "1.5x"), got "${value}"`);
      return parseFloat(m[1]);
    };
    const print: ParsedPrintDef = {};
    const x = printRaw['x'];
    if (x) {
      const m = x.value.match(/^short\s*\/\s*(\d+(?:\.\d+)?)$/);
      if (!m || parseFloat(m[1]) <= 0) throw new Error(`${fileName}:${x.line}: print x is a share of the sheet's short side (e.g. "short/30"), got "${x.value}"`);
      print.unit = parseFloat(m[1]);
    }
    for (const [key, field] of Object.entries(measures) as [keyof typeof measures, (typeof measures)[keyof typeof measures]][]) {
      const entry = printRaw[key];
      if (!entry) continue;
      // The margin may have a floor in mm: max(<count of x>, <length>)
      const floored = entry.value.match(/^max\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/);
      if (floored && key !== 'margin') throw new Error(`${fileName}:${entry.line}: print ${key} takes no max(): only the margin has a floor`);
      print[field] = inX(key, floored ? floored[1] : entry.value, entry.line);
      if (floored) {
        const mm = floored[2].match(/^(\d+(?:\.\d+)?)mm$/);
        if (!mm || parseFloat(mm[1]) <= 0) throw new Error(`${fileName}:${entry.line}: print margin's floor is a length in mm (e.g. "max(2x, 6mm)"), got "${floored[2]}"`);
        print.marginMinMm = parseFloat(mm[1]);
      }
    }
    const spacers = printRaw['spacers'];
    if (spacers) {
      print.spacers = spacers.value.split(',').map(v => inX('spacers', v.trim(), spacers.line));
      if (print.spacers.some((v, n, all) => n > 0 && v <= all[n - 1])) throw new Error(`${fileName}:${spacers.line}: print spacers must be ascending, got "${spacers.value}"`);
    }
    const lines = printRaw['lines'];
    if (lines) {
      print.lines = lines.value.split(',').map(v => {
        const m = v.trim().match(/^(\d+)l$/);
        if (!m || Number(m[1]) < 1) throw new Error(`${fileName}:${lines.line}: print lines is a count of lines (e.g. "1l, 2l, 4l"), got "${v.trim()}"`);
        return Number(m[1]);
      });
      if (print.lines.some((v, n, all) => n > 0 && v <= all[n - 1])) throw new Error(`${fileName}:${lines.line}: print lines must be ascending, got "${lines.value}"`);
    }
    const logo = printRaw['logo'];
    if (logo) {
      if (!result.assets?.logos?.some(l => l.id === logo.value)) throw new Error(`${fileName}:${logo.line}: print logo "${logo.value}" is not a declared logo`);
      print.logo = logo.value;
    }
    if (print.unit === undefined) {
      const first = Object.entries(printRaw).find(([key]) => key in measures || key === 'spacers');
      if (first) throw new Error(`${fileName}:${first[1].line}: print ${first[0]} is in x, the block names no x (e.g. "x: short/30")`);
    }
    result.print = print;
  }
  const capped = Object.entries(result.typographies ?? {}).find(([, t]) => t.cap !== undefined);
  if (capped && result.print?.unit === undefined) throw new Error(`${fileName}: typography "${capped[0]}": cap is in x, the brand has no print block with an x (e.g. "x: short/30")`);

  // Finalise camera defaults
  if (cameraDeclared) {
    const known = new Set(['facing', 'grid']);
    for (const [key, { line }] of Object.entries(cameraRaw)) {
      if (!known.has(key)) report(`${fileName}:${line}: unknown camera property "${key}"`);
    }
    const facing = cameraRaw['facing']?.value ?? 'rear';
    if (facing !== 'front' && facing !== 'rear') {
      report(`${fileName}:${cameraRaw['facing'].line}: camera facing must be front | rear, got "${facing}"`);
    }
    const camera: ParsedCameraDef = { facing: facing as ParsedCameraDef['facing'] };
    const g = cameraRaw['grid'];
    if (g) {
      // "3" → 3 × 3, "3 4" → 3 rows × 4 columns
      const nums = g.value.split(/\s+/).map(Number);
      const [rows, cols = rows] = nums;
      if (nums.length > 2 || ![rows, cols].every(n => Number.isInteger(n) && n >= 2 && n <= 12)) {
        report(`${fileName}:${g.line}: camera grid must be "N" or "ROWS COLS" (2–12), got "${g.value}"`);
      }
      camera.grid = { rows, cols };
    }
    result.camera = camera;
  }

  // Finalise location
  if (locationDeclared) {
    const known = new Set(['name', 'latitude', 'longitude']);
    for (const [key, { line }] of Object.entries(locationRaw)) {
      if (!known.has(key)) report(`${fileName}:${line}: unknown location property "${key}"`);
    }
    for (const key of known) {
      if (!locationRaw[key]?.value && !failedKey(key)) report(`${fileName}: location needs ${key}:`);
    }
    const degrees = (key: 'latitude' | 'longitude', limit: number) => {
      if (!locationRaw[key]?.value) return 0;
      const { value, line } = locationRaw[key];
      const n = Number(value);
      if (!/^-?\d+(\.\d+)?$/.test(value) || Math.abs(n) > limit) {
        report(`${fileName}:${line}: location ${key} must be decimal degrees (−${limit} to ${limit}), got "${value}"`);
      }
      return n;
    };
    result.location = { name: locationRaw['name']?.value, latitude: degrees('latitude', 90), longitude: degrees('longitude', 180) };
  }

  // Finalise photo treatment
  if (photoLookDeclared) {
    const keys: PhotoLookKey[] = ['saturation', 'contrast', 'warmth', 'fade', 'mono', 'duotone'];
    for (const [key, { line }] of Object.entries(photoLookRaw)) {
      if (key !== 'fixed' && key !== 'scrim' && key !== 'scrim-padding' && key !== 'scrim-gap' && key !== 'scrim-ground' && key !== 'scrim-opacity' && !keys.includes(key as PhotoLookKey)) report(`${fileName}:${line}: unknown photo-look property "${key}"`);
    }
    const int = (key: string, min: number, max: number): number => {
      const p = photoLookRaw[key];
      if (!p) return 0;
      const n = Number(p.value);
      if (!/^[+-]?\d+$/.test(p.value) || n < min || n > max) {
        report(`${fileName}:${p.line}: photo-look ${key} must be an integer from ${min} to ${max}, got "${p.value}"`);
      }
      return n;
    };
    const look: ParsedPhotoLookDef = {
      saturation: int('saturation', -100, 100),
      contrast: int('contrast', -100, 100),
      warmth: int('warmth', -100, 100),
      fade: int('fade', 0, 100),
      mono: false,
      fixed: [],
    };
    const mono = photoLookRaw['mono'];
    if (mono) {
      if (mono.value !== '') report(`${fileName}:${mono.line}: photo-look mono is a flag and takes no value`);
      look.mono = true;
    }
    const duo = photoLookRaw['duotone'];
    if (duo) {
      if (mono) report(`${fileName}:${duo.line}: photo-look cannot be both mono and duotone`);
      const refs = duo.value.split(/\s+/);
      if (refs.length !== 2) report(`${fileName}:${duo.line}: photo-look duotone must be "SHADOW HIGHLIGHT", got "${duo.value}"`);
      const [shadow, highlight] = refs.map(ref => {
        const found = ref.startsWith('$') ? lookupColorRef(ref.slice(1), brandColors, tones?.colors) : ref;
        if (!found) {
          report(`${fileName}:${duo.line}: photo-look duotone references unknown brand color "${ref}"`);
          return ref;
        }
        const hex = normalizeHex(found);
        if (!hex) report(`${fileName}:${duo.line}: photo-look duotone colors must be $ref or #HEX, got "${ref}"`);
        return hex ?? ref;
      });
      look.duotone = { shadow, highlight };
    }
    const fixed = photoLookRaw['fixed'];
    if (fixed) {
      for (const key of fixed.value.split(/\s+/)) {
        if (!keys.includes(key as PhotoLookKey)) report(`${fileName}:${fixed.line}: photo-look fixed lists unknown key "${key}"`);
        if (!photoLookRaw[key]) report(`${fileName}:${fixed.line}: photo-look fixed lists "${key}", which is not set`);
        look.fixed.push(key as PhotoLookKey);
      }
    }
    const scrim = photoLookRaw['scrim'];
    if (scrim) {
      const m = /^(\d+)%$/.exec(scrim.value);
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 100) {
        report(`${fileName}:${scrim.line}: photo-look scrim must be a percentage from 1% to 100%, got "${scrim.value}"`);
      }
      look.scrim = Number(m?.[1]);
    }
    const scrimPadding = photoLookRaw['scrim-padding'];
    if (scrimPadding) {
      const parts = scrimPadding.value.split(/\s+/);
      if (parts.length > 4 || !parts.every(p => /^\d+(\.\d+)?$/.test(p))) {
        report(`${fileName}:${scrimPadding.line}: photo-look scrim-padding must be 1 to 4 numbers (top right bottom left, in cqmin), got "${scrimPadding.value}"`);
      }
      const n = parts.map(Number);
      look.scrimPadding = [n[0], n[1] ?? n[0], n[2] ?? n[0], n[3] ?? n[1] ?? n[0]];
    }
    const scrimGap = photoLookRaw['scrim-gap'];
    if (scrimGap) {
      if (!/^\d+(\.\d+)?$/.test(scrimGap.value)) report(`${fileName}:${scrimGap.line}: photo-look scrim-gap must be a number (cqmin), got "${scrimGap.value}"`);
      look.scrimGap = Number(scrimGap.value);
    }
    const scrimGround = photoLookRaw['scrim-ground'];
    if (scrimGround) {
      if (scrimGround.value !== 'background' && scrimGround.value !== 'figure') report(`${fileName}:${scrimGround.line}: photo-look scrim-ground must be background or figure, got "${scrimGround.value}"`);
      look.scrimGround = scrimGround.value as ParsedPhotoLookDef['scrimGround'];
    }
    const scrimOpacity = photoLookRaw['scrim-opacity'];
    if (scrimOpacity) {
      const m = /^(\d+)%$/.exec(scrimOpacity.value);
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 100) {
        report(`${fileName}:${scrimOpacity.line}: photo-look scrim-opacity must be a percentage from 1% to 100%, got "${scrimOpacity.value}"`);
      }
      look.scrimOpacity = Number(m?.[1]);
    }
    result.photoLook = look;
  }

  // Finalise framing modules
  if (framingsRaw.length > 0) {
    const known = new Set(['label', 'horizon', 'description', 'caption', 'goals']);
    result.framings = framingsRaw.map(({ id, line, props }) => {
      for (const [key, { line: l }] of Object.entries(props)) {
        if (!known.has(key)) report(`${fileName}:${l}: unknown framing property "${key}"`);
      }
      const h = props['horizon'];
      if (!h && !failedKey('horizon')) report(`${fileName}:${line}: framing "${id}" needs "horizon: N%" or "horizon: none"`);
      let horizon: number | null = null;
      if (h && h.value !== 'none') {
        const m = h.value.match(/^(\d+(?:\.\d+)?)%$/);
        const n = m ? parseFloat(m[1]) : NaN;
        if (!(n > 0 && n < 100)) report(`${fileName}:${h.line}: framing horizon must be a percentage between 0% and 100% or "none", got "${h.value}"`);
        horizon = n;
      }
      const def: ParsedFramingDef = { id, label: props['label']?.value || id, horizon };
      if (props['description']?.value) def.description = props['description'].value;
      if (props['caption']?.value) def.caption = props['caption'].value;
      if (props['goals']?.value) def.goals = props['goals'].value.split(',').map(g => g.trim()).filter(Boolean);
      return def;
    });
  }

  // Validate required fields
  const required: (keyof ParsedBrand)[] = ['id', 'name', 'language', 'locale'];
  for (const field of required) {
    if (!result[field] && !failedKey(field)) {
      report(`${fileName}: missing required field "${field}"`);
    }
  }

  if (warnings.length > 0) result.warnings = warnings;
  return result as ParsedBrand;
}

// ── Cross-file checks ─────────────────────────────────────────────────────────

/** Image files a photo library may hold. */
export const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif'] as const;
/** Video files a video library may hold. */
export const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm'] as const;

function mediaLibrary(kind: 'photo' | 'video', extensions: readonly string[], declared: ParsedAssetDef[] | undefined, files: string[], fileName: string): ParsedAssetDef[] {
  const folder = `media/${kind}s`;
  const byId = new Map<string, { src: string; section?: string; subsection?: string }>();
  for (const raw of files) {
    const path = raw.normalize('NFC');
    const parts = path.split('/');
    const name = parts[parts.length - 1];
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    if (!extensions.includes(ext)) throw new Error(`${fileName}: ${folder}/${path}: not a ${kind} (${extensions.join(', ')})`);
    const id = name.slice(0, dot);
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`${fileName}: ${folder}/${path}: the file name is the ${kind}'s id and must be lowercase kebab-case (e.g. ${kind === 'photo' ? 'glas-am-fenster' : 'in-the-woods'}.${ext})`);
    if (parts.length > 3) throw new Error(`${fileName}: ${folder}/${path}: nested too deep; two folders below ${folder}/ are the limit`);
    const other = byId.get(id);
    if (other) throw new Error(`${fileName}: ${folder}/${path} and ${other.src} have the same name; a ${kind}'s file name is its id and must be unique`);
    byId.set(id, { src: `${folder}/${path}`, ...(parts.length > 1 ? { section: parts[0] } : {}), ...(parts.length > 2 ? { subsection: parts[1] } : {}) });
  }
  const out: ParsedAssetDef[] = [];
  for (const d of declared ?? []) {
    const file = byId.get(d.id);
    if (!file) throw new Error(`${fileName}: ${kind} "${d.id}" has no file; put ${kind === 'photo' ? `${d.id}.jpg (or .png, .webp…)` : `${d.id}.mp4 (or .mov, .webm)`} below ${folder}/`);
    const { section: _s, subsection: _ss, ...facts } = d;
    out.push({ ...facts, ...file });
    byId.delete(d.id);
  }
  for (const [id, file] of byId) out.push({ id, label: id, ...file });
  return out;
}

/**
 * The brand's photo library: every image file below `media/photos/`, its id the file name without extension.
 * `files` are paths relative to `media/photos/` (`media/photos/index.json`, written by `brand-intent media`),
 * e.g. `"Tasting/notizen.jpg"`. Up to two folder levels: the first is the `section`, the second the
 * `subsection`, both named as written. A `photo <id>` block adds facts (label, work, focus…) to the file of
 * that name; a file without one is in the library with its id as label.
 *
 * Order: declared photos in declaration order, then the rest in `files` order.
 * Throws on a declared photo without a file, a file name that is no id, two files with one name,
 * or a third folder level.
 */
export function photoLibrary(declared: ParsedAssetDef[] | undefined, files: string[], fileName: string): ParsedAssetDef[] {
  return mediaLibrary('photo', PHOTO_EXTENSIONS, declared, files, fileName);
}

/** The brand's video library: every video file below `media/videos/` (`media/videos/index.json`), by the
 *  rules of `photoLibrary`. A `video <id>` block adds a label or `loop` to the file of that name. */
export function videoLibrary(declared: ParsedAssetDef[] | undefined, files: string[], fileName: string): ParsedAssetDef[] {
  return mediaLibrary('video', VIDEO_EXTENSIONS, declared, files, fileName);
}

/** Checks a brand against its fact files. Returns problems as "file: message"; empty when it fits.
 *  `time`: the brand's `.time`, or `null` when it has none (then every `when:` and `season:` is unknown);
 *  undefined = not checked. `people`, `groups`, `works`: the brand's `.person`, `.group` and `.work` files
 *  (empty = none); undefined = not checked. */
export function checkBrand(
  brand: Pick<ParsedBrand, 'colorFamilies' | 'assets'>,
  facts: { time?: ParsedTime | null; people?: ParsedPerson[]; groups?: ParsedGroup[]; works?: ParsedWork[] },
  fileName: string,
): string[] {
  const problems: string[] = [];
  const say = (msg: string) => problems.push(`${fileName}: ${msg}`);
  const photos = brand.assets?.photos ?? [];

  if (facts.time !== undefined) {
    const time = facts.time;
    const noTime = ' (the brand has no .time)';
    for (const f of brand.colorFamilies?.families ?? []) {
      if (f.season && !time?.seasons.some(s => s.name === f.season)) say(`family "${f.name}": season "${f.season}" is not in the .time${time ? '' : noTime}`);
    }
    for (const p of photos) {
      if (p.when && !(time && timeEntryNames(time).includes(p.when))) say(`photo "${p.id}": when "${p.when}" is not in the .time${time ? '' : noTime}`);
    }
  }

  if (facts.people !== undefined) {
    const people = new Map(facts.people.map(p => [p.id, p]));
    for (const p of photos) {
      if (!p.person) continue;
      const person = people.get(p.person);
      if (!person) { say(`photo "${p.id}": person "${p.person}" does not exist`); continue; }
      if (!person.photos?.includes(p.id)) say(`photo "${p.id}" names person "${person.id}", but their photos: doesn't list it (the person agreed to the photos the file lists)`);
    }
    for (const person of facts.people) {
      for (const id of person.photos ?? []) {
        const photo = photos.find(p => p.id === id);
        if (!photo) say(`person "${person.id}": photo "${id}" does not exist`);
        else if (photo.person !== person.id) say(`person "${person.id}": photo "${id}" ${photo.person ? `shows "${photo.person}"` : 'names no person'} (add "person: ${person.id}" to the photo)`);
      }
    }
  }

  // A photo's group: and work: and the group's or work's photos: mirror each other
  const mirror = (kind: 'group' | 'work', files: Array<Pick<ParsedGroup, 'id' | 'photos'>> | undefined, hint: string) => {
    if (!files) return;
    const byId = new Map(files.map(f => [f.id, f]));
    for (const p of photos) {
      const id = p[kind];
      if (!id) continue;
      const file = byId.get(id);
      if (!file) { say(`photo "${p.id}": ${kind} "${id}" does not exist${hint}`); continue; }
      if (!file.photos?.includes(p.id)) say(`photo "${p.id}" names ${kind} "${id}", but its photos: doesn't list it`);
    }
    for (const file of files) {
      for (const id of file.photos ?? []) {
        const photo = photos.find(p => p.id === id);
        if (!photo) say(`${kind} "${file.id}": photo "${id}" does not exist`);
        else if (photo[kind] !== file.id) say(`${kind} "${file.id}": photo "${id}" ${photo[kind] ? `shows "${photo[kind]}"` : `names no ${kind}`} (add "${kind}: ${file.id}" to the photo)`);
      }
    }
  };
  mirror('group', facts.groups, ' (a library section is the subfolder since v0.46)');
  mirror('work', facts.works, '');
  return problems;
}
