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
import type { ParsedComposition, ParsedElement } from './compositionParser';
import type { ParsedPurpose } from './purposeParser';
import { checkPurpose } from './purposeParser';
import type { ParsedStory } from './storyParser';
import { markedText, TEXT_PARTS, type TextPart } from './textMark';
import type { SlotId } from './types';
import { checkStory, documentProblem, facingPage, isDocumentVariable, storyPlace, storyTextVariables, variableProblem } from './storyParser';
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
  formats: Pick<ParsedFormat, 'id' | 'purposes' | 'grid' | 'widthMm' | 'heightMm' | 'baseline' | 'fold'>[];
  compositions: (Pick<ParsedComposition, 'id' | 'mode' | 'sticky' | 'regions'> & Partial<Pick<ParsedComposition, 'anchoredFlows' | 'elements'>>)[];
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
      const roles = purpose.use ? brand.roles?.[purpose.use] : undefined;
      if (purpose.use && !roles) error(file, `use: the .brand has no roles "${purpose.use}"`);
      for (const slot of purpose.slots) {
        if (purpose.use) {
          if (roles && slot.typographyRef && !roles[slot.typographyRef]) error(file, `typography "${slot.typographyRef}" is no role of "${purpose.use}" in the .brand`);
        } else if (slot.typographyRef && !brand.typographies?.[slot.typographyRef]) error(file, `typography "${slot.typographyRef}" is not in the .brand`);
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
            location: brand && !!brand.location, places, place, time, work,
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
        formatPages: formats,
        themes: Object.keys(brand.themes ?? {}),
        combinations: combinations(brand).filter(c => c.exists),
        backgrounds: (brand.backgrounds ?? []).map(b => ({ id: b.id, themes: b.themes })),
        photos: files.photos ?? (brand.assets?.photos ?? []).map(p => p.id),
        videos: files.videos ?? (brand.assets?.videos ?? []).map(v => v.id),
        illustrations: (brand.assets?.illustrations ?? []).map(i => i.id),
        name: brand.name,
        location: !!brand.location,
      }, file));
    }
  }

  // ── Type edges: the format types the capital height its fields start on; the brand's running text has its own ──
  if (brand?.print?.unit !== undefined) {
    const told = new Set<string>();
    for (const story of stories) {
      const format = formats.find(f => f.id === story.format), typed = format?.baseline?.capMm;
      if (!format || typed === undefined || format.widthMm === undefined || format.heightMm === undefined) continue;
      for (const page of story.pages) {
        const use = purposes.find(p => p.id === page.purpose)?.use;
        const style = use ? brand.roles?.[use]?.text?.style : undefined, cap = style ? brand.typographies?.[style]?.cap : undefined;
        if (!use || cap === undefined || told.has(`${format.id} ${use}`)) continue;
        told.add(`${format.id} ${use}`);
        const mm = cap * Math.min(format.widthMm, format.heightMm) / (brand.rolesX?.[use] ?? brand.print.unit);
        if (Math.abs(mm - typed) > 0.02) warning(`${format.id}.format`, `edges: cap ${typed} mm, but the capitals of "${use}" text (role "text", style "${style}") are ${mm.toFixed(3)} mm high on this format: text no longer starts on a field's top edge`);
      }
    }
  }

  // ── Printed pieces: regions against the format, the brand and the purpose ──
  if (brand) {
    for (const story of stories) {
      const file = `${story.id}.story`;
      const format = formats.find(f => f.id === story.format);
      if (!format) continue;
      const seen = new Set<string>();
      for (const page of story.pages) {
        const purpose = purposes.find(p => p.id === page.purpose);
        if (!purpose) continue;
        const candidates = page.composition ? [page.composition] : purpose.preferredCompositions;
        if (page.spread && !candidates.some(cid => compositions.find(c => c.id === cid)?.mode === 'regions')) error(file, `spread: true needs a composition in regions, purpose "${purpose.id}" ${page.composition ? `takes "${page.composition}" here` : 'names none'}`);
        for (const cid of candidates) {
          const composition = compositions.find(c => c.id === cid);
          const as = page.spread ? `${cid}|spread` : cid;
          // Each page names the photos its composition's elements show
          for (const e of composition?.elements ?? []) {
            if (e.kind !== 'photo' && e.kind !== 'cutout') continue;
            const n = story.pages.indexOf(page) + 1;
            if (!page.placedPhotos?.[e.photo] && !story.examples.some(ex => ex.pages.some(ep => ep.page === n && ep.placedPhotos?.[e.photo]))) error(file, `composition "${cid}": element "${e.name}": page ${n} names no "photo ${e.photo}:"`);
          }
          // A composition that places parts of a slot's text: the page's text marks the part, and every part it has is placed
          const parted = new Map<string, Set<TextPart>>();
          for (const e of composition?.elements ?? []) if (e.kind === 'text') e.slots.forEach((slot, i) => { const part = e.set?.[i]?.part; if (part) parted.set(slot, (parted.get(slot) ?? new Set()).add(part)); });
          for (const [slot, parts] of parted) {
            const n = story.pages.indexOf(page) + 1;
            const written = [page.texts[slot as SlotId], ...story.examples.flatMap(ex => ex.pages.filter(ep => ep.page === n).map(ep => ep.texts[slot as SlotId]))].filter((t): t is string => t !== undefined);
            for (const text of written) {
              const marked = markedText(text);
              if (!marked) { error(file, `composition "${cid}": it places a part of "${slot}", page ${n} marks none in "${text}" (==...==)`); continue; }
              for (const part of TEXT_PARTS) if (marked[part] && !parts.has(part)) error(file, `composition "${cid}": page ${n}: "${slot}" has text ${part === 'mark' ? 'marked' : `${part} the mark`} ("${marked[part]}"), no element places "${slot}.${part}"`);
            }
          }
          // What its elements say of the facing page, and the document's variables in the purpose's fixed texts: per story page
          if (composition?.mode === 'regions') {
            const index = story.pages.indexOf(page), here = `page ${index + 1}: composition "${cid}"`;
            const placed = new Set<string>([...composition.elements ?? []].flatMap(e => e.kind === 'text' ? e.slots : []).concat((composition.regions ?? []).flatMap(r => r.places.map(p => p.slot))));
            for (const slot of purpose.slots) if (placed.has(slot.id) && slot.value) for (const v of storyTextVariables(slot.value).filter(isDocumentVariable)) {
              const problem = documentProblem(story, v);
              if (problem) error(file, `${here}: purpose "${purpose.id}", slot "${slot.id}": ${problem}`);
            }
            const related = (composition.elements ?? []).filter(e => e.facing || e.baselineFacing || e.rows);
            if (related.length) {
              const other = facingPage(story, index);
              if (format.fold !== 'inside') error(file, `${here}: a facing page needs a format with "fold: inside", "${format.id}" has none`);
              else if (other !== index - 1) error(file, `${here}: element "${related[0].name}" relates to the facing page, written on the page before; ${other === undefined ? 'this page faces none' : 'this page faces the one after it, write the relation there'}`);
              else {
                const before = compositions.find(c => c.id === story.pages[other].composition);
                if (!before) error(file, `${here}: the facing page ${other + 1} names no composition for "facing" to relate to`);
                else for (const e of related) {
                  for (const [what, name] of [['facing', e.facing ? e.mirror ?? e.turn : undefined], ['baseline facing', e.baselineFacing ? e.baseline : undefined], ['rows facing', e.rows]] as const) {
                    if (!name) continue;
                    const target = before.elements?.find(o => o.name === name);
                    if (!target) error(file, `${here}: element "${e.name}": "${what} ${name}": composition "${before.id}" of the facing page has no element "${name}"`);
                    else if (what === 'baseline facing' && target.kind !== 'text' && target.kind !== 'items') error(file, `${here}: element "${e.name}": "baseline facing ${name}": it is a ${target.kind}, it has no baseline`);
                    else if (what === 'rows facing' && !(target.kind === 'items' && (target.order === 'across' || target.balance === 'rows'))) error(file, `${here}: element "${e.name}": "rows facing ${name}": it has no rows (items "across" or "balance rows")`);
                  }
                }
              }
            }
          }
          if (!composition || composition.mode !== 'regions' || !composition.regions || seen.has(as)) continue;
          seen.add(as);
          const told = new Set<string>();
          const say = (m: string) => { if (!told.has(m)) { told.add(m); error(file, `composition "${cid}": ${m}`); } };
          const print = brand.print;
          if (format.widthMm === undefined || format.heightMm === undefined) say(`regions mode needs a format with a size in mm, "${format.id}" has none`);
          if (print?.unit === undefined) say('regions mode needs a print block with "x:" in the .brand');
          const rows = format.grid?.rows;
          // A spread counts the columns of two pages
          const half = format.grid?.cols;
          const cols = half !== undefined && page.spread ? 2 * half : half;
          if (!format.grid) say(`regions mode needs a "grid: R C" in format "${format.id}"`);
          const slotIds = new Set<string>(purpose.slots.map(s => s.id));
          // A repeated region holds its item's slots, every other region the rest
          const slot = (id: string, where: string, r?: { repeat?: string[] }) => {
            if (!slotIds.has(id)) { say(`${where}: slot "${id}" is not a slot of purpose "${purpose.id}"`); return; }
            const item = purpose.items?.find(it => it.slots.includes(id as never));
            if (r?.repeat && !r.repeat.includes(item?.id ?? '')) say(`${where}: slot "${id}" is no slot of ${r.repeat.length > 1 ? 'items' : 'item'} "${r.repeat.join(' ')}", the region repeats per ${r.repeat.join(', ')}`);
            if (r && !r.repeat && item) say(`${where}: slot "${id}" belongs to item "${item.id}", a region with "repeat: ${item.id}" holds it`);
          };
          const last = composition.regions[composition.regions.length - 1];
          if (rows !== undefined && last && Array.isArray(last.fields) && last.fields[1] !== rows) say(`the last region ends on field ${last.fields[1]}, format "${format.id}" has ${rows} fields`);
          // By content: each "content" region takes at least one field, "rest" what they leave
          const contents = composition.regions.filter(r => r.fields === 'content').length;
          for (const r of composition.regions) {
            const where = `region "${r.id}"`;
            for (const id of r.repeat ?? []) if (!purpose.items?.some(it => it.id === id)) say(`${where}: repeat "${id}" is no item of purpose "${purpose.id}"`);
            if (rows !== undefined && Array.isArray(r.fields) && r.fields[1] > rows) say(`${where}: fields ${r.fields[0]}-${r.fields[1]} are outside the format's ${rows} fields`);
            if (rows !== undefined && r.fields === 'rest') {
              const most = rows - contents, need = r.stack && 'field' in r.stack ? r.stack.field : 1;
              if (most < need) say(`${where}: it needs ${need} field${need > 1 ? 's' : ''}, format "${format.id}" leaves it at most ${most}`);
            }
            if (r.photo && cols !== undefined && r.photo[0] !== 1 && r.photo[1] !== cols) say(`${where}: photo columns ${r.photo[0]}-${r.photo[1]} stand on neither side of the format's ${cols} columns`);
            if (r.photo && cols !== undefined) for (const pl of r.places) if (pl.cols[1] >= r.photo[0] && pl.cols[0] <= r.photo[1]) say(`${where}: place "${pl.slot}" columns ${pl.cols[0]}-${pl.cols[1]} lie on the photo's ${r.photo[0]}-${r.photo[1]}`);
            if (r.box && page.spread && half !== undefined && r.box.cols[0] <= half && r.box.cols[1] > half) say(`${where}: box columns ${r.box.cols[0]}-${r.box.cols[1]} lie across the fold, a box stands on one page of a spread`);
            if (r.box && cols !== undefined && r.box.cols[1] > cols) say(`${where}: box columns ${r.box.cols[0]}-${r.box.cols[1]} are outside the format's ${cols} columns`);
            // A slot placed at the foot of a region's columns is the page's, not an item's
            const feet = new Set(r.columns ? r.places.map(pl => pl.slot) : []);
            const own = (id: string) => slot(id, where, feet.has(id) ? {} : r);
            for (const pl of r.places) {
              if (cols !== undefined && pl.cols[1] > cols) say(`${where}: place "${pl.slot}" columns ${pl.cols[0]}-${pl.cols[1]} are outside the format's ${cols} columns`);
              own(pl.slot);
            }
            // Distances in lines: on a format with a line grid, one of the brand's (`print` `lines:`); 0 is the next line
            const inLines: [string, number | undefined][] = [['stack distance', r.stack && 'neighbour' in r.stack ? r.stack.gapL : undefined],
              ...(r.groupGaps ?? []).map(g => ['group distance', g ?? undefined] as [string, number | undefined]), ['rule space', r.rule?.spaceL], ['gap', r.gap?.within], ['gap', r.gap?.between]];
            const counted = [...inLines.map(([, n]) => n), r.lineL, r.logoLines].some(n => n !== undefined);
            if (counted && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
            for (const [what, n] of inLines) if (n && format.baseline && !print?.lines?.includes(n)) say(`${where}: ${what} ${n}l is not one of the brand's print lines`);
            if (r.stack && 'neighbour' in r.stack && r.stack.gapX !== undefined && print?.unit !== undefined && !print.spacers?.includes(r.stack.gapX)) {
              say(`${where}: stack distance ${r.stack.gapX}x is not one of the brand's print spacers`);
            }
            if (r.groupGapX !== undefined && print?.unit !== undefined && !print.spacers?.includes(r.groupGapX)) say(`${where}: group distance ${r.groupGapX}x is not one of the brand's print spacers`);
            for (const size of Object.values(r.sizesGrid ?? {})) if (size.kind === 'caps' && size.unit === 'lines' && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
            for (const id of [...Object.keys(r.sizesGrid ?? {}), ...(r.group ?? []), ...(r.baseline ?? []), ...(r.fit ?? []), ...Object.keys(r.sizes ?? {}), ...Object.entries(r.sizesLike ?? {}).flat()]) own(id);
          }
          // Elements on cells: inside the format's grid, their slots the purpose's, their colour the brand's, their photos named by the page
          for (const e of composition.elements ?? []) {
            const where = `element "${e.name}"`;
            if (cols !== undefined && e.cols[1] > cols) say(`${where}: columns ${e.cols.join('-')} are outside the format's ${cols} columns`);
            if (rows !== undefined && e.fields[1] > rows) say(`${where}: fields ${e.fields.join('-')} are outside the format's ${rows} fields`);
            if (e.kind === 'color' && !brand.brandColors?.[e.color]) say(`${where}: "${e.color}" is no brand colour`);
            if ((e.kind === 'logo' || e.kind === 'mark') && e.color && !brand.brandColors?.[e.color]) say(`${where}: "${e.color}" is no brand colour`);
            if (e.center?.x === 'fold' && !page.spread) say(`${where}: "center-x fold" needs a spread`);
            if (e.kind === 'items') {
              // Its slots are its items' own; what it counts in lines as a region does
              for (const id of e.items) if (!purpose.items?.some(it => it.id === id)) say(`${where}: items "${id}" is no item of purpose "${purpose.id}"`);
              const counted: [string, number | undefined][] = [['rule space', e.rule?.spaceL], ['gap', e.gap?.within], ['gap', e.gap?.between]];
              if (counted.some(([, n]) => n !== undefined) && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
              for (const [what, n] of counted) if (n && format.baseline && !print?.lines?.includes(n)) say(`${where}: ${what} ${n}l is not one of the brand's print lines`);
              for (const [a, b] of e.columns ?? []) if (cols !== undefined && b > cols) say(`${where}: column ${a}-${b} is outside the format's ${cols} columns`);
            }
            if (e.kind === 'text') {
              for (const id of e.slots) slot(id, where);
              for (const x of e.inline ?? []) slot(x.slot, where);
              for (const x of [e.field, ...e.inline ?? []]) for (const c of [x?.color, x?.ink]) if (c && !brand.brandColors?.[c]) say(`${where}: "${c}" is no brand colour`);
              for (const [i, of] of (e.set ?? []).entries()) {
                if (of?.role && !(purpose.use && brand.roles?.[purpose.use]?.[of.role])) say(`${where}: "${of.role}" is no role of purpose "${purpose.id}"'s kind of use (${purpose.use ?? 'it names none'})`);
                if (of?.size?.kind === 'caps' && of.size.unit === 'lines' && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
                if (of?.size?.kind === 'caps' && of.size.unit === 'fields' && rows !== undefined && of.size.n > rows) say(`${where}: capitals ${of.size.n} fields high, format "${format.id}" has ${rows} fields`);
                // A reflected element lies across the fold where the one it names does
                let on: ParsedElement = e;
                while ((on.mirror ?? on.turn) && !on.facing) on = composition.elements!.find(o => o.name === (on.mirror ?? on.turn))!;
                if (of?.size?.kind === 'fit' && of.size.foldGap && !(page.spread && half !== undefined && on.cols[0] <= half && on.cols[1] > half)) say(`${where}: "fold gap" needs a spread and an element across its fold, "${e.slots[i]}" is not`);
              }
              const counted = [e.inset, ...e.gaps.map(g => g ?? undefined)].filter((n): n is number => !!n);
              if (counted.length && !format.baseline) say(`${where}: it counts in lines, format "${format.id}" has no line grid ("baseline:" and "fields:")`);
              for (const g of e.gaps) if (g && format.baseline && !print?.lines?.includes(g)) say(`${where}: distance ${g}l is not one of the brand's print lines`);
            }
          }
        }
      }
    }
  }

  return issues;
}
