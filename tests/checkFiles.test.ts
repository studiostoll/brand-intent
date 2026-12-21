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

test('a purpose names a composition that is not there, or none', () => {
  const file = `${purpose(base()).id}.purpose`;
  assertEq(added(f => { purpose(f).preferredCompositions.push('gone'); }), [`error ${file}: compositions: composition "gone" does not exist`]);
  const none = added(f => { purpose(f).preferredCompositions = []; });
  assertEq(none.includes(`warning ${file}: compositions: is empty, so the purpose is never placed on a canvas`), true, 'empty');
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

test('"of" in a purpose example names any of the brand\'s places', () => {
  const p = purpose(base());
  const slot = Object.keys(p.examples[0].texts)[0];
  const at = `error ${p.id}.purpose: example 1, slot "${slot}": `;
  const withText = (text: string) => added(f => { f.places = [{ id: 'quay', name: 'Quay', description: '' }, { id: 'mill', name: 'Mill', description: '' }]; purpose(f).examples[0].texts = { [slot]: text }; }).filter(i => i.startsWith(at));
  assertEq(withText('{place of mill}'), []);
  assertEq(withText('{place}'), [`${at}variable "{place}": say which place: {place of quay}`]);
  assertEq(withText('{place of pier}'), [`${at}variable "{place of pier}": no place "pier"`]);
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
