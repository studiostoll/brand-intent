/**
 * Tests for .composition flow blocks: panel `inset` and the `| photo` flow item.
 *
 * Run: npm test
 */

import { elementEdges, elementLine, parseCompositionFile, placedElements } from '../parser/compositionParser';
import { formatEdges, parseFormatFile } from '../parser/formatParser';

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
function assertThrows(fn: () => unknown, matcher: RegExp, label: string) {
  try {
    fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!matcher.test(msg)) throw new Error(`${label}: expected error matching ${matcher}, got "${msg}"`);
    return;
  }
  throw new Error(`${label}: expected to throw, but did not`);
}

const comp = (body: string) => parseCompositionFile(`id: c\nmode: flow\nlogo: top left\n${body}`, 'c.composition');

// ── credit slot ──────────────────────────────────────────────────────────────

test('credit is a slot in a sticky bar and in the flow', () => {
  const c = comp(`image: full\n\nsticky: bottom s\n  | credit left bottom\n\nflow:\n  | primary left\n  | credit left\n`);
  assertEq(c.sticky[0].items.map(i => i.type === 'slot' ? i.id : i.type), ['credit'], 'sticky credit');
  assertEq(c.flow?.items.filter(i => i.type === 'slot').map(i => i.type === 'slot' && i.id), ['primary', 'credit'], 'flow credit');
});

// ── flow width ───────────────────────────────────────────────────────────────

test('flow width is a share of the flow width', () => {
  const c = comp(`image: full\n\nflow: width 3/4\n  | primary left\n`);
  assertEq(c.flow?.width, 3 / 4);
  assertEq(c.flow?.panel, undefined);
  assertEq(comp(`image: full\n\nflow:\n  | primary left\n`).flow?.width, undefined);
});

test('flow width needs a fraction above 0 and at most 1/1', () => {
  assertThrows(() => comp(`flow: width\n  | primary left\n`), /invalid flow width/, 'none');
  assertThrows(() => comp(`flow: width 5/4\n  | primary left\n`), /at most 1\/1/, 'too wide');
  assertThrows(() => comp(`flow: width 0/4\n  | primary left\n`), /above 0/, 'zero');
});

test('unknown flow type throws', () => {
  assertThrows(() => comp(`flow: narrow\n  | primary left\n`), /unknown flow type "narrow"/, 'type');
});

// ── panel inset ──────────────────────────────────────────────────────────────

test('panel without inset has no inset flag', () => {
  assertEq(comp(`image: full\n\nflow: panel bottom-left 3/5 1/3\n  | primary left\n`).flow?.panel,
    { position: 'bottom-left', widthFraction: 0.6, heightFraction: 1 / 3 });
});

test('panel inset after the fractions', () => {
  assertEq(comp(`image: full\n\nflow: panel bottom-left 3/5 1/3 inset\n  | primary left\n`).flow?.panel?.inset, true);
});

test('panel inset without fractions keeps the defaults', () => {
  const panel = comp(`image: full\n\nflow: panel top-right inset\n  | primary left\n`).flow?.panel;
  assertEq(panel?.position, 'top-right');
  assertEq(panel?.widthFraction, 2 / 3);
  assertEq(panel?.inset, true);
});

test('unknown word after the panel fractions throws', () => {
  assertThrows(() => comp(`image: full\n\nflow: panel bottom-left 3/5 1/3 inside\n  | primary left\n`), /unexpected "inside"/, 'panel');
});

// ── photo flow item ──────────────────────────────────────────────────────────

test('photo item with align and size', () => {
  const items = comp(`flow:\n  | spacer-auto\n  | photo center l\n  | primary left\n`).flow?.items;
  assertEq(items?.[1], { type: 'photo', align: 'center', size: 'l' });
});

test('photo item defaults to center m', () => {
  assertEq(comp(`flow:\n  | photo\n  | primary left\n`).flow?.items[0], { type: 'photo', align: 'center', size: 'm' });
});

test('photo item keeps the default image (the flow photo is the image)', () => {
  const c = comp(`flow:\n  | photo left s\n  | primary left\n`);
  assertEq(c.image, 'full');
  assertEq(c.imageExplicit, false);
});

test('photo item with explicit image: throws', () => {
  assertThrows(() => comp(`image: full\n\nflow:\n  | photo center\n`), /can't be combined/, 'image');
});

test('photo item in a panel throws', () => {
  assertThrows(() => comp(`flow: panel bottom-left\n  | photo center\n`), /only allowed in a plain/, 'panel');
});

test('two photo items throw', () => {
  assertThrows(() => comp(`flow:\n  | photo center\n  | photo center\n`), /one photo at most/, 'two');
});

test('bad photo align and size throw', () => {
  assertThrows(() => comp(`flow:\n  | photo middle\n`), /invalid photo align/, 'align');
  assertThrows(() => comp(`flow:\n  | photo center xl\n`), /invalid photo size/, 'size');
});

test('a composition places slots a purpose names itself', () => {
  const c = comp(`image: full\n\ngrid: 4\n\nopening-hours  row 2  cols 1--4  left\n\nsticky: bottom s\n  | opening-hours left\n\nflow:\n  | opening-hours left\n`);
  assertEq(c.slots.map(s => s.id), ['opening-hours'], 'grid slot');
  assertEq((c.flow?.items[0] as { id: string }).id, 'opening-hours', 'flow item');
});

test('a slot named like a keyword is an error', () => {
  assertThrows(() => comp(`sticky: bottom s\n  | spacer-wide left\n`), /"spacer-wide" can't name a slot/, 'sticky prefix');
  assertThrows(() => comp(`sticky: bottom s\n  | flow left\n`), /"flow" can't name a slot/, 'sticky');
  assertThrows(() => comp(`image: full\n\ngrid: 4\n\nlogo  row 2  cols 1--4  left\n`), /"logo" can't name a slot/, 'grid line');
});


const SIGN = `id: direction-sign
name: Direction sign
mode: regions
image: none

region head
  fields: 1-4
  logo: top left
  place: sender top 7-12
  group: kicker word
  stack: field 2
  fit: word

region foot
  fields: 5-6
  place: note top 1-5
  place: code bottom 1-5
  place: arrow bottom right 6-12
  group: note
  stack: neighbour 1.5x
  baseline: arrow
  size: code 4x
  size: arrow 19.6x
`;
const sign = (edit: (text: string) => string) => parseCompositionFile(edit(SIGN), 'sign.composition');

test('regions mode: gap: Nx is the distance between the slots of a group', () => {
  const c = sign(t => t.replace('stack: neighbour 1.5x', 'stack: neighbour 1.5x\n  gap: 1x'));
  assertEq(c.regions?.[1].groupGapX, 1, 'gap');
  assertThrows(() => sign(t => t.replace('  group: note\n  stack: neighbour 1.5x', '  gap: 1x')), /no "group:"/, 'no group');
  assertThrows(() => sign(t => t.replace('stack: neighbour 1.5x', 'stack: neighbour 1.5x\n  gap: 1x\n  gap: 1x')), /twice/, 'twice');
});

test('regions mode: the full example parses', () => {
  const c = parseCompositionFile(SIGN, 'sign.composition');
  assertEq(c.mode, 'regions', 'mode');
  assertEq(c.regions?.length, 2, 'regions');
  assertEq(c.regions?.[0], {
    id: 'head', fields: [1, 4],
    places: [{ slot: 'sender', edge: 'top', side: 'left', cols: [7, 12] }],
    logo: { v: 'top', h: 'left' },
    group: ['kicker', 'word'], stack: { field: 2 }, fit: ['word'],
  }, 'head');
  assertEq(c.regions?.[1], {
    id: 'foot', fields: [5, 6],
    places: [
      { slot: 'note', edge: 'top', side: 'left', cols: [1, 5] },
      { slot: 'code', edge: 'bottom', side: 'left', cols: [1, 5] },
      { slot: 'arrow', edge: 'bottom', side: 'right', cols: [6, 12] },
    ],
    group: ['note'], stack: { neighbour: true, gapX: 1.5 }, baseline: ['arrow'], sizes: { code: 4, arrow: 19.6 },
  }, 'foot');
  assertEq(c.image, 'none', 'image');
});

test('regions mode: mode is inferred from region blocks', () => {
  assertEq(sign(t => t.replace('mode: regions\n', '')).mode, 'regions');
});

test('regions mode: stack neighbour without a distance, fields as one number', () => {
  const c = sign(t => t.replace('stack: neighbour 1.5x', 'stack: neighbour').replace('fields: 5-6', 'fields: 5-6').replace('fields: 1-4', 'fields: 1-4'));
  assertEq(c.regions?.[1].stack, { neighbour: true });
  const one = parseCompositionFile('id: s\nregion a\n  fields: 1\n  place: x top 1-2\n', 's.composition');
  assertEq(one.regions?.[0].fields, [1, 1]);
});

test('regions mode: errors', () => {
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'fields: 6-7')), /sign\.composition:\d+: region "foot" starts at field 6, expected 5/, 'gap');
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'fields: 4-6')), /starts at field 4, expected 5/, 'overlap');
  assertThrows(() => sign(t => t.replace('fields: 1-4', 'fields: 2-4')), /region "head" starts at field 2, expected 1/, 'not from 1');
  assertThrows(() => sign(t => t.replace('fields: 1-4', 'fields: 4-1')), /invalid fields "4-1"/, 'descending');
  assertThrows(() => sign(t => t.replace('  fields: 1-4\n', '')), /region "head" needs "fields:"/, 'no fields');
  assertThrows(() => sign(t => t.replace('region foot', 'region foot\n  logo: bottom right')), /only one region may have a logo/, 'two logos');
  assertThrows(() => sign(t => t.replace('logo: top left', 'logo: middle left')), /invalid region logo/, 'logo shape');
  assertThrows(() => sign(t => t.replace('place: note top 1-5', 'place: sender top 1-5')), /sign\.composition:\d+: slot "sender" is placed twice/, 'placed twice');
  assertThrows(() => sign(t => t.replace('place: note top 1-5', 'place: note top 5-1')), /invalid columns "5-1"/, 'cols order');
  assertThrows(() => sign(t => t.replace('place: note top 1-5', 'place: note middle 1-5')), /invalid place/, 'edge');
  assertThrows(() => sign(t => t.replace('place: note top 1-5', 'place: logo top 1-5')), /"logo" can't name a slot/, 'reserved slot');
  assertThrows(() => sign(t => t.replace('  group: note\n', '')), /"stack:" needs "group:"/, 'stack without group');
  assertThrows(() => sign(t => t.replace('  stack: field 2\n', '')), /"group:" needs "stack:"/, 'group without stack');
  assertThrows(() => sign(t => t.replace('stack: field 2', 'stack: field 5')), /stack field 5, the region has 4 fields/, 'stack field range');
  assertThrows(() => sign(t => t.replace('stack: field 2', 'stack: below')), /invalid stack/, 'stack shape');
  assertThrows(() => sign(t => t.replace('1.5x', '1.5')), /invalid stack distance/, 'stack distance');
  assertThrows(() => sign(t => t.replace('size: code 4x', 'size: code 4')), /invalid size|invalid size/, 'size shape');
  assertThrows(() => sign(t => t.replace('fit: word', 'fit:')), /fit: needs at least one slot/, 'empty fit');
  assertThrows(() => sign(t => t.replace('fit: word', 'colour: word')), /unknown region key "colour"/, 'unknown key');
  assertThrows(() => sign(t => t.replace('region foot', 'region head')), /more than one region "head"/, 'duplicate id');
  assertThrows(() => sign(t => t.replace('region foot', 'region Foot')), /invalid region id "Foot"/, 'id shape');
});

test('regions mode: fields by content and the rest', () => {
  const c = sign(t => t.replace('fields: 1-4', 'fields: rest').replace('fields: 5-6', 'fields: content'));
  assertEq(c.regions?.map(r => r.fields), ['rest', 'content']);
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'fields: content')), /fields by number and "content"\/"rest" don't mix/, 'mixed');
  assertThrows(() => sign(t => t.replace('fields: 1-4', 'fields: content').replace('fields: 5-6', 'fields: content')), /one "rest" region, none here/, 'no rest');
  assertThrows(() => sign(t => t.replace('fields: 1-4', 'fields: rest').replace('fields: 5-6', 'fields: rest')), /one "rest" region, not two/, 'two rests');
  assertThrows(() => sign(t => t.replace('fields: 1-4', 'fields: content').replace('fields: 5-6', 'fields: rest')), /a "content" region is as tall as what it holds/, 'content with a stack field');
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'fields: some')), /invalid fields "some"/, 'shape');
});

test('regions mode: a line without fields, a box', () => {
  const c = sign(t => t.replace('fields: 1-4', 'fields: rest').replace('fields: 5-6', 'line: 2x\n  box: 7-12 0.5mm 0.75x'));
  assertEq(c.regions?.[1].fields, 'line', 'line');
  assertEq(c.regions?.[1].lineX, 2, 'line height');
  assertEq(c.regions?.[1].box, { cols: [7, 12], lineMm: 0.5, padX: 0.75 }, 'box');
  assertEq(sign(t => t.replace('fields: 5-6', 'line: 2x')).regions?.map(r => r.fields), [[1, 4], 'line'], 'a line beside fields by number');
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'fields: 5-6\n  line: 2x')), /has its fields, a line has none/, 'fields and line');
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'line: 2x\n  fields: 5-6')), /is a line, it has no fields/, 'line and fields');
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'line: 2')), /invalid line "2"/, 'line shape');
  assertThrows(() => sign(t => t.replace('fields: 1-4', 'line: 2x').replace('fields: 5-6', 'line: 2x')), /at least one region needs "fields:"/, 'only lines');
  assertThrows(() => sign(t => t.replace('fields: 1-4', 'line: 2x').replace('fields: 5-6', 'fields: rest')), /is a line, its stack has no field/, 'line with a stack field');
  assertThrows(() => sign(t => t.replace('fields: 5-6', 'fields: 5-6\n  box: 7-12 0.5 0.75x')), /invalid box/, 'box shape');
  assertEq(sign(t => t.replace('fit: word', 'fit: word\n  photo: 9-12')).regions?.[0].photo, [9, 12], 'photo');
  assertThrows(() => sign(t => t.replace('fit: word', 'fit: word\n  photo: right')), /invalid photo columns/, 'photo shape');
});

test('regions mode: mode conflicts', () => {
  assertThrows(() => sign(t => t.replace('mode: regions', 'mode: grid')), /"region" needs "mode: regions"/, 'grid');
  assertThrows(() => sign(t => t.replace('mode: regions', 'mode: flow')), /"region" needs "mode: regions"/, 'flow');
  assertThrows(() => parseCompositionFile('id: s\nmode: regions\nimage: none\n', 's.composition'), /needs a "region" block or an element/, 'no regions');
  assertThrows(() => sign(t => t.replace('image: none', 'image: none\nlogo: top left')), /logo: is not allowed in regions mode/, 'top-level logo');
  assertThrows(() => sign(t => t.replace('image: none', 'image: none\nflow:\n  | note left')), /flow: is not allowed in regions mode/, 'flow');
  assertThrows(() => sign(t => t.replace('image: none', 'image: none\nsticky: top\n  | logo left')), /sticky: is not allowed in regions mode/, 'sticky');
  assertThrows(() => sign(t => t.replace('image: none', 'image: none\nnote  row 2  cols 1--4  left')), /slot line "note" is not allowed in regions mode/, 'grid slot');
});


test('regions mode: a region repeated per item, a size like another slot\'s', () => {
  const c = parseCompositionFile(`id: board\nimage: none\n\nregion head\n  fields: rest\n  logo: top left\n  place: here top 7-12\n\nregion way\n  repeat: way\n  fields: content\n  place: arrow bottom 1\n  place: destination bottom 2-8\n  place: time bottom 10-12\n  baseline: arrow destination time\n  fit: destination\n  size: arrow like destination\n`, 'board.composition');
  assertEq(c.regions?.[1].repeat, ['way'], 'repeat');
  assertEq(c.regions?.[1].sizesLike, { arrow: 'destination' }, 'size like');
  assertEq(c.regions?.[1].sizes, undefined, 'no size in x');
  const two = (region: string) => parseCompositionFile(`id: b\nimage: none\n\nregion head\n  fields: rest\n  place: here top 1-4\n\nregion way\n${region}`, 'b.composition');
  assertThrows(() => two('  repeat: way\n  line: 2x\n'), /each of its items takes the fields it needs/, 'repeat needs content');
  assertThrows(() => two('  repeat: way lane\n  fields: content\n'), /several kinds of item, they flow down its "columns:"/, 'several kinds need columns');
  assertThrows(() => two('  repeat: way way\n  fields: content\n'), /repeat names "way" twice/, 'a kind once');
  assertThrows(() => two('  repeat: way\n  fields: content\n  logo: top left\n'), /the logo stands once/, 'no logo in a repeat');
  assertThrows(() => two('  fields: content\n  size: arrow like arrow\n'), /can't take its own size/, 'own size');
  assertThrows(() => two('  fields: content\n  size: arrow like time\n  size: time like place\n'), /which takes another's itself/, 'chain');
  assertThrows(() => two('  fields: content\n  size: arrow 2x\n  size: arrow like time\n'), /size of "arrow" twice/, 'twice');
});

test('regions mode: items flowing down a region\'s columns, a rule above each', () => {
  const c = parseCompositionFile(`id: cal\nimage: none\n\nregion head\n  fields: 1\n  place: title top 1-12\n\nregion months\n  fields: 2-6\n  repeat: month\n  columns: 1-4 5-8 9-12\n  rule: 0.8mm 0.5x\n`, 'cal.composition');
  assertEq(c.regions?.[1].columns, [[1, 4], [5, 8], [9, 12]], 'columns');
  assertEq(c.regions?.[1].rule, { mm: 0.8, spaceX: 0.5 }, 'rule');
  const two = (region: string) => parseCompositionFile(`id: b\nimage: none\n\nregion head\n  fields: content\n  place: title top 1-4\n\nregion months\n${region}`, 'b.composition');
  assertThrows(() => two('  fields: rest\n  columns: 1-6 7-12\n'), /what flows down them are the items/, 'columns need a repeat');
  assertThrows(() => parseCompositionFile(`id: b\nimage: none\n\nregion head\n  fields: rest\n  place: title top 1-4\n\nregion months\n  fields: content\n  repeat: month\n  columns: 1-6 7-12\n`, 'b.composition'), /fill its fields/, 'columns fill their fields');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6\n'), /two or more/, 'one column');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 5-12\n'), /overlap/, 'overlap');
  assertEq(two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  place: qr bottom right 11-12\n').regions?.[1].places[0]?.cols, [11, 12], 'a slot at a column\'s foot');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  place: qr top 11-12\n'), /stands at their foot/, 'not on top');
  assertEq(two('  fields: rest\n  repeat: month\n  columns: 1-4 5-8 9-12\n  place: note bottom 1-8\n').regions?.[1].places[0]?.cols, [1, 8], 'across whole columns');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  place: qr bottom 5-8\n'), /inside one of its columns or covers whole ones/, 'not half a column');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  group: qr\n  stack: neighbour\n'), /groups nothing/, 'no group');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  rule: 0.8mm\n'), /invalid rule/, 'rule needs its space');
  assertEq(two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  break: entries\n').regions?.[1].breakEntries, true, 'break between entries');
  const lines = two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  break: lines\n').regions?.[1];
  assertEq([lines?.breakLines, lines?.breakEntries], [true, undefined], 'break between lines');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  break: words\n'), /invalid break/, 'entries or lines');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  break: entries\n  break: lines\n'), /twice/, 'one break');
  assertThrows(() => two('  fields: rest\n  break: lines\n'), /it has none/, 'lines need columns');
  assertThrows(() => two('  fields: rest\n  break: entries\n'), /it has none/, 'break needs columns');
  assertEq(two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  balance: columns\n').regions?.[1].balanceColumns, true, 'balanced columns');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  balance: pages\n'), /invalid balance/, 'balance: columns or rows');
  assertThrows(() => two('  fields: rest\n  balance: columns\n'), /it has none/, 'balance needs columns');
  assertThrows(() => two('  fields: rest\n  repeat: month\n'), /or they flow down its "columns:"/, 'repeat without columns needs content');
  const photos = two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  photo: item\n').regions?.[1];
  assertEq([photos?.photoItem, photos?.photo], [true, undefined], 'a photo per item');
  assertThrows(() => parseCompositionFile(`id: b\nimage: none\n\nregion head\n  fields: rest\n  place: title top 1-4\n\nregion months\n  fields: content\n  repeat: month\n  photo: item\n`, 'b.composition'), /needs "repeat:" and "columns:"/, 'an item photo stands in a column');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  photo: 9-12\n'), /groups nothing/, 'no region photo beside columns');
  assertThrows(() => two('  fields: rest\n  repeat: month\n  columns: 1-6 7-12\n  photo: item\n  photo: item\n'), /twice/, 'once');
});

// ── anchored flows ───────────────────────────────────────────────────────────

test('anchored flows: top with a distance, bottom, centre', () => {
  const c = comp(`flow: top xl\n  | label right\nflow: center\n  | primary center\n  | spacer-m\n  | secondary center\nflow: bottom\n  | meta left\n`);
  assertEq(c.flow, null, 'no plain flow');
  assertEq(c.anchoredFlows.map(f => f.anchor), [{ edge: 'top', distance: 'xl' }, { edge: 'center' }, { edge: 'bottom' }], 'anchors');
  assertEq(c.anchoredFlows[1].items.length, 3, 'centre items');
});

test('a plain flow stays as it was', () => {
  const c = comp(`flow:\n  | primary left\n`);
  assertEq(c.anchoredFlows, [], 'no anchored flows');
  assertEq(c.flow?.anchor, undefined, 'no anchor');
});

test('2xl and 3xl are distances', () => {
  assertEq(comp(`flow: bottom 3xl\n  | primary left\n`).anchoredFlows[0].anchor, { edge: 'bottom', distance: '3xl' }, '3xl');
});

test('anchored flow errors', () => {
  assertThrows(() => comp(`flow: center m\n  | primary center\n`), /a centre offset needs a sign: \+m moves it down, -m up/, 'centre offset without sign');
  assertThrows(() => comp(`flow: top 4xl\n  | primary left\n`), /invalid flow distance/, 'unknown token');
  assertThrows(() => comp(`flow: top -20\n  | primary left\n`), /invalid flow distance "-20"/, 'negative distance');
  assertThrows(() => comp(`flow: top 20px\n  | primary left\n`), /invalid flow distance "20px"/, 'unit');
  assertThrows(() => comp(`flow: center +4xl\n  | primary left\n`), /invalid centre offset "\+4xl"/, 'unknown token offset');
  assertThrows(() => comp(`flow: top m l\n  | primary left\n`), /unexpected "l"/, 'extra word');
  assertThrows(() => comp(`flow: bottom\n  | primary left\n  | spacer-auto\n`), /spacer-auto/, 'spacer-auto');
  assertThrows(() => comp(`flow: bottom\n  | photo center\n`), /only allowed in a plain/, 'photo');
});

test('numbers are cqmin with decimals, a centre offset carries its sign', () => {
  const c = comp(`flow: top 6.85\n  | label right\nflow: center -4.44\n  | primary center\nflow: bottom 10\n  | meta left\n`);
  assertEq(c.anchoredFlows.map(f => f.anchor), [{ edge: 'top', distance: 6.85 }, { edge: 'center', distance: -4.44 }, { edge: 'bottom', distance: 10 }], 'anchors');
  assertEq(comp(`flow: center -m\n  | primary center\n`).anchoredFlows[0].anchor, { edge: 'center', distance: '-m' }, 'token up');
  assertEq(comp(`flow: center +m\n  | primary center\n`).anchoredFlows[0].anchor, { edge: 'center', distance: 'm' }, 'token down');
});

test('on FORMAT: gives one format its own distance', () => {
  const c = comp(`flow: top 6.85\n  on 4:5: 12.04\n  on 1:1: xl\n  | label right\nflow: center\n  on 4:5: +4.44\n  | primary center\n`);
  assertEq(c.anchoredFlows[0].anchor, { edge: 'top', distance: 6.85, formats: { '4:5': 12.04, '1:1': 'xl' } }, 'top');
  assertEq(c.anchoredFlows[1].anchor, { edge: 'center', formats: { '4:5': 4.44 } }, 'centre without a default');
  assertEq(c.anchoredFlows[0].items.length, 1, 'on lines are not items');
});

test('on FORMAT: errors', () => {
  assertThrows(() => comp(`flow: top\n  on 4:5: +12\n  | primary left\n`), /invalid flow distance "\+12"/, 'sign on top');
  assertThrows(() => comp(`flow: center\n  on 4:5: 12\n  | primary center\n`), /needs a sign/, 'no sign on centre');
  assertThrows(() => comp(`flow: top\n  on 4:5: 12\n  on 4:5: 13\n  | primary left\n`), /twice/, 'twice');
  assertThrows(() => comp(`flow:\n  on 4:5: 12\n  | primary left\n`), /only allowed in an anchored flow/, 'plain flow');
  assertThrows(() => comp(`flow: top\n  on 4:5 12\n  | primary left\n`), /expected: on FORMAT: DISTANCE/, 'no colon');
});

test('a flow width takes the side of its column', () => {
  const c = comp(`flow: width 7/8 center\n  | primary left\n`);
  assertEq([c.flow?.width, c.flow?.widthSide], [7 / 8, 'center']);
  assertEq(comp(`flow: width 3/4\n  | primary left\n`).flow?.widthSide, undefined, 'no side');
  assertThrows(() => comp(`flow: width 3/4 middle\n  | primary left\n`), /invalid flow width side "middle"/, 'unknown side');
  assertThrows(() => comp(`flow: width 3/4 center top\n  | primary left\n`), /invalid flow width/, 'extra word');
});

test('an anchored flow takes a width for all formats and per format', () => {
  const c = comp(`flow: center\n  width: 3/4 right\n  on 4:5: width 7/8 center\n  on 4:5: +4.44\n  on 1:1: width 1/1\n  | primary left\n`);
  const f = c.anchoredFlows[0];
  assertEq([f.width, f.widthSide], [3 / 4, 'right'], 'default');
  assertEq(f.formatWidths, { '4:5': { width: 7 / 8, side: 'center' }, '1:1': { width: 1 } }, 'per format');
  assertEq(f.anchor, { edge: 'center', formats: { '4:5': 4.44 } }, 'distance beside the width');
  const only = comp(`flow: bottom\n  on 4:5: width 7/8\n  | primary left\n`).anchoredFlows[0];
  assertEq([only.width, only.formatWidths], [undefined, { '4:5': { width: 7 / 8 } }], 'one format only');
  assertEq(comp(`flow: top\n  | primary left\n`).anchoredFlows[0].formatWidths, undefined, 'none');
});

test('flow width errors in an anchored flow', () => {
  assertThrows(() => comp(`flow: top\n  on 4:5: width\n  | primary left\n`), /invalid flow width/, 'no fraction');
  assertThrows(() => comp(`flow: top\n  on 4:5: width 5/4\n  | primary left\n`), /at most 1\/1/, 'too wide');
  assertThrows(() => comp(`flow: top\n  on 4:5: width 3/4\n  on 4:5: width 7/8\n  | primary left\n`), /width twice/, 'twice per format');
  assertThrows(() => comp(`flow: top\n  width: 3/4\n  width: 7/8\n  | primary left\n`), /width twice/, 'twice');
  assertThrows(() => comp(`flow:\n  on 4:5: width 3/4\n  | primary left\n`), /only allowed in an anchored flow/, 'plain flow, per format');
  assertThrows(() => comp(`flow:\n  width: 3/4\n  | primary left\n`), /only allowed in an anchored flow/, 'plain flow, property');
});

test('a plain flow and an anchored flow can\'t be combined', () => {
  assertThrows(() => comp(`flow:\n  | primary left\nflow: top\n  | label left\n`), /can't be combined/, 'mixed');
});

test('a second plain flow throws', () => {
  assertThrows(() => comp(`flow:\n  | primary left\nflow:\n  | secondary left\n`), /second plain/, 'two plain');
});

const ruled = (body: string) => parseCompositionFile(`id: c\nmode: regions\n\n${body}`, 'c.composition');

test('regions in lines: group distances, stack, rule, line, logo height', () => {
  const [head, foot] = ruled('region head\n  fields: 1-6\n  logo: top left 5l\n  group: kicker 2l title lead 0l note\n  stack: neighbour 4l\n\nregion foot\n  line: 1l\n  place: code top 1-6\n').regions!;
  assertEq(head.group, ['kicker', 'title', 'lead', 'note'], 'group');
  assertEq(head.groupGaps, [2, null, 0], 'gaps');
  assertEq(head.stack, { neighbour: true, gapL: 4 }, 'stack');
  assertEq([head.logoLines, foot.lineL, foot.fields], [5, 1, 'line'], 'logo and line');
  assertEq(ruled('region a\n  fields: 1\n  group: title lead\n  stack: field 1\n').regions![0].groupGaps, undefined, 'no gaps named');
});

test('regions in lines: items in rows, their gaps and rules', () => {
  const [r] = ruled('region list\n  fields: 1-6\n  repeat: way\n  columns: 1-3 4-6\n  balance: rows\n  gap: 1l 4l\n  rule: 0.5mm 0l\n').regions!;
  assertEq([r.balanceRows, r.balanceColumns ?? null, r.gap, r.rule], [true, null, { within: 1, between: 4 }, { mm: 0.5, spaceX: 0, spaceL: 0 }], 'region');
});

test('regions in lines: errors', () => {
  assertThrows(() => ruled('region a\n  fields: 1\n  group: 2l title lead\n  stack: field 1\n'), /between two slots/, 'leading gap');
  assertThrows(() => ruled('region a\n  fields: 1\n  group: title lead 2l\n  stack: field 1\n'), /between two slots/, 'trailing gap');
  assertThrows(() => ruled('region a\n  fields: 1\n  gap: 1l 2l\n'), /it has none/, 'gap without columns');
  assertThrows(() => ruled('region a\n  fields: 1\n  repeat: way\n  columns: 1-3 4-6\n  balance: rows\n  break: lines\n'), /breaks none/, 'rows and break');
  assertThrows(() => ruled('region a\n  fields: 1\n  logo: top left 2x\n'), /invalid region logo/, 'logo in x');
});

// ── Elements on cells ───────────────────────────────────────────────────────

test('on: elements on cells, each kind, named and in the order written; no region needed', () => {
  const c = parseCompositionFile('id: c\n\non 1-8 / 1-4: photo large\non 9-12 / 3-4: photo small as aside\non 5-12 / 5-8: color sand\non 6-11 / 5-8: text title 2l lead bottom inset 1l\non 3-6 / 5-9: cutout jar center\non 1-4 / 12: logo bottom right\n', 'c.composition');
  assertEq([c.mode, c.regions], ['regions', []]);
  assertEq(c.elements!.map(e => e.name), ['large', 'aside', 'sand', 'title', 'jar', 'logo']);
  assertEq(c.elements![3], { name: 'title', cols: [6, 11], fields: [5, 8], kind: 'text', slots: ['title', 'lead'], gaps: [2], v: 'bottom', h: 'left', inset: 1 });
  assertEq(c.elements![4], { name: 'jar', cols: [3, 6], fields: [5, 9], kind: 'cutout', photo: 'jar', h: 'center' });
  assertEq(c.elements![5], { name: 'logo', cols: [1, 4], fields: [12, 12], kind: 'logo', v: 'bottom', h: 'right' });
});

test('on: beside regions it ends the region above it', () => {
  const c = ruled('region a\n  fields: 1-4\non 1-4 / 2: color sand\n\nregion b\n  fields: 5\n');
  assertEq([c.regions!.length, c.elements!.length], [2, 1]);
});

test('on: its errors', () => {
  assertThrows(() => ruled('on 1-4: color sand\n'), /invalid element/, 'no fields');
  assertThrows(() => ruled('on 4-1 / 1: color sand\n'), /invalid columns/, 'descending');
  assertThrows(() => ruled('on 1 / 1: shape sand\n'), /unknown element "shape"/, 'kind');
  assertThrows(() => ruled('on 1 / 1: color sand\non 2 / 2: color sand\n'), /more than one element "sand"/, 'name');
  assertThrows(() => ruled('region a\n  fields: 1\n  logo: top left\non 1 / 1: logo\n'), /logo stands once/, 'logo twice');
  assertThrows(() => ruled('region a\n  fields: 1\n  place: title top 1\non 1 / 1: text title\n'), /placed twice/, 'slot twice');
  assertThrows(() => ruled('on 1 / 1: text title 2l\n'), /a distance only between two/, 'trailing gap');
  assertThrows(() => ruled('on 1 / 1: photo a left\n'), /unexpected "left"/, 'photo takes no side');
  assertThrows(() => parseCompositionFile('id: c\nmode: grid\nlogo: none\non 1 / 1: color sand\n', 'c.composition'), /needs "mode: regions"/, 'grid mode');
});

test('on: each element\'s edges in mm, a text\'s inset lines in from its cells', () => {
  const edges = formatEdges(parseFormatFile('id: s\nlabel: S\nsublabel: S\ncategory: print\nsize: 289mm 380mm\ngrid: 12 12\nbaseline: 12pt\nfields: 6l 1l\nedges: cap 2.346mm\n', 's.format'));
  const c = ruled('on 2-3 / 1-2: color sand\non 1 / 2: text title inset 1l\n');
  const at = elementEdges(c, edges), line = edges.lines[1] - edges.lines[0];
  assertEq(at.sand, { left: edges.columns[1].left, right: edges.columns[2].right, top: edges.fields[0].top, foot: edges.fields[1].foot });
  assertEq([at.title.top, at.title.foot], [edges.fields[1].top + line, edges.fields[1].foot - line]);
  assertThrows(() => elementEdges(ruled('on 13 / 1: color sand\n'), edges), /outside the sheet/, 'past the columns');
});

test('on: borderless runs a photo or color from the sheet\'s edge to the trim', () => {
  const edges = formatEdges(parseFormatFile('id: s\nlabel: S\nsublabel: S\ncategory: print\nsize: 170mm 250mm\ngrid: 12 12\nbaseline: 11pt\nfields: 4l 1l\nedges: cap 2.415mm\nbleed: 5\n', 's.format'));
  const at = elementEdges(ruled('on 1-5 / 1-12: photo scene borderless\non 6-12 / 1-5: color sand borderless\non 6-8 / 7-8: photo small\n'), edges);
  assertEq(at.scene, { left: 0, right: edges.columns[4].right, top: 0, foot: 250 });
  assertEq(at.sand, { left: edges.columns[5].left, right: 170, top: 0, foot: edges.fields[4].foot });
  assertEq(at.small.left, edges.columns[5].left);
  assertEq((placedElements(ruled('on 1 / 1: photo a borderless\n'), 12)[0] as { borderless?: true }).borderless, true);
  assertThrows(() => elementEdges(ruled('on 2-5 / 2-5: photo a borderless\n'), edges), /none of its cells lies on the sheet's edge/, 'inside');
  assertThrows(() => ruled('on 1 / 1: text title borderless\n'), /"borderless" runs a photo, a color or a mark/, 'text');
  assertThrows(() => ruled('on 1 / 1: color sand\non 1 / 1: photo a center-x sand left borderless\n'), /move it off them/, 'centred');
  const tabloid = formatEdges(parseFormatFile('id: t\nlabel: T\nsublabel: T\ncategory: print\nsize: 289mm 380mm\ngrid: 12 12\nbaseline: 12pt\nfields: 6l 1l\nedges: cap 2.346mm\nprint-area: 15mm\n', 't.format'));
  assertThrows(() => elementEdges(ruled('on 1-5 / 1-12: photo scene borderless\n'), tabloid), /has a print area/, 'print area');
});

test('on: turn takes the cells half round, sides and ends flipped', () => {
  const c = ruled('on 2-4 / 1-3: text title\non turn title: text lead\non 1 / 1: logo top left\n');
  const placed = placedElements(c, 12, { fields: 12 });
  assertEq([placed[1].cols, placed[1].fields], [[9, 11], [10, 12]]);
  assertEq([(placed[1] as { h: string }).h, (placed[1] as { v: string }).v], ['right', 'bottom']);
  assertEq((placed[1] as { v: string }).v, 'bottom');
  const mark = placedElements(ruled('on 1 / 1: logo top left\n'), 12)[0];
  const turned = placedElements(ruled('on turn facing logo: logo\n'), 12, { fields: 12, facing: [mark] })[0] as { h: string; v: string };
  assertEq([turned.h, turned.v], ['right', 'bottom']);
});

test('on: a logo may name its colour', () => {
  const logo = placedElements(ruled('on 1-4 / 12: logo bottom left color sand\n'), 12)[0] as { color?: string; v: string; h: string };
  assertEq([logo.color, logo.v, logo.h], ['sand', 'bottom', 'left']);
  assertEq((placedElements(ruled('on 1-4 / 12: logo bottom left\n'), 12)[0] as { color?: string }).color, undefined);
  assertThrows(() => ruled('on 1-4 / 12: logo color\n'), /brand colour/, 'no name');
});

test('a mark on cells, and centred text and logo', () => {
  const [frame, seal, title, logo] = placedElements(ruled('on 1-12 / 1-12: mark frame borderless\non 1-4 / 9-12: mark seal bottom left color sand\non 1-12 / 3: text title center\non 1-12 / 1: logo top center\n'), 12) as unknown as Record<string, unknown>[];
  assertEq([frame.kind, frame.mark, frame.h, frame.v, frame.borderless], ['mark', 'frame', 'center', undefined, true], 'frame');
  assertEq([seal.name, seal.h, seal.v, seal.color], ['seal', 'left', 'bottom', 'sand'], 'seal');
  assertEq([title.h, logo.h], ['center', 'center'], 'centred');
});

test('write-in fields: the cells as one, or inside a sentence', () => {
  const [name, line, number] = ruled('on 1-12 / 3: text member center field color sand radius 1mm\non 1-12 / 5: text joined center field date 40mm 8mm color sand\non 1-3 / 9: text number field\n').elements! as unknown as Record<string, unknown>[];
  assertEq([name.slots, name.field, name.h], [['member'], { color: 'sand', radiusMm: 1 }, 'center'], 'block');
  assertEq([line.slots, line.inline, line.field], [['joined'], [{ slot: 'date', widthMm: 40, heightMm: 8, color: 'sand' }], undefined], 'inline');
  assertEq(number.field, {}, 'without a colour');
  assertEq((ruled('on 1-3 / 9: text number field ink night\n').elements![0] as unknown as Record<string, unknown>).field, { ink: 'night' }, 'ink');
  assertThrows(() => ruled('on 1-12 / 3: text member detail field\n'), /field of one slot/, 'two slots');
  assertThrows(() => ruled('on 1-12 / 3: text joined field date 40mm\n'), /width and height/, 'no height');
  assertThrows(() => ruled('on 1-12 / 3: text joined field date 40mm 8mm\non 1-12 / 5: text date\n'), /placed twice/, 'placed twice');
});

test('facing: cells, sides and ends from the page before; baseline and rows name its elements', () => {
  const before = placedElements(ruled('on 1-12 / 1-7: photo view\non 1-4 / 12: text mark bottom\n'), 12);
  const c = ruled('on turn facing view: photo view\non turn facing mark: text mark\non mirror facing mark: text running right\non 1-6 / 6: text title baseline facing mark\non 1-12 / 8-12: items way across columns 1-6 7-12 rows facing list\n');
  assertEq(c.elements![0], { name: 'view', cols: [0, 0], fields: [0, 0], turn: 'view', facing: true, kind: 'photo', photo: 'view' });
  assertEq([c.elements![3].baseline, c.elements![3].baselineFacing, c.elements![4].rows], ['mark', true, 'list']);
  const placed = placedElements(c, 12, { fields: 12, facing: before });
  assertEq([placed[0].cols, placed[0].fields], [[1, 12], [6, 12]]);
  assertEq([placed[1].cols, placed[1].fields, (placed[1] as { h: string }).h, (placed[1] as { v: string }).v], [[9, 12], [1, 1], 'right', 'top']);
  assertEq([placed[2].fields, (placed[2] as { h: string }).h, (placed[2] as { v: string }).v], [[12, 12], 'right', 'bottom']);
  assertThrows(() => placedElements(c, 12, { fields: 12 }), /needs the page facing/, 'without the facing page');
  assertThrows(() => placedElements(ruled('on mirror facing none: photo view\n'), 12, { facing: before }), /no element "none"/, 'unknown facing name');
  assertThrows(() => ruled('on 1-12 / 8-12: items way rows facing list\n'), /have rows/, 'rows without rows');
  assertThrows(() => ruled('on 1 / 1: color sand rows facing list\n'), /sets the rows of items/, 'rows on a colour');
});

test('on: mirror takes the other cells and hangs from the other side', () => {
  const c = ruled('on 2-4 / 3-6: cutout jar left\non 2-4 / 7: text title\non mirror jar: cutout cup\non mirror title: text lead\n');
  assertEq(c.elements![2], { name: 'cup', cols: [0, 0], fields: [0, 0], mirror: 'jar', kind: 'cutout', photo: 'cup', h: 'right' });
  assertEq(placedElements(c, 24).map(e => [e.name, e.cols, e.fields]), [['jar', [2, 4], [3, 6]], ['title', [2, 4], [7, 7]], ['cup', [21, 23], [3, 6]], ['lead', [21, 23], [7, 7]]]);
  assertEq((c.elements![3] as { h: string }).h, 'right');
});

test('on: relations and declared breaks', () => {
  const c = ruled('on 1-8 / 1-2: color sand\non 6-9 / 1-2: cutout jar center-x sand right center-y page breaks overlap\non 1 / 3: text title\non 2 / 3: text lead baseline title\non 11-14 / 4: photo wide center-x fold breaks fold overlap as seam\n');
  assertEq(c.elements![1].center, { x: { element: 'sand', at: 'right' }, y: 'page' });
  assertEq(c.elements![1].breaks, ['overlap']);
  assertEq(c.elements![3].baseline, 'title');
  assertEq([c.elements![4].name, c.elements![4].center, c.elements![4].breaks], ['seam', { x: 'fold' }, ['fold', 'overlap']]);
});

test('on: errors of relations and breaks', () => {
  assertThrows(() => ruled('on mirror jar: cutout cup\n'), /written before/, 'mirror of nothing');
  assertThrows(() => ruled('on 1 / 1: color sand center-x jar left\n'), /written before/, 'center on nothing');
  assertThrows(() => ruled('on 1 / 1: color sand\non 2 / 1: color clay center-x sand top\n'), /needs the line/, 'a line down for across');
  assertThrows(() => ruled('on 1 / 1: text title center-x page\n'), /stands on its cells/, 'text centred');
  assertThrows(() => ruled('on 1 / 1: color sand\non 2 / 1: text title baseline sand\n'), /text's first baseline/, 'baseline of a block');
  assertThrows(() => ruled('on 1 / 1: text title\non 2 / 1: text lead baseline title bottom\n'), /takes no "bottom"/, 'baseline and bottom');
  assertThrows(() => ruled('on 1 / 1: color sand breaks print-area\n'), /declared away/, 'print area');
  assertThrows(() => ruled('on 1 / 1: color sand breaks\n'), /names the rules/, 'no rule');
  assertThrows(() => ruled('on 1 / 1: color sand center-x page\non mirror sand: color clay\n'), /no cells to mirror/, 'mirror of a centred one');
});

test('on: a logo and a mark take a height in x', () => {
  const c = ruled('on 1-6 / 12: logo bottom center size logo\non 1-6 / 1-4: mark wave size 4x\n');
  assertEq([(c.elements![0] as { size?: unknown }).size, (c.elements![1] as { size?: unknown }).size], ['logo', 4]);
  assertEq((ruled('on 1 / 1: logo size 2.5x\n').elements![0] as { size?: unknown }).size, 2.5);
  assertThrows(() => ruled('on 1 / 1: mark wave size logo\n'), /invalid size/, 'size logo on a mark');
  assertThrows(() => ruled('on 1 / 1: logo size 4mm\n'), /invalid size/, 'size in mm');
  assertThrows(() => ruled('on 1 / 1: mark wave size 0x\n'), /invalid size/, 'no size');
});

test('on: center-y between two slots or elements', () => {
  const c = ruled('region a\n  fields: 1-12\n  place: here top 1-6\n  place: there bottom 1-6\non 1-6 / 3-9: mark wave center-y between here there\n');
  assertEq(c.elements![0].center, { y: { between: ['here', 'there'] } });
  assertEq(elementLine({ between: ['a', 'b'] }, 'y', { widthMm: 10, heightMm: 100 }, { a: { left: 0, right: 1, top: 0, foot: 20 }, b: { left: 0, right: 1, top: 60, foot: 70 } }), 40);
  assertThrows(() => ruled('on 1 / 1: mark wave center-y between here there\n'), /no element written before/, 'unknown names');
  assertThrows(() => ruled('on 1 / 1: mark wave center-y between here\n'), /two slots or elements/, 'one name');
  assertThrows(() => ruled('on 1 / 1: mark wave center-y page top\n'), /say one of them/, 'centred and at an end');
  assertThrows(() => ruled('on 1 / 1: mark wave center-x page\n'), /stands on its cells/, 'a mark is centred down only');
});

test('on: a photo placed by its focus, and a focus as a line', () => {
  const c = ruled('on 1-12 / 5-9: photo cover focus-x page\non 9-12 / 1-4: cutout jar\non 1-4 / 6: color sand center-y cover focus center-x jar focus\non 1-6 / 10-12: photo detail focus-x sand center focus-y cover focus breaks overlap\n');
  assertEq(c.elements![0].focusOn, { x: 'page' });
  assertEq(c.elements![2].center, { x: { element: 'jar', at: 'focus' }, y: { element: 'cover', at: 'focus' } });
  assertEq(c.elements![3].focusOn, { x: { element: 'sand', at: 'center' }, y: { element: 'cover', at: 'focus' } });
  const box = { left: 0, right: 10, top: 0, foot: 10 };
  assertEq(elementLine({ element: 'a', at: 'focus' }, 'y', { widthMm: 100, heightMm: 100 }, { a: { ...box, focus: { x: 3, y: 7 } } }), 7);
  assertThrows(() => elementLine({ element: 'a', at: 'focus' }, 'y', { widthMm: 100, heightMm: 100 }, { a: box }), /only a layout/, 'no focus known');
});

test('on: errors of focus relations', () => {
  assertThrows(() => ruled('on 1 / 1: color sand focus-x page\n'), /has none to place/, 'a block has no picture');
  assertThrows(() => ruled('on 1 / 1: cutout jar focus-y page\n'), /center-x/, 'a cutout is moved, not placed');
  assertThrows(() => ruled('on 1 / 1: color sand\non 2 / 1: color clay center-x sand focus\n'), /has no focus/, 'the focus of a block');
  assertThrows(() => ruled('on 1 / 1: photo a center-x page focus-x page\n'), /say one of them/, 'both on one axis');
  assertThrows(() => ruled('on 1 / 1: photo a focus-x jar focus\n'), /written before/, 'a later element');
});

test('on: relations in elementEdges', () => {
  const edges = formatEdges(parseFormatFile('id: s\nlabel: S\nsublabel: S\ncategory: print\nsize: 289mm 380mm\ngrid: 12 12\nbaseline: 12pt\nfields: 6l 1l\nedges: cap 2.346mm\nfold: inside\n', 's.format'), { spread: true });
  const c = ruled('on 1-8 / 1-2: color sand\non 9-12 / 3: color clay center-x sand right\non 1-4 / 4: cutout jar center-x fold\non mirror sand: color slate\n');
  const mid = (b: { left: number; right: number }) => Math.round((b.left + b.right) / 2 * 1000);
  const at = elementEdges(c, edges);
  assertEq([mid(at.clay), mid(at.jar)], [Math.round(at.sand.right * 1000), 289000]);
  assertEq(Math.round((at.slate.left + at.sand.right) * 1000), 578000);
  // A drawn cut-out is centred by its ink
  const ink = elementEdges(c, edges, { jar: { left: edges.columns[0].left, right: edges.columns[0].left + 20, top: 0, foot: 1 } });
  assertEq(Math.round((ink.jar.left - at.jar.left) * 1000) !== 0, true);
});

test('on: a slot\'s part, role and size from the grid', () => {
  const c = ruled('on 1-12 / 1-2: text title size caps 1 field\non 1-6 / 3: text lead.before bottom\non 1-12 / 4-5: text lead.mark role title size fit bottom\non 1-6 / 6: text lead.after role title size caps 3l\n');
  assertEq(c.elements!.map(e => e.name), ['title', 'lead-before', 'lead-mark', 'lead-after']);
  assertEq(c.elements![0], { name: 'title', cols: [1, 12], fields: [1, 2], kind: 'text', slots: ['title'], gaps: [], v: 'top', h: 'left', set: [{ size: { kind: 'caps', n: 1, unit: 'fields' } }] });
  assertEq((c.elements![2] as { set: unknown }).set, [{ part: 'mark', role: 'title', size: { kind: 'fit' } }]);
  assertEq((c.elements![3] as { set: unknown }).set, [{ part: 'after', role: 'title', size: { kind: 'caps', n: 3, unit: 'lines' } }]);
  assertEq((ruled('on 7-18 / 1: text title size fit fold gap\n').elements![0] as { set: unknown }).set, [{ size: { kind: 'fit', foldGap: true } }]);
  assertEq((ruled('on 1 / 1: text title 2l lead size caps 2 fields bottom\n').elements![0] as { slots: unknown; gaps: unknown; v: unknown }).slots, ['title', 'lead']);
});

test('on: errors of parts and sizes', () => {
  assertThrows(() => ruled('on 1 / 1: text title.middle\n'), /invalid slot "title.middle"/, 'part');
  assertThrows(() => ruled('on 1 / 1: text size fit\n'), /follows the slot/, 'no slot');
  assertThrows(() => ruled('on 1 / 1: text title size big\n'), /invalid size/, 'size');
  assertThrows(() => ruled('on 1 / 1: text title size caps 2\n'), /invalid size/, 'no unit');
  assertThrows(() => ruled('on 1 / 1: text title lead size fit\n'), /stands alone/, 'fit in a group');
  assertThrows(() => ruled('on 1 / 1: text title size fit right\n'), /takes no side/, 'fit right');
  assertThrows(() => ruled('on 1 / 1: text title.mark\non 2 / 2: text title\n'), /placed twice/, 'part and whole');
  assertThrows(() => ruled('on 1 / 1: text title.mark\non 2 / 2: text title.mark as again\n'), /placed twice/, 'part twice');
});

test('region size: from the grid', () => {
  const c = ruled('region a\n  fields: 1-5\n  place: title top 1-12\n  size: title caps 1 field\n  size: lead fit\n');
  assertEq(c.regions![0].sizesGrid, { title: { kind: 'caps', n: 1, unit: 'fields' }, lead: { kind: 'fit' } });
  assertThrows(() => ruled('region a\n  fields: 1-5\n  size: title fit fold gap\n'), /fold gap/, 'fold in a region');
  assertThrows(() => ruled('region a\n  fields: 1-5\n  size: title 2x\n  size: title fit\n'), /twice/, 'twice');
});

test('items: a flow on cells, in every word of it', () => {
  const c = ruled('on 1-12 / 2-5: items way across columns 1-4 5-8 9-12 gap 0l 4l rule 0.5mm 1l cutout item 3 fields center\non 1-6 / 6-9: items step fact columns 1-3 4-6 balance columns break lines photo item as list\non 7-12 / 6-9: items offer breaks overlap\n');
  assertEq(c.elements![0], { name: 'way', cols: [1, 12], fields: [2, 5], kind: 'items', items: ['way'], order: 'across', columns: [[1, 4], [5, 8], [9, 12]], gap: { within: 0, between: 4 }, rule: { mm: 0.5, spaceX: 0, spaceL: 1 }, picture: { kind: 'cutout', fields: 3, h: 'center' } });
  assertEq(c.elements![1], { name: 'list', cols: [1, 6], fields: [6, 9], kind: 'items', items: ['step', 'fact'], order: 'down', columns: [[1, 3], [4, 6]], balance: 'columns', break: 'lines', picture: { kind: 'photo' } });
  assertEq(c.elements![2], { name: 'offer', cols: [7, 12], fields: [6, 9], breaks: ['overlap'], kind: 'items', items: ['offer'], order: 'down' });
});

test('items: mirrored cells, and a baseline from and on them', () => {
  const c = ruled('on 1-4 / 2-5: items way\non 5-6 / 2: text title baseline way\non mirror way: items step\non 7-8 / 6-8: items fact baseline title\n');
  assertEq(c.elements![1].baseline, 'way');
  assertEq(c.elements![3].baseline, 'title');
  assertEq(placedElements(c, 12)[2].cols, [9, 12]);
});

test('items: errors', () => {
  assertThrows(() => ruled('on 1 / 1: items\n'), /needs the names/, 'no item');
  assertThrows(() => ruled('on 1-6 / 1-4: items way columns 1-6\n'), /two or more/, 'one column');
  assertThrows(() => ruled('on 1-6 / 1-4: items way columns 1-3 4-8\n'), /outside its cells/, 'past the cells');
  assertThrows(() => ruled('on 1-6 / 1-4: items way across balance rows\n'), /takes no "balance"/, 'across and balance');
  assertThrows(() => ruled('on 1-6 / 1-4: items way across break entries\n'), /breaks in rows/, 'break in rows');
  assertThrows(() => ruled('on 1-6 / 1-4: items way down across\n'), /a second time/, 'two orders');
  assertThrows(() => ruled('on 1-6 / 1-3: items way cutout item 3 fields\n'), /leaves its text none/, 'all picture');
  assertThrows(() => ruled('on 1-6 / 1-4: items way cutout jar 2 fields\n'), /invalid cut-out/, 'cut-out of no item');
  assertThrows(() => ruled('on 1-3 / 1-4: items way\non 4-6 / 1-4: items way as again\n'), /flows in one/, 'twice');
  assertThrows(() => ruled('on 1-6 / 1-4: items way center-x page\n'), /stands on its cells/, 'centred');
});

test('a text on cells may stand in their middle', () => {
  const e = ruled('on 1-6 / 1-4: text title subtitle middle center\n').elements![0];
  if (e.kind !== 'text' || e.v !== 'middle' || e.h !== 'center') throw new Error(`got ${JSON.stringify(e)}`);
  assertThrows(() => ruled('on 1-6 / 1-4: text title field middle\n'), /takes no "middle"/, 'a field');
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
