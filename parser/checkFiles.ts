/**
 * The cross-file check: a brand's parsed files against each other.
 *
 * Pure: it takes parsed files and reads nothing itself, so the CLI (`brand-intent check`) and an
 * application that has already loaded the files run the same checks.
 */

import type { ParsedBrand } from './brandParser';
import { checkBrand } from './brandParser';
import { combinations } from './colorSystem';
import type { ParsedIdentity } from './identityParser';
import type { ParsedFormat } from './formatParser';
import type { ParsedComposition } from './compositionParser';
import type { ParsedPurpose } from './purposeParser';
import { checkPurpose } from './purposeParser';
import type { ParsedStory } from './storyParser';
import { checkStory, storyPlace, storyTextVariables, variableProblem } from './storyParser';
import type { ParsedPlace } from './placeParser';
import type { ParsedTime } from './timeParser';
import type { ParsedPerson } from './personParser';
import { checkPerson } from './personParser';
import type { ParsedGroup } from './groupParser';
import { checkGroup } from './groupParser';
import type { ParsedWork } from './workParser';
import { checkWork } from './workParser';
import { locate } from './locate';

/** A brand's parsed files. A kind the brand has none of is an empty list. */
export interface BrandFiles {
  /** Without a brand, the checks that need one (typography, framing, themes, stories) are skipped. */
  brand?: ParsedBrand;
  /** Without an identity, `scope.audience` and goal ids are not checked. */
  identity?: Pick<ParsedIdentity, 'audiences' | 'goals'>;
  formats: Pick<ParsedFormat, 'id' | 'purposes'>[];
  compositions: (Pick<ParsedComposition, 'id' | 'mode' | 'sticky'> & Partial<Pick<ParsedComposition, 'anchoredFlows'>>)[];
  purposes: ParsedPurpose[];
  stories: ParsedStory[];
  places: ParsedPlace[];
  time: ParsedTime | null;
  people: ParsedPerson[];
  groups: ParsedGroup[];
  works: ParsedWork[];
  /** The photo library's ids (`photoLibrary`); default: the ids of the brand's `photo` blocks. */
  photos?: string[];
  /** The video library's ids (`videoLibrary`); default: the ids of the brand's `video` blocks. */
  videos?: string[];
  /** The files' texts, keyed as `FileIssue.file` names them ("quote.purpose"). With a file's text given,
   *  its issues carry the line where they have one. */
  sources?: Record<string, string>;
}

export interface FileIssue {
  /** An error makes the brand wrong; a warning is worth a look and breaks nothing. */
  severity: 'error' | 'warning';
  /** The file the issue is in, by id: "quote.purpose". */
  file: string;
  /** 1-based; only with `BrandFiles.sources`, and only where the issue sits on one line. */
  line?: number;
  message: string;
}

/** Check a brand's files against each other. Never throws. */
export function checkFiles(files: BrandFiles): FileIssue[] {
  const issues: FileIssue[] = [];
  const { brand, identity, formats, compositions, purposes, stories, places, time, people, groups, works } = files;
  const add = (severity: FileIssue['severity'], file: string, message: string) => {
    const source = files.sources?.[file];
    const line = source === undefined ? undefined : locate(source, message);
    issues.push({ severity, file, ...(line !== undefined ? { line } : {}), message });
  };
  const error = (file: string, message: string) => add('error', file, message);
  const warning = (file: string, message: string) => add('warning', file, message);
  /** The file checks report "file: message"; here the file is its own field. */
  const errorsOf = (file: string, problems: string[]) => problems.forEach(p => error(file, p.startsWith(`${file}: `) ? p.slice(file.length + 2) : p));

  // ── Ids are unique within a kind ────────────────────────────────────────────
  const unique = (ext: string, list: { id: string }[]) => {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) error(`${id}.${ext}`, `more than one .${ext} has the id "${id}"`);
      seen.add(id);
    }
  };
  unique('purpose', purposes);
  unique('composition', compositions);
  unique('format', formats);

  // ── Formats name purposes ───────────────────────────────────────────────────
  const purposeIds = new Set(purposes.map(p => p.id));
  for (const format of formats) {
    for (const id of format.purposes ?? []) {
      if (!purposeIds.has(id)) error(`${format.id}.format`, `purposes: purpose "${id}" does not exist`);
    }
  }

  // ── Purposes name compositions, and every composition is named ─────────────
  const compositionIds = new Set(compositions.map(c => c.id));
  const used = new Set<string>();
  for (const purpose of purposes) {
    const file = `${purpose.id}.purpose`;
    if (!purpose.preferredCompositions.length) warning(file, 'compositions: is empty, so the purpose is never placed on a canvas');
    for (const id of purpose.preferredCompositions) {
      used.add(id);
      if (!compositionIds.has(id)) error(file, `compositions: composition "${id}" does not exist`);
    }
  }
  for (const composition of compositions) {
    const file = `${composition.id}.composition`;
    if (!used.has(composition.id)) warning(file, 'no purpose lists this composition, so it is never used');
    if (composition.mode === 'grid' && composition.sticky.length) warning(file, 'sticky: is for flow mode; a grid-mode composition ignores it');
    // Anchored flows don't push each other: two on one anchor, or one on the edge of a sticky bar, lie on top of each other
    const anchored = composition.anchoredFlows ?? [];
    for (const edge of ['top', 'center', 'bottom'] as const) {
      if (anchored.filter(f => f.anchor?.edge === edge).length > 1) warning(file, `two flows are anchored to the ${edge}, so they overlap; make them one flow`);
      if (edge !== 'center' && anchored.some(f => f.anchor?.edge === edge) && composition.sticky.some(st => st.position === edge)) warning(file, `flow: ${edge} and sticky: ${edge} overlap; a sticky bar doesn't push an anchored flow`);
    }
    // A distance or width per format names a format of the brand
    for (const { anchor, formatWidths } of anchored) {
      if (!anchor) continue;
      if (formats.length) {
        for (const id of Object.keys(anchor.formats ?? {})) {
          if (!formats.some(f => f.id === id)) warning(file, `flow: ${anchor.edge} has a distance for format "${id}", which the brand doesn't declare`);
        }
        for (const id of Object.keys(formatWidths ?? {})) {
          if (!formats.some(f => f.id === id)) warning(file, `flow: ${anchor.edge} has a width for format "${id}", which the brand doesn't declare`);
        }
      }
    }
  }

  // ── Purposes against the identity and the brand ────────────────────────────
  // All themes carry the same slot keys, so any one theme gives the valid set.
  const firstTheme = Object.values(brand?.themes ?? {})[0];
  const themeKeys = firstTheme && new Set(Object.keys(firstTheme));
  for (const purpose of purposes) {
    const file = `${purpose.id}.purpose`;
    if (identity) {
      for (const id of purpose.scope?.audience ?? []) {
        if (!(id in identity.audiences)) error(file, `scope: audience "${id}" is not in the .identity`);
      }
    }
    errorsOf(file, checkPurpose(purpose, { time, works }, file));
    if (brand) {
      for (const slot of purpose.slots) {
        if (slot.typographyRef && !brand.typographies?.[slot.typographyRef]) error(file, `typography "${slot.typographyRef}" is not in the .brand`);
        if (slot.colorRef && themeKeys && !themeKeys.has(slot.colorRef)) error(file, `slot "${slot.id}": color "${slot.colorRef}" is not a slot of the .brand's themes`);
      }
      if (purpose.framing && !brand.framings?.some(fr => fr.id === purpose.framing)) error(file, `framing "${purpose.framing}" is not in the .brand`);
    }

    // An example's variables fill from the brand's only place, the .time and the example's work.
    const place = storyPlace({}, places);
    purpose.examples.forEach((example, i) => {
      const work = example.work ? works.find(w => w.id === example.work) : undefined;
      for (const [slotId, text] of Object.entries(example.texts)) {
        for (const v of new Set(storyTextVariables(text ?? ''))) {
          const problem = variableProblem(v, {
            location: brand && !!brand.location, places, place, storyPlaces: places.map(p => p.id), example: true, time, work,
            named: { person: false, group: false, work: !!example.work },
            checked: { person: true, group: true, work: true },
            nameIt: { person: 'a person, which a purpose example cannot name', group: 'a group, which a purpose example cannot name', work: 'a work: on the example' },
          });
          if (problem) error(file, `example ${i + 1}, slot "${slotId}": ${problem}`);
        }
      }
    });
  }

  // ── Goals: the identity's `goal NAME` blocks ───────────────────────────────
  if (identity) {
    const unknownGoal = (id: string | undefined) => !!id && !Object.hasOwn(identity.goals ?? {}, id);
    for (const purpose of purposes) {
      const file = `${purpose.id}.purpose`;
      if (unknownGoal(purpose.goal)) error(file, `goal "${purpose.goal}" is not in the .identity`);
      purpose.examples.forEach((example, i) => {
        if (unknownGoal(example.goal)) error(file, `example ${i + 1}: goal "${example.goal}" is not in the .identity`);
      });
    }
    for (const framing of brand?.framings ?? []) {
      for (const id of framing.goals ?? []) {
        if (unknownGoal(id)) error(`${brand!.id}.brand`, `framing "${framing.id}": goal "${id}" is not in the .identity`);
      }
    }
  }

  // ── A purpose's `palette:` names themes and color families of the .brand ──
  if (brand) {
    const themes = Object.keys(brand.themes ?? {});
    const familyNames = (brand.colorFamilies?.families ?? []).map(f => f.name);
    for (const purpose of purposes) {
      const file = `${purpose.id}.purpose`;
      const theme = (name: string) => { if (!themes.includes(name)) error(file, `palette: theme "${name}" is not in the .brand`); };
      const { palette } = purpose;
      const rotate = palette?.match(/^rotate\s+(.*)$/);
      const family = palette?.match(/^family\s+(.*)$/);
      if (rotate) rotate[1].split(',').map(n => n.trim()).filter(Boolean).forEach(theme);
      else if (family) { if (!familyNames.includes(family[1])) error(file, `palette: color family "${family[1]}" is not in the .brand`); }
      else if (palette && palette !== 'dynamic' && palette !== 'strong') theme(palette);

    }
  }

  // ── The same context in three purposes belongs upstream ────────────────────
  const contexts = new Map<string, string[]>();
  for (const p of purposes) {
    const context = p.context?.trim();
    if (context) contexts.set(context, [...(contexts.get(context) ?? []), `${p.id}.purpose`]);
  }
  for (const [first, ...others] of contexts.values()) {
    if (others.length >= 2) warning(first, `context: the same text is also in ${others.join(', ')}; it belongs upstream, in the .identity or the .brand`);
  }

  // ── `palette: strong` needs a strong pair in every family that can be in season ──
  const asking = purposes.filter(p => p.palette === 'strong');
  if (brand && asking.length) {
    const families = brand.colorFamilies?.families ?? [];
    const lacking = families.filter(f => f.season !== undefined && !f.strong).map(f => f.name);
    for (const purpose of asking) {
      const file = `${purpose.id}.purpose`;
      if (!families.some(f => f.strong)) warning(file, 'palette: strong, but no color family of the .brand names a strong: pair');
      else if (lacking.length) warning(file, `palette: strong, but ${lacking.length > 1 ? 'families' : 'family'} ${lacking.join(', ')} ${lacking.length > 1 ? 'name' : 'names'} no strong: pair`);
    }
  }

  // ── Combinations a `combine:` line leaves out ──────────────────────────────
  for (const c of brand ? combinations(brand) : []) {
    if (!c.exists) warning(`${brand!.id}.brand`, `combine: ground of "${c.ground}" with the text colors of "${c.text}" is left out: ${c.ratio!.toFixed(2)}:1, below ${c.floor.toFixed(2)}:1`);
  }

  // ── The fact files, and what names them ────────────────────────────────────
  if (brand) errorsOf(`${brand.id}.brand`, checkBrand(brand, { time, people, groups, works }, `${brand.id}.brand`));
  for (const p of people) errorsOf(`${p.id}.person`, checkPerson(p, { groups, places }, `${p.id}.person`));
  for (const g of groups) errorsOf(`${g.id}.group`, checkGroup(g, { people }, `${g.id}.group`));
  for (const w of works) errorsOf(`${w.id}.work`, checkWork(w, { people, groups, time, places }, `${w.id}.work`));

  // ── Stories ─────────────────────────────────────────────────────────────────
  if (brand) {
    for (const story of stories) {
      const file = `${story.id}.story`;
      errorsOf(file, checkStory(story, {
        purposes, places, time, people, groups, works,
        compositions: [...compositionIds],
        formats: formats.map(f => f.id),
        themes: Object.keys(brand.themes ?? {}),
        backgrounds: (brand.backgrounds ?? []).map(b => ({ id: b.id, themes: b.themes })),
        photos: files.photos ?? (brand.assets?.photos ?? []).map(p => p.id),
        videos: files.videos ?? (brand.assets?.videos ?? []).map(v => v.id),
        illustrations: (brand.assets?.illustrations ?? []).map(i => i.id),
        name: brand.name,
        location: !!brand.location,
      }, file));
    }
  }

  return issues;
}
