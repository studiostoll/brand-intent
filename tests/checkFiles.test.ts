/**
 * Tests for checkFiles: a brand's parsed files against each other.
 *
 * Run: npm test
 */

import { checkFiles, type BrandFiles } from '../parser/checkFiles';
import { parseBrandFile } from '../parser/brandParser';
import { parseIdentityFile } from '../parser/identityParser';
import { parseFormatFile } from '../parser/formatParser';
import { parseCompositionFile } from '../parser/compositionParser';
import { parsePurposeFile } from '../parser/purposeParser';
import { parseStoryFile } from '../parser/storyParser';
import { parsePlaceFile } from '../parser/placeParser';
import { parseWorkFile } from '../parser/workParser';
import { checkFolder } from '../cli/check';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    fail++;
    console.log(`  ✗ ${name}`);
    console.log(`      ${err instanceof Error ? err.message : String(err)}`);
  }
}

function assertEq<T>(actual: T, expected: T, label = 'value') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: expected ${e}, got ${a}`);
}

// The example brand, parsed once; each test changes one file.
const DIR = join(__dirname, '..', 'examples', 'krume');
const read = (...path: string[]) => readFileSync(join(DIR, ...path), 'utf8');
const all = <T>(folder: string, parse: (text: string, file: string) => T): T[] =>
  readdirSync(join(DIR, folder)).map(f => parse(read(folder, f), f));

const base = (): BrandFiles => ({
  brand: parseBrandFile(read('krume.brand'), 'krume.brand'),
  identity: parseIdentityFile(read('krume.identity'), 'krume.identity'),
  formats: all('formats', parseFormatFile),
  compositions: all('compositions', parseCompositionFile),
  purposes: all('purposes', parsePurposeFile),
  stories: all('stories', parseStoryFile),
  places: all('places', parsePlaceFile),
  time: null,
  people: [],
  groups: [],
  works: all('works', parseWorkFile),
});
/** The issues a change adds to the example's own. */
const added = (change: (files: BrandFiles) => void): string[] => {
  const before = new Set(checkFiles(base()).map(i => JSON.stringify(i)));
  const files = base();
  change(files);
  return checkFiles(files).filter(i => !before.has(JSON.stringify(i))).map(i => `${i.severity} ${i.file}: ${i.message}`);
};
const purpose = (files: BrandFiles) => files.purposes[0];

console.log('\ncheckFiles:');

test('a format names a purpose that is not there', () => {
  assertEq(added(f => { f.formats[0].purposes = ['daily-bread', 'baking-tip']; }), [`error ${base().formats[0].id}.format: purposes: purpose "baking-tip" does not exist`]);
});

test('a purpose names a composition that is not there', () => {
  const file = `${purpose(base()).id}.purpose`;
  assertEq(added(f => { purpose(f).preferredCompositions.push('gone'); }), [`error ${file}: compositions: composition "gone" does not exist`]);
});

test('a composition no purpose lists is a warning', () => {
  const extra = { ...base().compositions[0], id: 'spare' };
  assertEq(added(f => { f.compositions.push(extra); }), ['warning spare.composition: no purpose lists this composition, so it is never used']);
});

test('sticky in a grid-mode composition is a warning', () => {
  const issues = added(f => { f.compositions[0].mode = 'grid'; f.compositions[0].sticky = [{ position: 'top', size: 'm' } as never]; });
  assertEq(issues, [`warning ${base().compositions[0].id}.composition: sticky: is for flow mode; a grid-mode composition ignores it`]);
});

test('two flows on one anchor, or on a sticky bar\'s edge, are warnings', () => {
  const file = `${base().compositions[0].id}.composition`;
  const issues = added(f => {
    f.compositions[0].mode = 'flow';
    f.compositions[0].anchoredFlows = [{ anchor: { edge: 'bottom' } }, { anchor: { edge: 'bottom', distance: 'xl' } }, { anchor: { edge: 'top' } }] as never;
    f.compositions[0].sticky = [{ position: 'top', size: 'm' } as never];
  });
  assertEq(issues, [
    `warning ${file}: flow: top and sticky: top overlap; a sticky bar doesn't push an anchored flow`,
    `warning ${file}: two flows are anchored to the bottom, so they overlap; make them one flow`,
  ]);
});

test('a distance for a format the brand doesn\'t declare is a warning', () => {
  const file = `${base().compositions[0].id}.composition`;
  const declared = base().formats[0].id;
  const issues = added(f => {
    f.compositions[0].mode = 'flow';
    f.compositions[0].anchoredFlows = [{ anchor: { edge: 'top', distance: 6.85, formats: { [declared]: 12.04, 'no-such-format': 'xl' } }, formatWidths: { [declared]: { width: 0.5 }, 'other-format': { width: 0.5 } } }] as never;
  });
  assertEq(issues, [`warning ${file}: flow: top has a distance for format "no-such-format", which the brand doesn't declare`, `warning ${file}: flow: top has a width for format "other-format", which the brand doesn't declare`]);
});

test('scope names an audience the identity does not have', () => {
  const file = `${purpose(base()).id}.purpose`;
  assertEq(added(f => { purpose(f).scope = { audience: ['nobody'] }; }), [`error ${file}: scope: audience "nobody" is not in the .identity`]);
  assertEq(added(f => { purpose(f).scope = { audience: ['nobody'] }; f.identity = undefined; }), [], 'unchecked without an identity');
});

test('use: the slots name roles of that kind, not styles', () => {
  const p = purpose(base());
  const file = `${p.id}.purpose`;
  const style = Object.keys(base().brand!.typographies!)[0];
  assertEq(added(f => { purpose(f).use = 'sign'; }), [`error ${file}: use: the .brand has no roles "sign"`], 'no roles');
  const withRoles = (f: BrandFiles) => { f.brand!.roles = { sign: { statement: { style }, ...Object.fromEntries(purpose(f).slots.map(sl => [sl.typographyRef, { style }])) } }; purpose(f).use = 'sign'; };
  const roleIssues = added(f => { withRoles(f); purpose(f).slots[0].typographyRef = 'statement'; });
  assertEq(roleIssues, [], 'a role of the kind');
  assertEq(added(f => { withRoles(f); purpose(f).slots[0].typographyRef = 'nope'; }), [`error ${file}: typography "nope" is no role of "sign" in the .brand`], 'not a role');
  assertEq(added(f => { purpose(f).slots[0].typographyRef = 'nope'; }), [`error ${file}: typography "nope" is not in the .brand`], 'without use: a style');
});


// ── Regions mode: a printed piece against its format, the brand and the purpose ──
{
  const regionsBase = (f: BrandFiles, text?: string) => {
    const story = f.stories[0];
    const p = purpose(f);
    const [a, b] = p.slots.map(sl => sl.id);
    const comp = parseCompositionFile(text ?? `id: printed\nimage: none\n\nregion head\n  fields: 1-2\n  logo: top left\n  place: ${a} top 1-3\n  group: ${a}\n  stack: field 1\n\nregion foot\n  fields: 3-4\n  place: ${b} bottom right 2-4\n  group: ${b}\n  stack: neighbour 1.5x\n  size: ${b} 4x\n`, 'printed.composition');
    f.compositions.push(comp);
    p.preferredCompositions.push('printed');
    story.pages[0].composition = 'printed';
    const format = f.formats.find(fm => fm.id === story.format)!;
    format.widthMm = 210; format.heightMm = 297; format.grid = { rows: 4, cols: 4 };
  };
  const fileOf = (f: BrandFiles) => `${f.stories[0].id}.story`;
  const at = (m: string) => `error ${fileOf(base())}: composition "printed": ${m}`;

  test('regions: a printed piece that fits has no finding', () => {
    assertEq(added(f => regionsBase(f)), []);
  });

  test('regions: the format needs mm and the brand a print x', () => {
    assertEq(added(f => { regionsBase(f); const fm = f.formats.find(x => x.id === f.stories[0].format)!; fm.widthMm = undefined; }), [at(`regions mode needs a format with a size in mm, "${base().stories[0].format}" has none`)]);
    assertEq(added(f => { regionsBase(f); f.brand!.print = undefined; }), [at('regions mode needs a print block with "x:" in the .brand')]);
  });

  test('regions: the last region ends on the last field, fields and columns stay inside', () => {
    assertEq(added(f => { regionsBase(f); f.formats.find(x => x.id === f.stories[0].format)!.grid = { rows: 5, cols: 4 }; }), [at(`the last region ends on field 4, format "${base().stories[0].format}" has 5 fields`)], 'short');
    assertEq(added(f => { regionsBase(f); f.formats.find(x => x.id === f.stories[0].format)!.grid = { rows: 3, cols: 4 }; }).some(m => m.includes('are outside the format\'s 3 fields')), true, 'too many');
    assertEq(added(f => { regionsBase(f); f.formats.find(x => x.id === f.stories[0].format)!.grid = { rows: 4, cols: 3 }; }).some(m => m.includes('columns 2-4 are outside the format\'s 3 columns')), true, 'columns');
  });

  test('regions: distances in lines need a line grid and one of the brand\'s print lines', () => {
    const lined = (grid: boolean, gap: string) => (f: BrandFiles) => {
      const [a, b] = purpose(f).slots.map(sl => sl.id);
      regionsBase(f, `id: printed\nimage: none\n\nregion head\n  fields: 1-4\n  logo: top left\n  rule: 0.5mm ${gap}\n  place: ${a} top 1-4\n  place: ${b} bottom 1-4\n`);
      f.brand!.print = { ...f.brand!.print!, lines: [1, 2] };
      if (grid) f.formats = f.formats.map(x => ({ ...x, baseline: { lineMm: 4, field: 5, gap: 2, marginMm: 10 } }));
    };
    assertEq((added(lined(false, '1l'))).some(m => m.includes('has no line grid')), true, 'no grid');
    assertEq((added(lined(true, '3l'))).some(m => m.includes('rule space 3l is not one of')), true, 'not a print line');
    assertEq((added(lined(true, '2l'))), [], 'holds');
  });

  test('regions: a spread counts the columns of two pages, a box stands on one of them', () => {
    const spread = (cols: string, box = '') => (f: BrandFiles) => {
      const [a, b] = purpose(f).slots.map(sl => sl.id);
      regionsBase(f, `id: printed\nimage: none\n\nregion all\n  fields: 1-4\n${box}  place: ${a} top ${cols}\n  place: ${b} bottom 1-4\n  group: ${a}\n  stack: field 1\n`);
      for (const page of f.stories[0].pages) page.spread = true;
    };
    const own = (m: string[]) => m.filter(x => x.includes('composition "printed"'));
    assertEq(own(added(spread('5-8'))), [], 'columns 5-8 of 2 x 4');
    assertEq(own(added(spread('7-9'))).some(m => m.includes('columns 7-9 are outside the format\'s 8 columns')), true, 'past the second page');
    assertEq(own(added(spread('5-8', '  box: 3-6 0.5mm 0.5x\n'))).some(m => m.includes('lie across the fold')), true, 'box');
  });

  test('regions: by content, the rest keeps enough fields for its stack', () => {
    const relative = (t: string) => t.replace('fields: 1-2', 'fields: rest').replace('fields: 3-4', 'fields: content');
    const text = (f: BrandFiles) => { const [a, b] = purpose(f).slots.map(sl => sl.id); return `id: printed\nimage: none\n\nregion head\n  fields: 1-2\n  logo: top left\n  place: ${a} top 1-3\n  group: ${a}\n  stack: field 3\n\nregion foot\n  fields: 3-4\n  place: ${b} bottom right 2-4\n  group: ${b}\n  stack: neighbour 1.5x\n  size: ${b} 4x\n`; };
    assertEq(added(f => regionsBase(f, relative(text(f)).replace('stack: field 3', 'stack: field 2'))), [], 'fits: 4 fields, one for the foot');
    assertEq(added(f => regionsBase(f, relative(text(f)))), [], 'three fit');
    assertEq(added(f => regionsBase(f, relative(text(f)).replace('stack: field 3', 'stack: field 4'))), [at('region "head": it needs 4 fields, format "' + base().stories[0].format + '" leaves it at most 3')], 'too few');
  });

  test('regions: a stack distance is one of the print spacers', () => {
    assertEq(added(f => { regionsBase(f); f.brand!.print!.spacers = [0.5, 1]; }), [at('region "foot": stack distance 1.5x is not one of the brand\'s print spacers')]);
  });

  test('regions: elements lie inside the grid, take the purpose\'s slots, the brand\'s colours and the page\'s photos', () => {
    const [a] = purpose(base()).slots.map(sl => sl.id);
    const text = (cells: string, color: string) => `id: printed\nimage: none\n\non ${cells}: color ${color}\non 1-4 / 1: text ${a}\non 1-2 / 2: photo shot\n`;
    const with_ = (cells: string, color: string, photo = true) => (f: BrandFiles) => {
      regionsBase(f, text(cells, color));
      f.brand!.brandColors = { ...f.brand!.brandColors, sand: '#ddccaa' };
      if (photo) for (const page of f.stories[0].pages) page.placedPhotos = { shot: { photo: 'shot-one' } };
      f.photos = ['shot-one'];
    };
    const own = (m: string[]) => m.filter(x => x.includes('composition "printed"'));
    assertEq(own(added(with_('1-4 / 3-4', 'sand'))), [], 'holds');
    assertEq(own(added(with_('1-5 / 3-4', 'sand'))), [at('element "sand": columns 1-5 are outside the format\'s 4 columns')], 'columns');
    assertEq(own(added(with_('1-4 / 3-5', 'sand'))), [at('element "sand": fields 3-5 are outside the format\'s 4 fields')], 'fields');
    assertEq(own(added(with_('1-4 / 3', 'mud'))), [at('element "mud": "mud" is no brand colour')], 'colour');
    assertEq(own(added(with_('1-4 / 3', 'sand', false))).some(m => m.includes('names no "photo shot:"')), true, 'photo');
  });

  test('regions: parts of a marked text are marked by the page and all placed, a role is one of the kind, a fold needs a spread', () => {
    const [a] = purpose(base()).slots.map(sl => sl.id);
    const own = (m: string[]) => m.filter(x => x.includes('composition "printed"') || x.includes('marks more than one'));
    const with_ = (line: string, written: string) => (f: BrandFiles) => {
      regionsBase(f, `id: printed\nimage: none\n\n${line}`);
      for (const page of f.stories[0].pages) page.texts = { ...page.texts, [a]: written };
      for (const ex of f.stories[0].examples) for (const ep of ex.pages) delete ep.texts[a];
    };
    const parts = `on 1 / 1: text ${a}.before\non 1 / 2: text ${a}.mark\n`;
    assertEq(own(added(with_(parts, 'Very ==good=='))), [], 'holds');
    assertEq(own(added(with_(parts, 'Very good'))).some(m => m.includes('marks none')), true, 'no mark');
    assertEq(own(added(with_(parts, 'Very ==good== bread'))).some(m => m.includes(`no element places "${a}.after"`)), true, 'text lost');
    assertEq(own(added(with_(parts, '==a== ==b=='))).some(m => m.includes('marks more than one')), true, 'two marks');
    assertEq(own(added(with_(`on 1 / 1: text ${a} role nope\n`, 'x'))).some(m => m.includes('"nope" is no role')), true, 'role');
    assertEq(own(added(with_(`on 1-4 / 1: text ${a} size fit fold gap\n`, 'x'))).some(m => m.includes('needs a spread')), true, 'fold');
  });

  test('regions: items on cells name items of the purpose, columns of the format and lines of a line grid', () => {
    const own = (m: string[]) => m.filter(x => x.includes('composition "printed"'));
    const with_ = (line: string) => (f: BrandFiles) => regionsBase(f, `id: printed\nimage: none\n\n${line}`);
    assertEq(own(added(with_('on 1-4 / 1-4: items nope\n'))).some(m => m.includes('"nope" is no item')), true, 'item');
    assertEq(own(added(with_('on 1-4 / 1-4: items nope columns 1-2 3-4 gap 0l 1l\n'))).some(m => m.includes('no line grid')), true, 'lines');
  });

  test('regions: facing relations name elements of the page before that faces this one, document variables what the story says', () => {
    const pages = (second: string, change: (f: BrandFiles) => void = () => {}) => added(f => {
      regionsBase(f, 'id: printed\nimage: none\n\non 1-4 / 1: color sand\n');
      f.brand!.brandColors = { ...f.brand!.brandColors, sand: '#eeddcc' };
      const story = f.stories[0], p = purpose(f);
      f.compositions.push(parseCompositionFile(`id: facing-page\nimage: none\n\n${second}`, 'facing-page.composition'));
      p.preferredCompositions.push('facing-page');
      story.pages = ['printed', 'printed', 'facing-page', 'printed'].map(composition => ({ purpose: p.id, composition, texts: {} }));
      story.examples = [];
      delete story.prompt;
      f.formats.find(x => x.id === story.format)!.fold = 'inside';
      change(f);
    }).filter(m => m.includes('composition "facing-page"'));
    assertEq(pages('on mirror facing sand: color sand\n'), [], 'holds');
    assertEq(pages('on mirror facing clay: color sand\n').some(m => m.includes('has no element "clay"')), true, 'unknown');
    assertEq(pages('on 1 / 1: color sand rows facing sand\n'.replace(' rows facing sand', ''), f => { f.stories[0].pages[1].composition = 'facing-page'; }).length, 0, 'no relation, no check');
    assertEq(pages('on mirror facing sand: color sand\n', f => { f.formats.find(x => x.id === f.stories[0].format)!.fold = undefined; }).some(m => m.includes('"fold: inside"')), true, 'no fold');
    assertEq(pages('on mirror facing sand: color sand\n', f => { f.stories[0].pages.splice(0, 1); }).some(m => m.includes('faces')), true, 'faces none before');
    const folio = (value: string) => pages('on 1 / 1: text kicker\n', f => { const p = purpose(f); const slot = p.slots[0]; slot.value = value; const c = f.compositions[f.compositions.length - 1]; (c.elements![0] as { slots: string[] }).slots = [slot.id]; });
    assertEq(folio('{folio}').filter(m => m.includes('fixed') || m.includes('{')), [], 'folio');
    assertEq(folio('{story title}').some(m => m.includes('needs a "story title:" line')), true, 'story line');
  });

  test('regions: a repeated region holds its item\'s slots, the others the rest', () => {
    const [a, b] = purpose(base()).slots.map(sl => sl.id);
    // The item's slot moves into item blocks in every example that writes it
    const items = (f: BrandFiles) => {
      purpose(f).items = [{ id: 'row', slots: [b] }];
      for (const st of f.stories) for (const ex of st.examples) for (const ep of ex.pages) {
        if (ep.texts[b] === undefined) continue;
        ep.items = [{ item: 'row', texts: { [b]: ep.texts[b] } }];
        delete ep.texts[b];
      }
    };
    const text = (repeat: string, head = a) => `id: printed\nimage: none\n\nregion head\n  fields: rest\n  logo: top left\n  place: ${head} top 1-3\n\nregion row\n${repeat}  fields: content\n  place: ${b} bottom 1-4\n  size: ${b} 4x\n`;
    assertEq(added(f => { items(f); regionsBase(f, text('  repeat: row\n')); }), [], 'fits');
    assertEq(added(f => { items(f); regionsBase(f, text('  repeat: lane\n')); }).includes(at('region "row": repeat "lane" is no item of purpose "' + purpose(base()).id + '"')), true, 'unknown item');
    assertEq(added(f => { items(f); regionsBase(f, text('')); }).includes(at(`region "row": slot "${b}" belongs to item "row", a region with "repeat: row" holds it`)), true, 'item slot outside');
    assertEq(added(f => { items(f); regionsBase(f, text('  repeat: row\n').replace(`place: ${b} bottom 1-4`, `place: ${a} bottom 1-4`).replace(`place: ${a} top 1-3`, `place: ${b} top 1-3`)); }).includes(at(`region "row": slot "${a}" is no slot of item "row", the region repeats per row`)), true, 'page slot inside');
    // A region whose items flow down columns places the page's slots at their foot, never an item's
    const flowing = (foot: string) => `id: printed\nimage: none\n\nregion head\n  fields: 1-2\n  logo: top left\n\nregion rows\n  fields: 3-4\n  repeat: row\n  columns: 1-2 3-4\n  place: ${foot} bottom 3-4\n  size: ${foot} 2x\n`;
    assertEq(added(f => { items(f); regionsBase(f, flowing(a)); }), [], 'a page slot at the columns\' foot');
    assertEq(added(f => { items(f); regionsBase(f, flowing(b)); }).includes(at(`region "rows": slot "${b}" belongs to item "row", a region with "repeat: row" holds it`)), true, 'an item slot at the foot');
  });

  test('regions: every slot is a slot of the purpose', () => {
    const msgs = added(f => { regionsBase(f, `id: printed\nimage: none\n\nregion all\n  fields: 1-4\n  place: ghost top 1-2\n  group: ghost\n  stack: field 1\n`); });
    assertEq(msgs, [at('region "all": slot "ghost" is not a slot of purpose "' + purpose(base()).id + '"')]);
  });
}

test('a slot colour is a slot of the themes', () => {
  const p = purpose(base());
  const key = Object.keys(Object.values(base().brand!.themes!)[0])[0];
  assertEq(added(f => { purpose(f).slots[0].colorRef = key; }), [], 'known');
  assertEq(added(f => { purpose(f).slots[0].colorRef = 'neon'; }), [`error ${p.id}.purpose: slot "${p.slots[0].id}": color "neon" is not a slot of the .brand's themes`]);
});

test('variables in a purpose example fill from the place, the .time and the example\'s work', () => {
  const p = purpose(base());
  const slot = Object.keys(p.examples[0].texts)[0];
  const at = `error ${p.id}.purpose: example 1, slot "${slot}": `;
  const withText = (text: string, more?: (f: BrandFiles) => void) => added(f => { purpose(f).examples[0].texts = { [slot]: text }; more?.(f); });
  assertEq(withText('{work}, {price}, {weekday short}'), [], 'the work\'s facts and a calendar variable');
  assertEq(withText('{price}', f => { purpose(f).examples[0].work = undefined; }), [`${at}variable "{price}" needs a work: on the example`]);
  assertEq(withText('{person}'), [`${at}variable "{person}" needs a person, which a purpose example cannot name`]);
  assertEq(withText('{season}'), [`${at}variable "{season}" needs season blocks in the .time (the brand has no .time)`]);
  assertEq(withText('{address}', f => { f.places = []; }).includes(`${at}variable "{address}" needs a place: add a .place file`), true, 'no place');
  assertEq(withText('{nothing}'), [`${at}unknown variable "{nothing}"`]);
});

test('type edges: a format\'s typed capital height that is not the running text\'s is a warning', () => {
  const drift = (cap: number) => added(f => {
    const story = f.stories[0], format = f.formats.find(x => x.id === story.format)!, p = f.purposes.find(x => x.id === story.pages[0].purpose)!;
    p.use = 'paper';
    f.brand!.print = { ...f.brand!.print, unit: 30 };
    f.brand!.typographies = { ...f.brand!.typographies, running: { weight: 400, size: 3, lineHeight: 1.2, cap: 0.3 } };
    f.brand!.roles = { ...f.brand!.roles, paper: { text: { style: 'running' } } };
    Object.assign(format, { widthMm: 300, heightMm: 400, baseline: { lineMm: 5, field: 6, gap: 1, marginMm: 20, capMm: cap, gutterMm: 7 } });
  }).filter(m => m.includes('edges: cap'));
  assertEq(drift(3), [], '0.3x of 10 mm');
  assertEq(drift(2.6).length, 1);
});

test('two files of one id', () => {
  assertEq(added(f => { f.formats.push(f.formats[0]); }), [`error ${base().formats[0].id}.format: more than one .format has the id "${base().formats[0].id}"`]);
});

test('stories and fact files are checked, with the file as its own field', () => {
  const issues = checkFiles({ ...base(), works: [] });
  const story = issues.find(i => i.file.endsWith('.story'));
  assertEq(!!story && !story.message.startsWith(story.file), true, 'a story problem without its file prefix');
});

test('palette: strong needs families that name a strong pair', () => {
  const file = `${purpose(base()).id}.purpose`;
  assertEq(added(f => { purpose(f).palette = 'strong'; f.brand!.colorFamilies = undefined; }).filter(i => i.includes('strong')), [`warning ${file}: palette: strong, but no color family of the .brand names a strong: pair`]);
  const family = (name: string, strong?: string) => ({ name, season: name.toLowerCase(), colors: [], pairs: [], ...(strong ? { strong } : {}) });
  const system = (...families: ReturnType<typeof family>[]) => ({ order: 'cycle' as const, borrow: 'both' as const, distance: 1, shared: [], families });
  assertEq(added(f => { purpose(f).palette = 'strong'; f.brand!.colorFamilies = system(family('Dawn', 'Dawn-1'), family('Dusk')); }).filter(i => i.includes('strong')), [`warning ${file}: palette: strong, but family Dusk names no strong: pair`]);
  assertEq(added(f => { purpose(f).palette = 'strong'; f.brand!.colorFamilies = system(family('Dawn', 'Dawn-1')); }).filter(i => i.includes('strong')), []);
});

test('goal ids of purposes, examples and framings are the identity\'s', () => {
  const p = purpose(base());
  const b = base().brand!;
  assertEq(added(f => { purpose(f).goal = 'sales'; }), [`error ${p.id}.purpose: goal "sales" is not in the .identity`]);
  assertEq(added(f => { purpose(f).examples[0].goal = 'sales'; }), [`error ${p.id}.purpose: example 1: goal "sales" is not in the .identity`]);
  assertEq(added(f => { f.brand!.framings![0].goals = ['sales']; }), [`error ${b.id}.brand: framing "${b.framings![0].id}": goal "sales" is not in the .identity`]);
  assertEq(added(f => { purpose(f).goal = 'constructor'; }).length, 1, 'no inherited keys');
  assertEq(added(f => { f.identity = undefined; purpose(f).goal = 'sales'; }), [], 'without an identity nothing is checked');
});

test('palette: names themes and color families of the .brand', () => {
  const file = `${purpose(base()).id}.purpose`;
  const [one, two] = Object.keys(base().brand!.themes!);
  const palette = (value: string, more?: (f: BrandFiles) => void) => added(f => { purpose(f).palette = value; more?.(f); });
  assertEq(palette('dynamic'), []);
  assertEq(palette(one), []);
  assertEq(palette(`rotate ${one}, ${two ?? one}`), []);
  assertEq(palette('Neon'), [`error ${file}: palette: theme "Neon" is not in the .brand`]);
  assertEq(palette(`rotate ${one}, Neon`), [`error ${file}: palette: theme "Neon" is not in the .brand`]);
  assertEq(palette('family Frost'), [`error ${file}: palette: color family "Frost" is not in the .brand`]);
});

test('the same context in three purposes is a warning', () => {
  const copies = (n: number) => added(f => {
    purpose(f).context = 'Read on the way to work.';
    for (let i = 1; i < n; i++) f.purposes.push({ ...purpose(f), id: `copy-${i}` });
  }).filter(i => i.includes('context'));
  assertEq(copies(2), []);
  assertEq(copies(3), [`warning ${purpose(base()).id}.purpose: context: the same text is also in copy-1.purpose, copy-2.purpose; it belongs upstream, in the .identity or the .brand`]);
});

test('a subfolder with its own .brand is its own brand folder; a second .brand among the files is still an error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bi-check-'));
  try {
    cpSync(DIR, dir, { recursive: true });
    const own = checkFolder(dir);
    mkdirSync(join(dir, 'lab'));
    cpSync(join(DIR, 'krume.brand'), join(dir, 'lab', 'krume.brand'));
    writeFileSync(join(dir, 'lab', 'draft.purpose'), 'not a purpose\n');
    const nested = checkFolder(dir);
    assertEq(nested.errors, own.errors, 'errors');
    assertEq(nested.counts, own.counts, 'counts');
    assertEq(nested.warnings.filter(w => !own.warnings.includes(w)), ['lab/: has its own .brand, so it is a brand folder of its own and is not checked here']);
    cpSync(join(DIR, 'krume.brand'), join(dir, 'purposes', 'old.brand'));
    assertEq(checkFolder(dir).errors.some(e => e.startsWith('more than one .brand file')), true, 'second .brand');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
