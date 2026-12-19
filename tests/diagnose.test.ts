/**
 * Tests for diagnose (every problem of a set of files, with its line) and for the lines of checkFiles.
 *
 * Run: npm test
 */

import { diagnose, checkFiles, parseBrandFile, parseIdentityFile, parsePurposeFile, parseFormatFile, parseCompositionFile, parseStoryFile, parsePlaceFile, parseTimeFile, parsePersonFile, parseGroupFile, parseWorkFile, type BrandFiles, type Diagnostic } from '../parser/index';
import { checkFolder } from '../cli/check';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

/** The lines of a fixture, so that a line number can be read off the list: line 1 is the first entry. */
const text = (...lines: string[]) => lines.join('\n') + '\n';
const short = (d: Diagnostic) => `${d.line ?? '-'} ${d.message}`;

/** Assert the problems of one file: each as [line, part of the message], in order, and no others. */
function problems(name: string, content: string, expected: [number | undefined, string][]) {
  const found = diagnose([{ name, content }]);
  const ok = found.length === expected.length && expected.every(([line, part], i) => found[i].line === line && found[i].message.includes(part));
  if (!ok) throw new Error(`expected\n        ${expected.map(([l, p]) => `${l ?? '-'} ${p}`).join('\n        ')}\n      got\n        ${found.map(short).join('\n        ') || '(nothing)'}`);
}

// ── Valid files: a small brand ───────────────────────────────────────────────

const BRAND = text(
  'id: north',                        // 1
  'name: North',                      // 2
  'language: en',                     // 3
  'locale: en-GB',                    // 4
  '',                                 // 5
  'brand-colors',                     // 6
  '  ink: #101010',                   // 7
  '  paper: #FAFAFA',                 // 8
  '',                                 // 9
  'theme Day',                        // 10
  '  background: $paper',             // 11
  '  text-primary: $ink',             // 12
  '  logo: $ink',                     // 13
);
const IDENTITY = text(
  'essence: Plain and warm', 'promise: We say what we do',
  'voice', '  register: informal', '  persona: a neighbour', '  always:', '    - Say it once', '  never:', '    - Shout',
  'pillars', '  primary: craft', '  avoid: hype',
  'audience locals', '  label: Locals', '  motivation: to drop in', '  language: plain',
);
const PURPOSE = text(
  'id: note',                         // 1
  'compositions: plain',              // 2
  '',                                 // 3
  'slot primary',                     // 4
  '  label: Headline',                // 5
  '  font: Sans 700',                 // 6
  '  size: 5',                        // 7
  '  lineHeight: 1.2',                // 8
  '  maxLength: 40',                  // 9
  '',                                 // 10
  'example',                          // 11
  '  primary: Good morning',          // 12
);
const COMPOSITION = text('id: plain', 'logo: row 1 left', 'primary row 3 cols 1--4 left');
const FORMAT = text('id: square', 'label: Square', 'sublabel: 1:1', 'category: instagram', 'size: 1080 1080');
const STORY = text('id: day', 'format: square', '', 'page', '  purpose: note', '  primary: Open at nine');
const PLACE = text('id: shop', 'name: North Shop', '', 'hours', '  mon-fri: 09:00-17:00');
const TIME = text('founded: 2019', '', 'daily', '  open: 09:00');
const PERSON = text('id: sam', 'role: baker');
const GROUP = text('id: crew', 'name: The Crew', 'role: the team');
const WORK = text('id: loaf', 'title: The Loaf', 'kind: bread');

const VALID = [
  { name: 'north.brand', content: BRAND },
  { name: 'north.identity', content: IDENTITY },
  { name: 'note.purpose', content: PURPOSE },
  { name: 'plain.composition', content: COMPOSITION },
  { name: 'square.format', content: FORMAT },
  { name: 'day.story', content: STORY },
  { name: 'shop.place', content: PLACE },
  { name: 'north.time', content: TIME },
  { name: 'sam.person', content: PERSON },
  { name: 'crew.group', content: GROUP },
  { name: 'loaf.work', content: WORK },
];

console.log('\ndiagnose:');

test('a valid set gives no problems', () => {
  assertEq(diagnose(VALID), [], 'problems');
});

test('a file that is no Brand Intent file is passed over', () => {
  assertEq(diagnose([{ name: 'notes.md', content: 'anything' }, { name: 'index.json', content: '[' }]), [], 'problems');
});

// ── Several problems in one file, each with its line ─────────────────────────

test('.brand: every theme slot and block, each on its line', () => {
  problems('north.brand', text(
    'id: north', 'name: North', 'locale: en-GB',       // 1–3, no language
    'brand-colors', '  ink: #101010',                  // 4–5
    'theme Day', '  background: $papper', '  text-primary: $ink', '  logo: $inc',  // 6–9
    'background wash', '  kind: paint',                // 10–11
    'finish dust', '  kind: grain', '  size: 0.2',     // 12–14
    'color-mode: loud',                                // 15
  ), [
    [undefined, 'missing required field "language"'],
    [7, 'unknown brand color "$papper"'],
    [9, 'unknown brand color "$inc"'],
    [10, 'needs "kind: gradient"'],
    [12, 'needs "amount:"'],
    [15, 'color-mode must be'],
  ]);
});

test('.brand: a family that fails is not followed by what only follows from it', () => {
  problems('north.brand', text(
    'id: north', 'name: North', 'language: en', 'locale: en-GB',
    'color-families', '  family Dusk', '    core: red', '    pairs', '      #000000 / #FFFFFF',  // 5–9
    'theme Day', '  background: $dusk-core',                                                     // 10–11
  ), [[7, 'must be "#HEX"']]);
});

test('.identity: several unknown keys and missing fields', () => {
  problems('north.identity', text(
    'essence: Plain',                  // 1
    'slogan: Buy',                     // 2
    'voice',                           // 3
    '  register: informal',            // 4
    '  tone: loud',                    // 5
    'audience locals',                 // 6
    '  label: Locals',                 // 7
  ), [
    [undefined, '"promise:"'],
    [undefined, 'voice.persona'],
    [undefined, 'pillars.primary'],
    [undefined, 'pillars.avoid'],
    [2, 'unknown top-level key "slogan"'],
    [3, 'voice.always'],
    [3, 'voice.never'],
    [5, 'unknown voice key "tone"'],
    [6, 'missing required field "motivation:"'],
    [6, 'missing required field "language:"'],
  ]);
});

test('.purpose: bad lines, two slots and an example', () => {
  problems('note.purpose', text(
    'id: note',                        // 1
    'compositions: plain',             // 2
    'density: heavy',                  // 3
    'slot primary',                    // 4
    '  font: Sans 700',                // 5
    '  size: big',                     // 6
    '  lineHeight: 1.2',               // 7
    '  maxLength: 40',                 // 8
    'slot secondary',                  // 9
    '  typography: body',              // 10
    '  maxLength: 80',                 // 11
    'slot nope',                       // 12
    '  label: Never read',             // 13
    'example',                         // 14
    '  primary: Hello',                // 15
    '  meta: Not declared',            // 16
  ), [
    [3, 'invalid density'],
    [6, 'invalid size'],
    [9, 'slot "secondary" missing label'],
    [9, 'filled by no example'],
    [12, 'slot "nope" missing maxLength'], [12, 'slot "nope" is filled by no example'],
    [16, 'does not declare'],
  ]);
});

test('.purpose: a broken property is not reported again as a missing one', () => {
  problems('note.purpose', PURPOSE.replace('maxLength: 40', 'maxLength: many'), [[9, 'invalid maxLength']]);
});

test('.composition: header lines and lines inside a flow', () => {
  problems('plain.composition', text(
    'id: plain',                       // 1
    'mode: free',                      // 2
    'logo: somewhere',                 // 3
    'flow:',                           // 4
    '  | nope left',                   // 5
    '  | primary left',                // 6
    '  direction: sideways',           // 7
    'sticky: middle',                  // 8
  ), [[2, 'invalid mode'], [3, 'invalid logo line'], [7, 'invalid direction'], [8, 'invalid sticky position']]);
});

test('.format: bad values and a missing key', () => {
  problems('square.format', text('id: square', 'label: Square', 'category: tv', 'size: 1080', 'danger: 1 2 3'),
    [[undefined, '"sublabel"'], [3, 'category must be'], [4, 'size requires 2'], [5, 'danger requires']]);
});

test('.story: page lines, a page without purpose and an example', () => {
  problems('day.story', text(
    'id: day',                         // 1
    'colour: red',                     // 2
    'page',                            // 3
    '  primary: {noon}',               // 4
    'page',                            // 5
    '  purpose: note',                 // 6
    '  repeat: often',                 // 7
    'example',                         // 8
    '  page 7',                        // 9
    '    primary: Hello',              // 10
  ), [[undefined, 'missing "format:"'], [2, 'unexpected'], [3, 'without "purpose:"'], [4, 'unknown variable'], [7, 'invalid repeat'], [9, 'example fills page 7']]);
});

test('a header that does not parse takes its lines with it', () => {
  problems('day.story', STORY.replace('page\n', 'pages\n'), [[undefined, 'no pages defined'], [4, 'unexpected "pages"']]);
});

test('.place: days, ranges and keys', () => {
  problems('shop.place', text(
    'id: shop', 'name: Shop', 'latitude: north', 'longitude: 500',        // 1–4
    'colour: red',                                                        // 5
    'hours', '  funday: 09:00-17:00', '  mon: 9-5', '  tue: 09:00-17:00', // 6–9
  ), [[3, 'latitude must be'], [4, 'longitude must be'], [5, 'unknown key "colour"'], [7, 'invalid days'], [8, 'invalid opening range']]);
});

test('.time: seasons, moments and keys', () => {
  problems('north.time', text(
    'founded: soon',                                        // 1
    'season spring', '  from: 13-01', '  label: Spring',    // 2–4
    'season summer', '  from: 06-01',                       // 5–6
    'daily', '  open: nine', '  close: 18:00',              // 7–9
  ), [[1, 'founded must be'], [3, 'from must be'], [5, 'needs label:'], [8, 'must be "HH:MM"']]);
});

test('.person, .group and .work: every key that is wrong', () => {
  problems('sam.person', text('id: Sam', 'since: lately', 'until: never', 'age: 4'),
    [[undefined, 'needs role:'], [1, 'kebab-case'], [2, 'since must be'], [3, 'until must be'], [4, 'unknown key "age"']]);
  problems('crew.group', text('id: crew', 'members: Sam, kim', 'links: here'),
    [[undefined, 'needs name:'], [undefined, 'needs role:'], [2, 'members must be'], [3, 'links must be']]);
  problems('loaf.work', text('id: loaf', 'on: 2026-13-40', 'lead: soon', 'days: someday', 'review', '  Very good.'),
    [[undefined, 'needs title:'], [undefined, 'needs kind:'], [2, 'on must be'], [3, 'lead must be'], [4, 'days must be'], [5, 'review needs by:']]);
});

test('a date no calendar has is a problem with its line, not a crash of the parser', () => {
  problems('sam.person', 'id: sam\nrole: baker\nuntil: 2026-13-40\n', [[3, 'until must be']]);
  problems('shop.place', 'id: shop\nname: Shop\nopening: 2026-00-10\n', [[3, 'opening must be']]);
});

test('lines that are only wrong for where they stand are reported once per run', () => {
  problems('shop.place', text('id: shop', 'name: Shop', '  mon: 09:00-17:00', '  tue: 09:00-17:00'), [[3, 'unexpected indent']]);
});

// ── Across files, severity, and agreement with the parsers ───────────────────

test('problems of several files, in the order the files are given', () => {
  const found = diagnose([
    { name: 'a.person', content: 'id: a\nrole: baker\nage: 3\n' },
    { name: 'north.brand', content: BRAND },
    { name: 'places/b.place', content: 'id: b\nname: B\ncolour: red\n' },
  ]);
  assertEq(found.map(d => [d.severity, d.file, d.line]), [['error', 'a.person', 3], ['error', 'places/b.place', 3]], 'problems');
});

test('a parser warning is a warning with its line', () => {
  const found = diagnose([{ name: 'note.purpose', content: PURPOSE.replace('compositions: plain', 'compositions: plain\nicon: star') }]);
  assertEq(found.map(d => [d.severity, d.line]), [['warning', 3]], 'problems');
});

test('what the parser throws is among the problems, word for word', () => {
  const broken = (content: string) => content + '\n  nonsense: x\nnonsense\n';
  const parsers: Record<string, (c: string, f: string) => unknown> = {
    brand: parseBrandFile, identity: parseIdentityFile, purpose: parsePurposeFile, composition: parseCompositionFile, format: parseFormatFile,
    story: parseStoryFile, place: parsePlaceFile, time: parseTimeFile, person: parsePersonFile, group: parseGroupFile, work: parseWorkFile,
  };
  for (const { name, content } of VALID) {
    const source = broken(content);
    let thrown: string | undefined;
    try { parsers[name.split('.').pop()!](source, name); } catch (err) { thrown = (err as Error).message; }
    const found = diagnose([{ name, content: source }]);
    if (thrown === undefined) { assertEq(found, [], name); continue; }
    if (!found.some(d => thrown!.endsWith(d.message))) throw new Error(`${name}: "${thrown}" is not in ${found.map(short).join(' | ')}`);
  }
});

test('diagnosing leaves the parsers as they were: they throw the first problem again', () => {
  diagnose([{ name: 'a.person', content: 'age: 3\n' }]);
  let thrown = '';
  try { parsePersonFile('age: 3\nrole: x\n', 'a.person'); } catch (err) { thrown = (err as Error).message; }
  assertEq(thrown, 'a.person:1: unknown key "age" (expected id, name, role, since, place, group, reason, context, photos, consent, until or a quote block)', 'thrown');
});

// ── checkFiles: the line a cross-file problem is on ─────────────────────────

console.log('\ncheckFiles lines:');

function folder(change: Record<string, string>): BrandFiles {
  const src = { brand: BRAND, identity: IDENTITY, purpose: PURPOSE, composition: COMPOSITION, format: FORMAT, story: STORY, person: PERSON, group: GROUP, work: WORK, ...change };
  return {
    brand: parseBrandFile(src.brand, 'north.brand'),
    identity: parseIdentityFile(src.identity, 'north.identity'),
    formats: [parseFormatFile(src.format, 'square.format')],
    compositions: [parseCompositionFile(src.composition, 'plain.composition')],
    purposes: [parsePurposeFile(src.purpose, 'note.purpose')],
    stories: [parseStoryFile(src.story, 'day.story')],
    places: [], time: null,
    people: [parsePersonFile(src.person, 'sam.person')],
    groups: [parseGroupFile(src.group, 'crew.group')],
    works: [parseWorkFile(src.work, 'loaf.work')],
    sources: {
      'north.brand': src.brand, 'note.purpose': src.purpose, 'plain.composition': src.composition, 'square.format': src.format,
      'day.story': src.story, 'sam.person': src.person, 'crew.group': src.group, 'loaf.work': src.work,
    },
  };
}
const lines = (change: Record<string, string>) => checkFiles(folder(change)).filter(i => i.severity === 'error').map(i => [i.file, i.line]);

test('the small brand fits together', () => {
  assertEq(checkFiles(folder({})), [], 'issues');
});

test('keys of a purpose and a format', () => {
  assertEq(lines({
    purpose: PURPOSE.replace('compositions: plain', 'compositions: plain, gone\npalette: Night\nscope\n  audience: visitors'),
    format: FORMAT + 'purposes: note, gone\n',
  }), [['square.format', 6], ['note.purpose', 2], ['note.purpose', 5], ['note.purpose', 3]], 'lines');
});

test('a fact file and what it names', () => {
  assertEq(lines({ person: PERSON + 'group: band\nplace: nowhere\n', group: GROUP + 'members: kim\n', work: WORK + 'by: kim\nwhen: summer\n' }),
    [['sam.person', 3], ['sam.person', 4], ['crew.group', 4], ['loaf.work', 4], ['loaf.work', 5]], 'lines');
});

test('a story: the page and the key', () => {
  const story = text(
    'id: day', 'format: tall', '',                                                   // 1–3
    'page', '  purpose: note', '  primary: Open at nine', '',                         // 4–7
    'page', '  purpose: note', '  theme: Night', '  primary:', '    {founded} and then a very long line that is longer than forty characters', // 8–12
  );
  assertEq(lines({ story }), [['day.story', 2], ['day.story', 10], ['day.story', 12], ['day.story', 11]], 'lines');
});

test('an issue of the whole file, or without its text, has no line', () => {
  const issues = checkFiles(folder({ composition: COMPOSITION.replace('id: plain', 'id: other') }));
  assertEq(issues.find(i => i.file === 'other.composition')?.line, undefined, 'unused composition');
  const without = folder({ format: FORMAT + 'purposes: gone\n' });
  delete without.sources;
  assertEq(checkFiles(without).map(i => i.line), [undefined], 'no sources');
});

// ── brand-intent check ──────────────────────────────────────────────────────

console.log('\nbrand-intent check:');

test('every problem of every file, with its line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brand-intent-'));
  try {
    mkdirSync(join(dir, 'purposes'));
    mkdirSync(join(dir, 'compositions'));
    writeFileSync(join(dir, 'north.brand'), BRAND.replace('$paper', '$papper').replace('logo: $ink', 'logo: $inc'));
    writeFileSync(join(dir, 'purposes', 'note.purpose'), PURPOSE.replace('compositions: plain', 'compositions: plain, gone'));
    writeFileSync(join(dir, 'compositions', 'plain.composition'), COMPOSITION);
    const { errors } = checkFolder(dir);
    assertEq(errors, [
      'north.brand:11: theme slot "background" references unknown brand color "$papper"',
      'north.brand:13: theme slot "logo" references unknown brand color "$inc"',
      'purposes/note.purpose:2: compositions: composition "gone" does not exist',
    ], 'errors');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
