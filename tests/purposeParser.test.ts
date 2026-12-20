/**
 * Tests for .purpose slot typography overrides.
 *
 * Run: npm test
 */

import { parsePurposeFile, checkPurpose } from '../parser/purposeParser';
import { parseTimeFile } from '../parser/timeParser';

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

const PURPOSE = (override: string) => `id: p\ncompositions: panel\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n  override:\n${override}`;

console.log('\npurpose overrides:');

test('hyphenate: bare, true, false, fit', () => {
  const h = (line: string) => parsePurposeFile(PURPOSE(`    ${line}\n`), 'p.purpose').slots[0].typographyOverrides?.hyphenate;
  assertEq(h('hyphenate'), true, 'bare');
  assertEq(h('hyphenate: true'), true, 'true');
  assertEq(h('hyphenate: false'), false, 'false');
  assertEq(h('hyphenate: fit'), 'fit', 'fit');
});

test('override lineHeight: a multiplier or a percentage', () => {
  const lh = (v: string) => parsePurposeFile(PURPOSE(`    lineHeight: ${v}\n`), 'p.purpose').slots[0].typographyOverrides?.lineHeight;
  assertEq(lh('1.1'), 1.1, 'multiplier');
  assertEq(lh('110%'), 1.1, 'percent');
  let said = '';
  try { lh('tight'); } catch (e) { said = (e as Error).message; }
  assertEq(/invalid lineHeight "tight"/.test(said), true, 'neither');
});

test('a purpose names at least one composition', () => {
  const said = (src: string) => { try { parsePurposeFile(src, 'sign.purpose'); return ''; } catch (e) { return (e as Error).message; } };
  assertEq(/missing "compositions:" line/.test(said('id: sign\n')), true, 'no line');
  assertEq(/compositions: none is gone/.test(said('id: sign\ncompositions: none\n')), true, 'none');
  assertEq(/compositions: none is gone/.test(said('id: sign\ncompositions: none, panel\n')), true, 'none with a list');
});

test('use: names the kind of use a purpose serves', () => {
  assertEq(parsePurposeFile('id: sign\nuse: sign\ncompositions: panel\n', 'sign.purpose').use, 'sign', 'use');
  assertEq(parsePurposeFile('id: sign\ncompositions: panel\n', 'sign.purpose').use, undefined, 'without');
  const said = (src: string) => { try { parsePurposeFile(src, 'sign.purpose'); return ''; } catch (e) { return (e as Error).message; } };
  assertEq(/invalid use "Sign Board"/.test(said('id: sign\nuse: Sign Board\ncompositions: panel\n')), true, 'shape');
  assertEq(/duplicate "use:"/.test(said('id: sign\nuse: a\nuse: b\ncompositions: panel\n')), true, 'twice');
});
test('a slot named like a composition keyword is refused', () => {
  const said = (id: string) => { try { parsePurposeFile(`id: p\ncompositions: panel\n\nslot ${id}\n  label: X\n  typography: body\n  maxLength: 5\n  value: x\n`, 'p.purpose'); return ''; } catch (e) { return (e as Error).message; } };
  for (const id of ['logo', 'flow', 'photo', 'spacer-wide', 'divider-thin']) assertEq(said(id).includes(`"${id}" can't name a slot`), true, id);
  assertEq(said('opening-hours'), '', 'a plain name');
});
test('trim: cap, side, cap side or none per slot, anything else throws', () => {
  const t = (line: string) => parsePurposeFile(PURPOSE(`    ${line}\n`), 'p.purpose').slots[0].typographyOverrides?.trim;
  assertEq(t('trim: cap'), 'cap', 'cap');
  assertEq(t('trim: none'), 'none', 'none');
  assertEq(t('trim: side'), 'side', 'side');
  assertEq(t('trim: cap side'), 'cap side', 'both');
  let order = '';
  try { t('trim: side cap'); } catch (e) { order = (e as Error).message; }
  assertEq(order.includes('expected cap, side, cap side or none'), true, 'one order');
  let said = '';
  try { t('trim: x-height'); } catch (e) { said = (e as Error).message; }
  assertEq(/invalid trim "x-height"/.test(said), true, 'unknown');
});

test('balance-shrink: a percentage per slot, 0% kept, anything else throws', () => {
  const t = (line: string) => parsePurposeFile(PURPOSE(`    ${line}\n`), 'p.purpose').slots[0].typographyOverrides?.balanceShrink;
  assertEq(t('balance-shrink: 8%'), 8, '8%');
  assertEq(t('balance-shrink: 0%'), 0, '0% turns it off');
  let said = '';
  try { t('balance-shrink: 20%'); } catch (e) { said = (e as Error).message; }
  assertEq(/invalid balance-shrink "20%"/.test(said), true, 'out of range');
});

test('wrap: balance or none per slot, anything else throws', () => {
  const t = (line: string) => parsePurposeFile(PURPOSE(`    ${line}\n`), 'p.purpose').slots[0].typographyOverrides?.wrap;
  assertEq(t('wrap: balance'), 'balance', 'balance');
  assertEq(t('wrap: none'), 'none', 'none');
  let said = '';
  try { t('wrap: pretty'); } catch (e) { said = (e as Error).message; }
  assertEq(/invalid wrap "pretty"/.test(said), true, 'unknown');
});

test('a purpose without slots is a page without text', () => {
  const p = parsePurposeFile('id: plain\ncompositions: panel\n', 'plain.purpose');
  assertEq(p.slots.length, 0, 'slots');
  assertEq(p.examples.length, 0, 'examples');
  let said = '';
  try { parsePurposeFile('id: plain\ncompositions: panel\n\nexample\n  primary: A line\n', 'plain.purpose'); } catch (e) { said = (e as Error).message; }
  assertEq(/which the purpose does not declare/.test(said), true, 'an example has no slot to fill');
});

test('camera: false hides, front | rear override facing', () => {
  const c = (line: string) => {
    const p = parsePurposeFile(`id: p\ncompositions: panel\n${line}\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n`, 'p.purpose');
    return [p.camera, p.cameraFacing];
  };
  assertEq(c('camera: false'), [false, undefined], 'false');
  assertEq(c('camera: true'), [true, undefined], 'true');
  assertEq(c('camera: front'), [true, 'front'], 'front');
  assertEq(c('camera: rear'), [true, 'rear'], 'rear');
});

test('scrim: none takes the brand scrim off the purpose', () => {
  const s = (line: string) => () => parsePurposeFile(`id: p\ncompositions: panel\n${line}\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n`, 'p.purpose').scrim;
  assertEq(s('scrim: none')(), 'none', 'none');
  assertEq(s('')(), undefined, 'absent');
  assertThrows(s('scrim: 30%'), /invalid scrim "30%"/, 'a strength');
});

test('scrim: paragraph and line put a ground behind each paragraph or line', () => {
  const s = (line: string) => parsePurposeFile(`id: p\ncompositions: panel\n${line}\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n`, 'p.purpose').scrim;
  assertEq(s('scrim: paragraph'), 'paragraph', 'paragraph');
  assertEq(s('scrim: line'), 'line', 'line');
  assertThrows(() => s('scrim: box'), /invalid scrim "box" \(expected none, paragraph or line/, 'a look is no value');
});

test('a slot scrim overrides the purpose scrim for that slot', () => {
  const p = (line: string) => () => parsePurposeFile(`id: p\ncompositions: panel\nscrim: none\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n\nslot secondary\n  label: Subline\n  typography: headline\n  maxLength: 40\n  samples: b\n${line}\n`, 'p.purpose');
  const parsed = p('  scrim: line')();
  assertEq(parsed.scrim, 'none', 'the purpose keeps its own');
  assertEq(parsed.slots.find(x => x.id === 'secondary')?.scrim, 'line', 'the slot has its own');
  assertEq(parsed.slots.find(x => x.id === 'primary')?.scrim, undefined, 'another slot has none');
  assertThrows(p('  scrim: 30%'), /invalid slot scrim "30%"/, 'a strength');
});

test('a blank line in a multi-line example text is a paragraph break', () => {
  const head = 'id: p\ncompositions: panel\n\nslot primary\n  label: Text\n  typography: headline\n  maxLength: 200\n\n';
  const p = parsePurposeFile(`${head}example\n  primary:\n    On the house\n\n    This Saturday a glass with every purchase.\n    Until six.\n\n\n    Come by.\n\nexample\n  primary: One line\n`, 'p.purpose');
  assertEq(p.examples[0].texts.primary, 'On the house\n\nThis Saturday a glass with every purchase.\nUntil six.\n\nCome by.', 'one empty line per break, none at the end');
  assertEq(p.examples[1].texts.primary, 'One line', 'the next example starts clean');
  const list = parsePurposeFile(`id: p\ncompositions: panel\n\nslot detail\n  label: List\n  typography: headline\n  maxLength: 200\n  type: list\n\nexample\n  detail:\n    One\n\n    Two\n`, 'p.purpose');
  assertEq(list.examples[0].texts.detail, 'One\nTwo', 'a list has no paragraphs');
});

test('framing: names a brand framing module', () => {
  const f = (line: string) => parsePurposeFile(`id: p\ncompositions: panel\n${line}\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n`, 'p.purpose').framing;
  assertEq(f('framing: close'), 'close', 'id');
  assertEq(f('framing:'), undefined, 'empty');
  assertEq(f(''), undefined, 'absent');
});

console.log('\nsample windows:');

test('goal: names an identity goal', () => {
  const g = (line: string) => parsePurposeFile(`id: p\ncompositions: panel\n${line}\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n`, 'p.purpose').goal;
  assertEq(g('goal: localhood'), 'localhood', 'goal');
  assertEq(g(''), undefined, 'absent');
});

test('words: and sentences: ranges on a slot', () => {
  const slot = (props: string) => parsePurposeFile(`id: p\ncompositions: panel\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 60\n${props}  samples: a\n`, 'p.purpose').slots[0];
  assertEq(slot('  words: 3..8\n').words, { min: 3, max: 8 }, 'words range');
  assertEq(slot('  sentences: 1\n').sentences, { min: 1, max: 1 }, 'single sentence');
  assertEq(slot('').words, undefined, 'absent');
  for (const bad of ['  words: 8..3\n', '  words: 0\n', '  sentences: one\n']) {
    let threw = false;
    try { slot(bad); } catch { threw = true; }
    assertEq(threw, true, `rejects ${bad.trim()}`);
  }
});

test('legacy @name marker sets sampleWindows and is stripped from the text', () => {
  const slot = (samples: string, type = '') => parsePurposeFile(`id: p\ncompositions: panel\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 80\n${type}${samples}`, 'p.purpose').slots[0];
  const inline = slot('  samples: Stollen ab Advent @christmas | Roggenlaib\n');
  assertEq(inline.samples, ['Stollen ab Advent', 'Roggenlaib'], 'inline samples');
  assertEq(inline.sampleWindows, ['christmas', undefined], 'inline windows');
  const multi = slot('  samples:\n    - Erdbeerkuchen  @strawberries\n      zweite Zeile\n    - Ganzjährig\n');
  assertEq(multi.samples, ['Erdbeerkuchen\nzweite Zeile', 'Ganzjährig'], 'multi samples');
  assertEq(multi.sampleWindows, ['strawberries', undefined], 'multi windows');
  assertEq(slot('  samples: a | b\n').sampleWindows, undefined, 'no markers');
  assertEq(slot('  samples: Mail an info@example.org\n').samples, ['Mail an info@example.org'], 'mid-word @ untouched');
});

test('legacy @name marker on a continuation line throws', () => {
  let threw = false;
  try {
    parsePurposeFile(`id: p\ncompositions: panel\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 80\n  samples:\n    - Erste Zeile\n      Stollen @christmas\n`, 'p.purpose');
  } catch (e) { threw = /first line/.test((e as Error).message); }
  assertEq(threw, true, 'throws');
});

console.log('\nexamples:');

const SLOTS = `slot label\n  label: Badge\n  typography: label\n  maxLength: 20\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n\nslot detail\n  label: Facts\n  typography: body\n  type: list\n    maxItems: 3\n    maxLength: 40\n\nslot cta\n  label: CTA\n  typography: label\n  maxLength: 20\n  value: Order now\n`;
const withExamples = (examples: string, slots = SLOTS) => parsePurposeFile(`id: p\ncompositions: panel\n\n${slots}\n${examples}`, 'p.purpose');

function assertThrows(fn: () => unknown, pattern: RegExp, label: string) {
  try { fn(); } catch (e) {
    if (pattern.test((e as Error).message)) return;
    throw new Error(`${label}: wrong error "${(e as Error).message}"`);
  }
  throw new Error(`${label}: did not throw`);
}

test('example blocks: topic, goal, when, single- and multi-line slot texts', () => {
  const p = withExamples(`example\n  topic: The Saturday rye loaf\n  goal: regulars\n  when: christmas\n  label: Heute frisch\n  primary: Roggenlaib\n  detail:\n    Roggen 1150\n    18 Stunden Teigführung\n\nexample\n  label: Neu\n  primary: Dinkelvollkorn\n  detail:\n    Emmer\n`);
  assertEq(p.examples, [
    { texts: { label: 'Heute frisch', primary: 'Roggenlaib', detail: 'Roggen 1150\n18 Stunden Teigführung' }, topic: 'The Saturday rye loaf', goal: 'regulars', when: 'christmas' },
    { texts: { label: 'Neu', primary: 'Dinkelvollkorn', detail: 'Emmer' } },
  ], 'examples');
  assertEq(p.warnings, [], 'no warnings');
  assertEq(p.slots.map(s => s.samples), [[], [], [], ['Order now']], 'slot samples empty, value kept');
});

test('a bare value: holds its fixed text on 4-space lines, one line each', () => {
  const p = withExamples(`example\n  label: A\n  primary: B\n  detail:\n    C\n`, `${SLOTS}\nslot credit\n  label: Credit\n  typography: caption\n  maxLength: 40\n  value:\n    North Street\n    Bakery\n`);
  assertEq(p.slots.find(s => s.id === 'credit')?.value, 'North Street\nBakery', 'value lines joined with a line break');
  assertEq(p.slots.find(s => s.id === 'credit')?.samples, ['North Street\nBakery'], 'value kept as the one sample');
  assertThrows(() => withExamples(`example\n  label: A\n  primary: B\n  detail:\n    C\n`, `${SLOTS}\nslot credit\n  label: Credit\n  typography: caption\n  maxLength: 40\n  value:\n`), /empty value/, 'bare value without lines');
});

test('a credit slot needs no example: the implementation fills it', () => {
  const p = withExamples(`example\n  label: A\n  primary: B\n  detail:\n    C\n`, `${SLOTS}\nslot credit\n  label: Credit\n  typography: caption\n  maxLength: 60\n`);
  assertEq(p.slots.map(s => s.id), ['label', 'primary', 'detail', 'cta', 'credit'], 'credit slot parsed');
  assertEq(p.examples[0].texts, { label: 'A', primary: 'B', detail: 'C' }, 'example without credit');
});

test('example may leave a slot out; a slot no example fills throws', () => {
  const p = withExamples(`example\n  label: A\n  primary: B\n  detail:\n    C\nexample\n  primary: D\n`);
  assertEq(p.examples[1].texts, { primary: 'D' }, 'partial example');
  assertThrows(() => withExamples(`example\n  label: A\n  primary: B\n`), /slot "detail" is filled by no example/, 'unfilled slot');
});

test('list grid: columns, labels above, labelSize, divider', () => {
  const facts = (props: string, item = 'Wind: 4 Bft') => withExamples(`example\n  primary: B\n  detail:\n    ${item}\n`,
    `slot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n\nslot detail\n  label: Facts\n  typography: body\n  type: list\n    maxItems: 6\n    maxLength: 40\n${props}`).slots[1];
  const s = facts('    columns: 2\n    labels: above\n    labelSize: 0.6\n    divider: hairline\n');
  assertEq([s.listColumns, s.listLabels, s.labelSize, s.listDivider], [2, 'above', 0.6, 'hairline'], 'parsed');
  assertEq(facts('').listColumns, undefined, 'absent');
  assertThrows(() => facts('    columns: 7\n'), /must be 1 to 6/, 'columns range');
  assertThrows(() => facts('    columns: 2\n    direction: horizontal\n'), /columns needs a vertical list/, 'horizontal');
  assertThrows(() => facts('    labelSize: 0.6\n'), /labelSize needs "labels: above" or "below"/, 'labelSize alone');
  assertThrows(() => facts('    divider: hairline\n'), /divider needs "columns:"/, 'divider without columns');
  assertThrows(() => facts('    labels: above\n', 'just a value'), /needs a label/, 'item without label');
  assertEq([facts('    labels: below\n    labelSize: 1\n', '12 June, Harbour: **Summer Fair**').listLabels], ['below'], 'below');
  assertThrows(() => facts('    labels: below\n', 'just a value'), /needs a label/, 'below needs a label');
  assertEq(facts('    labels: above\n', 'Sonne: 07:21').listLabels, 'above', 'time after the label');
  assertEq(facts('    labels: above\n', 'Hours: Mon–Fri 8–18\n    Sat 9–14').listLabels, 'above', 'a line without a label continues the item above');
  assertThrows(() => facts('    columns: 2\n    labels: above\n', 'Hours: Mon–Fri 8–18\n    Sat 9–14'), /needs a label/, 'not in a grid');
});

test('list labelStep: the step from the name to the label below it', () => {
  const facts = (props: string) => withExamples(`example\n  primary: B\n  detail:\n    12 June, Harbour: **Summer Fair**\n`,
    `slot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n\nslot detail\n  label: Events\n  typography: body\n  type: list\n    maxItems: 6\n    maxLength: 60\n${props}`).slots[1];
  assertEq(facts('    labels: below\n    labelStep: 1.3\n').labelStep, 1.3, 'parsed');
  assertEq(facts('    labels: below\n').labelStep, undefined, 'absent');
  assertThrows(() => facts('    labelStep: 1.3\n'), /labelStep needs "labels: below"/, 'labelStep alone');
  assertThrows(() => facts('    labels: above\n    labelStep: 1.3\n'), /labelStep needs "labels: below"/, 'above');
  assertThrows(() => facts('    labels: below\n    labelStep: 0\n'), /invalid labelStep/, 'zero');
  assertThrows(() => facts('    labels: below\n    labelStep: 5\n'), /invalid labelStep/, 'too large');
});

test('list icon size: iconSize in em, icon markers only', () => {
  const facts = (props: string) => withExamples(`example\n  primary: B\n  detail:\n    Wind: 4 Bft\n`,
    `slot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n\nslot detail\n  label: Facts\n  typography: body\n  type: list\n    maxItems: 6\n    maxLength: 40\n${props}`).slots[1];
  assertEq(facts('    marker: icon\n    defaultIcon: phosphor:info\n    iconSize: 2.4\n').iconSize, 2.4, 'parsed');
  assertEq(facts('    marker: icon\n    defaultIcon: phosphor:info\n').iconSize, undefined, 'absent');
  assertThrows(() => facts('    marker: icon\n    defaultIcon: phosphor:info\n    iconSize: 0\n'), /invalid iconSize/, 'zero');
  assertThrows(() => facts('    iconSize: 2\n'), /iconSize needs "marker: icon"/, 'without icons');
});

test('example validation errors', () => {
  const full = '  label: A\n  primary: B\n  detail:\n    C\n';
  assertThrows(() => withExamples(`example\n${full}  secondary: X\n`), /does not declare/, 'undeclared slot');
  assertThrows(() => withExamples(`example\n${full}  cta: Buy\n`), /fixed value/, 'value slot');
  assertThrows(() => withExamples(`example\n${full}  Colour: red\n`), /unknown example key "Colour"/, 'unknown key');
  assertThrows(() => withExamples(`example\n${full}  primary: again\n`), /duplicate "primary"/, 'duplicate key');
  assertThrows(() => withExamples(`example\n${full}  when: Christmas\n`), /invalid when/, 'when name');
  assertThrows(() => withExamples(`example\n  label: A @christmas\n  primary: B\n  detail:\n    C\n`), /use "when:"/, 'marker in text');
  assertThrows(() => withExamples(`example\n  label: A\n  primary: B\n  detail:\n    [pin] C\n`), /no "marker: icon"/, 'icon without marker');
  assertThrows(() => withExamples(`example\n  topic: nothing\n`), /without slot texts/, 'empty example');
});

test('person: required, and checkPurpose on example when:', () => {
  const p = parsePurposeFile(`id: p\ncompositions: panel\nperson: required\n\n${SLOTS}\nexample\n  when: advent\n  label: A\n  primary: B\n  detail:\n    C\n`, 'p.purpose');
  assertEq(p.person, 'required', 'required');
  assertEq('person' in withExamples('example\n  label: A\n  primary: B\n  detail:\n    C\n'), false, 'absent');
  assertThrows(() => parsePurposeFile(`id: p\ncompositions: panel\nperson: thomas\n\n${SLOTS}`, 'p.purpose'), /invalid person "thomas" \(expected required/, 'only required');
  assertEq(checkPurpose(p, { time: parseTimeFile('windows\n  advent: 11-27..12-24\n', 'p.time') }, 'p.purpose'), [], 'known');
  assertEq(checkPurpose(p, { time: parseTimeFile('', 'p.time') }, 'p.purpose'), ['p.purpose: example 1: when "advent" is not in the .time'], 'unknown');
  assertEq(checkPurpose(p, { time: null }, 'p.purpose'), ['p.purpose: example 1: when "advent" is not in the .time (the brand has no .time)'], 'no .time');
  const g = parsePurposeFile(`id: p\ncompositions: panel\ngroup: required\nwork: required\n\n${SLOTS}\nexample\n  work: rye-loaf\n  label: A\n  primary: B\n  detail:\n    C\n`, 'p.purpose');
  assertEq([g.group, g.work, g.examples[0].work], ['required', 'required', 'rye-loaf'], 'group and work required, example work');
  assertThrows(() => parsePurposeFile(`id: p\ncompositions: panel\nwork: rye-loaf\n\n${SLOTS}`, 'p.purpose'), /invalid work "rye-loaf" \(expected required/, 'only required');
  assertThrows(() => withExamples(`example\n  work: Rye Loaf\n  label: A\n  primary: B\n  detail:\n    C\n`), /invalid work/, 'example work id');
  assertEq(checkPurpose(g, { works: [] }, 'p.purpose'), ['p.purpose: example 1: work "rye-loaf" does not exist'], 'unknown work');
  assertEq(checkPurpose(g, { works: [{ id: 'rye-loaf' }] }, 'p.purpose'), [], 'known work');
  assertEq(checkPurpose(p, {}, 'p.purpose'), [], 'not checked');
});

test('slot samples next to example blocks throws', () => {
  const slots = SLOTS.replace('  maxLength: 20\n\nslot primary', '  maxLength: 20\n  samples: Neu\n\nslot primary');
  assertThrows(() => withExamples(`example\n  label: A\n  primary: B\n  detail:\n    C\n`, slots), /next to "example" blocks/, 'mixed');
});

test('legacy slot samples become examples paired by position, with a warning', () => {
  const p = parsePurposeFile(`id: p\ncompositions: panel\n\nslot label\n  label: Badge\n  typography: label\n  maxLength: 20\n  samples: Neu | Heute  @christmas\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: A | B | C\n\nslot cta\n  label: CTA\n  typography: label\n  maxLength: 20\n  value: Order now\n`, 'p.purpose');
  assertEq(p.examples, [
    { texts: { label: 'Neu', primary: 'A' }, legacy: true },
    { texts: { label: 'Heute', primary: 'B' }, when: 'christmas', legacy: true },
    { texts: { label: 'Neu', primary: 'C' }, legacy: true },
  ], 'paired');
  assertEq(p.warnings.length, 1, 'one warning');
  assertEq(/p\.purpose:8: deprecated slot "samples:"/.test(p.warnings[0]), true, 'warning names the line');
});

test('slot without examples, samples or value throws', () => {
  assertThrows(() => parsePurposeFile(`id: p\ncompositions: panel\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n`, 'p.purpose'), /has no text/, 'no text');
});

test('a write-in slot needs no example', () => {
  const p = parsePurposeFile(`id: p\ncompositions: panel\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n\nslot member\n  label: Member\n  typography: headline\n  maxLength: 40\n  write-in: true\n\nexample\n  primary: Welcome\n`, 'p.purpose');
  assertEq([p.slots[1].writeIn, p.examples[0].texts.member], [true, undefined], 'empty');
});

test('illustration takes one id or a list', () => {
  const i = (line: string) => parsePurposeFile(`id: p\ncompositions: panel\n${line}\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n`, 'p.purpose').illustrations;
  assertEq(i('illustration: one, two'), ['one', 'two'], 'list');
  assertEq(i('illustration: one'), ['one'], 'single');
  assertEq(i(''), undefined, 'none');
});

test('photo takes one id or a list', () => {
  const ph = (line: string) => parsePurposeFile(`id: p\ncompositions: panel\n${line}\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n  samples: a\n`, 'p.purpose').photos;
  assertEq(ph('photo: bar, glas'), ['bar', 'glas'], 'list');
  assertEq(ph('photo: bar'), ['bar'], 'single');
  assertEq(ph(''), undefined, 'none');
});

test('a purpose names its own slots', () => {
  const slots = `slot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n\nslot opening-hours\n  label: Hours\n  typography: body\n  maxLength: 40\n`;
  const p = withExamples(`example\n  primary: Open\n  opening-hours: Mon to Fri\n`, slots);
  assertEq(p.slots.map(s => s.id), ['primary', 'opening-hours'], 'slots');
  assertEq(p.examples[0].texts['opening-hours'], 'Mon to Fri', 'example text');
  assertThrows(() => withExamples(`example\n  primary: Open\n  closing-time: 6\n`, slots), /example fills slot "closing-time", which the purpose does not declare/, 'undeclared own key');
  assertThrows(() => withExamples(`example\n  primary: Open\n`, `slot Bad_Name\n  label: X\n  typography: body\n  maxLength: 5\n`), /invalid slot id "Bad_Name"/, 'bad shape');
});


// ── Items: slots that repeat together on one page ──
{
  const BOARD = `id: board
compositions: board
use: sign

item way: arrow destination time

slot here
  label: Here
  maxLength: 30
  typography: body

slot arrow
  label: Arrow
  maxLength: 2
  typography: body

slot destination
  label: Destination
  maxLength: 24
  typography: body

slot time
  label: Time
  maxLength: 12
  typography: body

example
  topic: Ways from the square
  here: Market square
  way
    arrow: ←
    destination: Harbour
    time: 3 min
  way
    arrow: →
    destination:
      Old
      Museum
    time: 5 min
`;
  const board = (edit: (t: string) => string = t => t) => parsePurposeFile(edit(BOARD), 'board.purpose');

  test('items: declared, and an example lists them in order', () => {
    const b = board();
    assertEq(b.items, [{ id: 'way', slots: ['arrow', 'destination', 'time'] }], 'items');
    assertEq(b.examples[0].texts, { here: 'Market square' }, 'page texts');
    assertEq(b.examples[0].items, [
      { item: 'way', texts: { arrow: '←', destination: 'Harbour', time: '3 min' } },
      { item: 'way', texts: { arrow: '→', destination: 'Old\nMuseum', time: '5 min' } },
    ], 'item texts, a multi-line one at 6 spaces');
  });

  test('items: what an item and its blocks may hold', () => {
    assertThrows(() => board(t => t.replace('item way: arrow destination time', 'item way: arrow ghost')), /item "way" names slot "ghost", which the purpose does not declare/, 'undeclared slot');
    assertThrows(() => board(t => t.replace('item way: arrow destination time', 'item way: arrow destination time\nitem side: arrow')), /slot "arrow" stands in more than one item/, 'a slot in two items');
    assertThrows(() => board(t => t.replace('item way: arrow destination time', 'item way:')), /names no slots/, 'no slots');
    assertThrows(() => board(t => t.replace('  here: Market square', '  here: Market square\n  arrow: ↑')), /slot "arrow" belongs to item "way": write it in a "way" block/, 'item slot outside its block');
    assertThrows(() => board(t => t.replace('    time: 3 min', '    time: 3 min\n    here: Pier')), /item "way" has no slot "here"/, 'page slot in an item');
    assertThrows(() => board(t => t.replace('  way\n    arrow: ←', '  path\n    arrow: ←')), /lists an item "path", which the purpose does not declare/, 'unknown item');
    assertThrows(() => board(t => t.replace('    time: 3 min', '    time: 3 min\n    time: 4 min')), /duplicate "time" in item "way"/, 'duplicate in an item');
  });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);

test('a slot says how it fits and where its lines break (fit:, breaks:)', () => {
  const text = (extra: string) => `id: p\ncompositions: panel\nuse: sign\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 40\n${extra}\nexample\n  primary: Welcome\n`;
  const p = parsePurposeFile(text('  fit: fine # down to the fine print\n  breaks: name\n'), 'p.purpose');
  assertEq(p.slots[0].fit, 'fine', 'fit');
  assertEq(p.slots[0].breaks, 'name', 'breaks');
  assertEq(parsePurposeFile(text('  breaks: text\n'), 'p.purpose').slots[0].breaks, 'text', 'text');
  assertEq(parsePurposeFile(text(''), 'p.purpose').slots[0].fit, undefined, 'none');
  assertThrows(() => parsePurposeFile(text('  breaks: words\n'), 'p.purpose'), /p\.purpose:\d+: invalid slot breaks "words" — expected name or text/, 'breaks');
  assertThrows(() => parsePurposeFile(text('  fit: Fine Print\n'), 'p.purpose'), /invalid slot fit "Fine Print"/, 'fit');
});
