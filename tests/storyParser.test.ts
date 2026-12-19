/**
 * Tests for .story files: pages, open/fixed/variable slots, examples, cross-file checks.
 *
 * Run: npm test
 */

import { markedText, unmarkedText, markCount } from '../parser/textMark';
import { parseStoryFile, checkStory, storyPlace, storyTextVariables, storyFolios, facingPage, resolveDocumentVariables } from '../parser/storyParser';
import { addressStreet, type ParsedPlace } from '../parser/placeParser';
import { parsePurposeFile } from '../parser/purposeParser';
import { parseTimeFile } from '../parser/timeParser';
import { parsePersonFile } from '../parser/personParser';
import { parseGroupFile } from '../parser/groupParser';
import { parseWorkFile } from '../parser/workParser';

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

function assertThrows(fn: () => unknown, match: string) {
  try { fn(); } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes(match)) throw new Error(`expected error containing "${match}", got "${msg}"`);
    return;
  }
  throw new Error(`expected error containing "${match}", nothing thrown`);
}

const HEAD = 'id: s\nformat: 9:16\n';
const parse = (body: string) => parseStoryFile(HEAD + body, 's.story');

const PURPOSE = parsePurposeFile(`id: notice
compositions: stack, panel

slot primary
  label: Headline
  typography: headline
  maxLength: 20

slot detail
  label: Items
  typography: body
  maxLength: 30
  type: list
    maxItems: 2
    maxLength: 12

slot label
  label: Badge
  typography: label
  maxLength: 10
  value: New

example
  primary: Open today
  detail:
    One
    Two
`, 'notice.purpose');
const BRAND = { purposes: [PURPOSE], compositions: ['stack', 'panel', 'grid'], formats: ['9:16'] };

console.log('\nstory pages:');

test('pages in order, fixed texts, open slots left out', () => {
  const s = parse('topic: The week ahead\n\npage\n  purpose: notice\n  composition: stack\n  primary: Hello\n\npage\n  purpose: notice\n  topic: Second\n');
  assertEq(s.topic, 'The week ahead', 'story topic');
  assertEq(s.pages, [
    { purpose: 'notice', texts: { primary: 'Hello' }, composition: 'stack' },
    { purpose: 'notice', texts: {}, topic: 'Second' },
  ], 'pages');
  assertEq(s.name, 'S', 'derived name');
});

test('multi-line slot text on 4-space lines', () => {
  const s = parse('page\n  purpose: notice\n  detail:\n    One\n    Two\n  primary: Hi\n');
  assertEq(s.pages[0].texts, { detail: 'One\nTwo', primary: 'Hi' }, 'texts');
});

test('required: id, format, a page, a purpose per page', () => {
  assertThrows(() => parseStoryFile('format: 9:16\npage\n  purpose: notice\n', 's.story'), 'missing story id');
  assertThrows(() => parseStoryFile('id: s\npage\n  purpose: notice\n', 's.story'), 'missing "format:"');
  assertThrows(() => parse('topic: x\n'), 'no pages');
  assertThrows(() => parse('page\n  primary: Hi\n'), 'page without "purpose:"');
});

test('unknown keys, duplicates and bad indent are errors', () => {
  assertThrows(() => parse('page\n  purpose: notice\n  Body: x\n'), 'unknown key "Body"');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: a\n  primary: b\n'), 'duplicate "primary"');
  assertThrows(() => parse('page\n    purpose: notice\n'), 'unexpected indent');
  assertThrows(() => parse('colour: red\n'), 'unexpected');
});

console.log('\nvariables:');

test('{weekday} and {date} in page texts', () => {
  const s = parse('page\n  purpose: notice\n  primary: Open {weekday}\n  detail:\n    From {date}\n');
  assertEq(s.pages[0].texts, { primary: 'Open {weekday}', detail: 'From {date}' }, 'texts');
  assertEq(storyTextVariables('{weekday}, {date}'), ['weekday', 'date'], 'names');
});

test('{NAME short}: the short form of the weekday and the dates', () => {
  const s = parse('page\n  purpose: notice\n  primary: {weekday short}, {date short}, {opening short}, {on short}\n');
  assertEq(s.pages[0].texts.primary, '{weekday short}, {date short}, {opening short}, {on short}', 'texts');
  assertEq(storyTextVariables('{weekday short}, {date}'), ['weekday short', 'date'], 'names with their second word');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {weather short}\n'), '"{weather short}": {weather} has no short form ({weekday short}, {date short}, {opening short}, {new-hours-from short}, {on short})');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {date long}\n'), '"{date long}": the only word after a variable\'s name is "short"');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {clock short}\n'), 'unknown variable "{clock short}"');
  assertEq(parse('page\n  purpose: notice\n  primary: {date:short}\n').pages[0].texts.primary, '{date:short}', 'a colon: plain text');
  assertEq(storyTextVariables('{daily short}'), ['daily short'], 'a daily moment named short');
  assertEq(parse('page\n  purpose: notice\n  primary: {hours short}\n').pages[0].texts.primary, '{hours short}', 'a set of special days named short');
});

test('unknown variable is an error, plain braces stay text', () => {
  assertThrows(() => parse('page\n  purpose: notice\n  primary: Open {clock}\n'), 'unknown variable "{clock}"');
  assertEq(parse('page\n  purpose: notice\n  primary: a {B} c\n').pages[0].texts.primary, 'a {B} c', 'not a variable');
});

test('sky and weather variables', () => {
  const s = parse('page\n  purpose: notice\n  primary: {sunrise}–{sunset}, {day-length}\n  detail:\n    {moon}\n    {temperature}, {wind}, {wind-direction}, {weather}\n');
  assertEq(storyTextVariables(s.pages[0].texts.primary!), ['sunrise', 'sunset', 'day-length'], 'names with a dash');
});

test('scrim: none takes the brand scrim off the story', () => {
  assertEq(parse('scrim: none\npage\n  purpose: notice\n').scrim, 'none', 'none');
  assertEq('scrim' in parse('page\n  purpose: notice\n'), false, 'absent');
  assertThrows(() => parse('scrim: 30%\npage\n  purpose: notice\n'), 'invalid scrim "30%"');
});

test('a blank line in a multi-line slot text is a paragraph break', () => {
  const s = parse('page\n  purpose: notice\n  primary:\n    On the house\n\n    Until {closes}.\n    Come by.\n\n  meta: Today\n');
  assertEq(s.pages[0].texts.primary, 'On the house\n\nUntil {closes}.\nCome by.', 'page text');
  assertEq(s.pages[0].texts.meta, 'Today', 'the break does not leak into the next key');
});

console.log('\nexamples:');

const TWO_PAGES = 'page\n  purpose: notice\n  primary: Fixed\n\npage\n  purpose: notice\n';

test('example fills open slots per page, with story and page topics', () => {
  const s = parse(`${TWO_PAGES}\nexample\n  topic: Story A\n  page 1\n    detail:\n      One\n  page 2\n    topic: Page A2\n    primary: Second\n`);
  assertEq(s.examples, [{ pages: [
    { page: 1, texts: { detail: 'One' } },
    { page: 2, texts: { primary: 'Second' }, topic: 'Page A2' },
  ], topic: 'Story A' }], 'examples');
});

test('example rules: page exists, slot not fixed, no variables, not empty', () => {
  assertThrows(() => parse(`${TWO_PAGES}\nexample\n  page 3\n    primary: x\n`), 'fills page 3, the story has 2');
  assertThrows(() => parse(`${TWO_PAGES}\nexample\n  page 1\n    primary: x\n`), 'is fixed on page 1');
  assertThrows(() => parse(`${TWO_PAGES}\nexample\n  page 2\n    primary: {weekday}\n`), 'variable "{weekday}" in an example');
  assertThrows(() => parse(`${TWO_PAGES}\nexample\n  topic: x\n`), 'example without pages');
  assertThrows(() => parse(`${TWO_PAGES}\nexample\n  page 2\n  page 2\n`), 'duplicate "page 2"');
});

console.log('\ncheckStory:');

test('a fitting story has no problems', () => {
  const s = parse('page\n  purpose: notice\n  composition: panel\n  primary: Open {weekday}\n');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'problems');
});

test('missing format, purpose, composition', () => {
  const s = parseStoryFile('id: s\nformat: 1:1\npage\n  purpose: nope\npage\n  purpose: notice\n  composition: zz\npage\n  purpose: notice\n  composition: grid\n', 's.story');
  assertEq(checkStory(s, BRAND, 's.story'), [
    's.story: format "1:1" does not exist',
    's.story: page 1: purpose "nope" does not exist',
    's.story: page 2: composition "zz" does not exist',
    's.story: page 3: composition "grid" is not one of purpose "notice"\'s compositions',
  ], 'problems');
});

test('slots: undeclared, fixed by the purpose, maxLength with variables, list limits', () => {
  const s = parse('page\n  purpose: notice\n  meta: x\n  label: Hot\n  primary: Open on {weekday}!\n  detail:\n    a\n    b\n    Way too long item\n');
  assertEq(checkStory(s, BRAND, 's.story'), [
    's.story: page 1: slot "meta" is not declared by purpose "notice"',
    's.story: page 1: slot "label" has a fixed value in purpose "notice"',
    's.story: page 1: slot "detail" has 3 items, maxItems is 2',
    's.story: page 1: slot "detail" is 17 characters long, maxLength is 12',
  ], 'problems (primary fits: 19 of 20 with the longest weekday)');
  const icons = parse('page\n  purpose: notice\n  primary: Open\n  detail:\n    [phosphor:shield-check] Twelve chars\n    [phosphor:info] Thirteen char\n');
  assertEq(checkStory(icons, BRAND, 's.story'), ['s.story: page 1: slot "detail" is 13 characters long, maxLength is 12'], 'a list entry without its [icon]');
  const long = parse('page\n  purpose: notice\n  primary: Open {weekday} {date}\n');
  assertEq(checkStory(long, BRAND, 's.story'), ['s.story: page 1: slot "primary" is 29 characters long, maxLength is 20'], 'variables at longest form');
  const short = parse('page\n  purpose: notice\n  primary: Open {weekday short} {date short}\n');
  assertEq(checkStory(short, BRAND, 's.story'), [], 'short forms count at their own longest: 16 of 20');
  const shortLong = parse('page\n  purpose: notice\n  primary: We open on {weekday short} {date short}\n');
  assertEq(checkStory(shortLong, BRAND, 's.story'), ['s.story: page 1: slot "primary" is 22 characters long, maxLength is 20'], '11 + 3 + 1 + 7');
});

test('example texts are checked too', () => {
  const s = parse(`${TWO_PAGES}\nexample\n  page 2\n    primary: Much longer than twenty\n`);
  assertEq(checkStory(s, BRAND, 's.story'), ['s.story: example 1, page 2: slot "primary" is 23 characters long, maxLength is 20'], 'problems');
});

test('a page may pick a theme combination the brand allows', () => {
  const brand = { ...BRAND, themes: ['dusk', 'dawn'], combinations: [{ ground: 'dusk', text: 'dawn' }], backgrounds: [{ id: 'haze', themes: ['dusk'] }] };
  const s = parse('page\n  purpose: notice\n  theme: dusk + dawn\n  background: haze\n  primary: Open\n');
  assertEq(checkStory(s, brand, 's.story'), [], 'allowed pair, background of its ground');
  const other = parse('page\n  purpose: notice\n  theme: dawn + dusk\n  primary: Open\n');
  assertEq(checkStory(other, brand, 's.story'), ['s.story: page 1: theme "dawn + dusk" does not exist'], 'pair not allowed');
});

test('illustration takes one id or a list', () => {
  const s = parse('page\n  purpose: notice\n  illustration: one, two\n\npage\n  purpose: notice\n  illustration: three\n\npage\n  purpose: notice\n');
  assertEq(s.pages[0].illustrations, ['one', 'two'], 'list');
  assertEq(s.pages[1].illustrations, ['three'], 'single');
  assertEq(s.pages[2].illustrations, undefined, 'none');
});

test('photo names one or more ids per page', () => {
  const s = parse('page\n  purpose: notice\n  photo: one\n\npage\n  purpose: notice\n  photo: one, two,three\n\npage\n  purpose: notice\n');
  assertEq(s.pages[0].photos, ['one'], 'one');
  assertEq(s.pages[1].photos, ['one', 'two', 'three'], 'list');
  assertEq(s.pages[2].photos, undefined, 'none');
});

test('video names videos, alone or in one pool with the photos', () => {
  const s = parse('page\n  purpose: notice\n  video: waves\n\npage\n  purpose: notice\n');
  assertEq([s.pages[0].videos, s.pages[1].videos], [['waves'], undefined], 'video');
  const pool = parse('page\n  purpose: notice\n  photo: one, two\n  video: waves, rain\n').pages[0];
  assertEq([pool.photos, pool.videos], [['one', 'two'], ['waves', 'rain']], 'pool');
  assertThrows(() => parse('page\n  purpose: notice\n  video: waves\n  photo: camera\n'), 'camera stands alone');
  assertThrows(() => parse('page\n  purpose: notice\n  photo: camera\n  video: waves\n'), 'camera stands alone');
  assertEq(checkStory(s, { ...BRAND, videos: ['intro'] }, 's.story'), ['s.story: page 1: video "waves" does not exist'], 'unknown video');
  assertEq(checkStory(s, { ...BRAND, videos: ['waves'] }, 's.story'), [], 'known video');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'no library given');
});

test('placeholder: true marks the page\'s photo or video as one a person replaces', () => {
  const s = parse('page\n  purpose: notice\n  photo: one\n  placeholder: true\n\npage\n  purpose: notice\n  photo: one\n');
  assertEq([s.pages[0].placeholder, s.pages[0].photos], [true, ['one']], 'placeholder keeps its photo ids');
  assertEq('placeholder' in s.pages[1], false, 'absent');
  // Key order doesn't matter, a video holds the place too, and false is the default written out
  assertEq(parse('page\n  purpose: notice\n  placeholder: true\n  video: waves\n').pages[0].placeholder, true, 'before its video');
  assertEq('placeholder' in parse('page\n  purpose: notice\n  photo: one\n  placeholder: false\n').pages[0], false, 'false');
  assertThrows(() => parse('page\n  purpose: notice\n  photo: one\n  placeholder: yes\n'), 'invalid placeholder "yes"');
  assertThrows(() => parse('page\n  purpose: notice\n  placeholder: true\n'), 'needs a "photo:" or "video:" on the page');
  assertThrows(() => parse('page\n  purpose: notice\n  photo: camera\n  placeholder: true\n'), 'photo: camera has none');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'clean');
  const noCamera = { ...BRAND, purposes: BRAND.purposes.map(p => ({ ...p, camera: false })) };
  assertEq(checkStory(s, noCamera, 's.story'), ['s.story: page 1: placeholder: true, but purpose "notice" has camera: false, so nobody can replace it'], 'purpose without camera');
});

test('photo: camera asks for a photo taken now', () => {
  const s = parse('page\n  purpose: notice\n  photo: camera\n');
  assertEq([s.pages[0].camera, s.pages[0].photos], [true, undefined], 'camera');
  assertThrows(() => parse('page\n  purpose: notice\n  photo: camera, one\n'), 'stands alone');
  const noCamera = { ...BRAND, purposes: BRAND.purposes.map(p => ({ ...p, camera: false })) };
  assertEq(checkStory(s, noCamera, 's.story'), ['s.story: page 1: photo: camera, but purpose "notice" has camera: false'], 'purpose without camera');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'ok');
});

test('photo must exist when the brand lists them', () => {
  const s = parse('page\n  purpose: notice\n  photo: missing\n');
  assertEq(checkStory(s, { ...BRAND, photos: ['one'] }, 's.story'), ['s.story: page 1: photo "missing" does not exist'], 'unknown');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'no list, no check');
});

test('theme sets one page\'s colours and must exist when the brand lists them', () => {
  const s = parse('page\n  purpose: notice\n\npage\n  purpose: notice\n  theme: Night\n');
  assertEq(s.pages[0].theme, undefined, 'none');
  assertEq(s.pages[1].theme, 'Night', 'named');
  assertEq(checkStory(s, { ...BRAND, themes: ['Day'] }, 's.story'), ['s.story: page 2: theme "Night" does not exist'], 'unknown');
  assertEq(checkStory(s, { ...BRAND, themes: ['Day', 'Night'] }, 's.story'), [], 'known');
});

test('an example page names the one photo its texts belong to', () => {
  const s = parse('page\n  purpose: notice\n  photo: one, two\n\nexample\n  page 1\n    photo: two\n    primary: Two\n');
  assertEq(s.examples[0].pages[0].photo, 'two', 'photo');
  assertEq(checkStory(s, { ...BRAND, photos: ['one', 'three'] }, 's.story').slice(1), ['s.story: example 1, page 1: photo "two" does not exist'], 'unknown');
  assertThrows(() => parse('page\n  purpose: notice\n\nexample\n  page 1\n    photo: one, two\n'), 'names one photo');
});

test('illustrations must exist when the brand lists them', () => {
  const s = parse('page\n  purpose: notice\n  illustration: one, missing\n');
  assertEq(checkStory(s, { ...BRAND, illustrations: ['one'] }, 's.story'), ['s.story: page 1: illustration "missing" does not exist'], 'problems');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'not checked without a list');
});

const HARBOUR: ParsedPlace = { id: 'harbour', name: 'Harbour', description: '' };
const QUAY: ParsedPlace = { id: 'quay', name: 'Quay', description: '', hours: { thu: [{ label: 'Lunch', from: '12:00', to: '14:00' }, { from: '17:00', to: '22:00' }] } };

test('sky and weather variables need a location', () => {
  const s = parse('page\n  purpose: notice\n  primary: {wind} {wind}\n');
  assertEq(checkStory(s, { ...BRAND, location: false }, 's.story'), ['s.story: page 1: variable "{wind}" needs a location block in the .brand'], 'no location');
  assertEq(checkStory(s, { ...BRAND, location: true, places: [] }, 's.story'), [], 'location, no place needed');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'not checked when unknown');
  assertEq(checkStory(s, { ...BRAND, location: false, places: [{ ...HARBOUR, latitude: 54, longitude: 10 }] }, 's.story'), [], 'the place\'s coordinates');
});

test('place variables need a place', () => {
  const s = parse('page\n  purpose: notice\n  primary: {place}\n');
  assertEq(checkStory(s, { ...BRAND, places: [] }, 's.story'), ['s.story: page 1: variable "{place}" needs a place: add a .place file'], 'no place');
  assertEq(checkStory(s, { ...BRAND, places: [HARBOUR] }, 's.story'), [], 'the only place');
  assertEq(checkStory(s, { ...BRAND, places: [HARBOUR, QUAY] }, 's.story'), ['s.story: page 1: variable "{place}" needs a place: name it with "place:"'], 'several places');
});

test('continues: a page takes what didn\'t fit on the page before', () => {
  const s = parse('page\n  purpose: calendar\n  composition: cal\n\npage\n  continues: true\n\nexample\n  page 1\n    month\n      month: Mai\n  page 2\n    title: Events\n');
  assertEq(s.pages[1].continues, true, 'parsed');
  assertEq(s.pages[1].purpose, 'calendar', 'takes the purpose');
  assertEq(s.pages[1].composition, 'cal', 'takes the composition');
  assertEq('continues' in s.pages[0], false, 'absent');
  assertThrows(() => parse('page\n  continues: true\n'), 'the first page continues none');
  assertThrows(() => parse('page\n  purpose: calendar\n\npage\n  purpose: notice\n  continues: true\n'), 'not "notice"');
  assertThrows(() => parse('page\n  purpose: calendar\n\npage\n  continues: yes\n'), 'invalid continues "yes"');
  // A continuing page may name a composition of its own (a right page after a left one); without, it takes the one before
  const own = parse('page\n  purpose: calendar\n  composition: cal\n\npage\n  continues: true\n  composition: cal-facing\n\npage\n  continues: true\n');
  assertEq(own.pages[1].composition, 'cal-facing', 'its own composition');
  assertEq(own.pages[2].composition, 'cal-facing', 'the next takes the one before it');
  assertThrows(() => parse('page\n  purpose: calendar\n\npage\n  continues: true\n\nexample\n  page 2\n    month\n      month: Juni\n'), 'its items are those that didn\'t fit there');
});

test('repeat: makes a page list, {n} and {count} count it', () => {
  const s = parse('page\n  purpose: notice\n  primary: {count} spots\n\npage\n  purpose: notice\n  repeat: 2-6\n  primary: {n}\n');
  assertEq(s.pages[1].repeat, { min: 2, max: 6 }, 'parsed');
  assertEq('repeat' in s.pages[0], false, 'absent');
  assertThrows(() => parse('page\n  purpose: notice\n  repeat: 3\n'), 'invalid repeat "3"');
  assertThrows(() => parse('page\n  purpose: notice\n  repeat: 4-2\n'), 'invalid repeat "4-2"');
  assertThrows(() => parse('page\n  purpose: notice\n  repeat: 0-2\n'), 'invalid repeat "0-2"');
  assertThrows(() => parse('page\n  purpose: notice\n  repeat: 1-3\npage\n  purpose: notice\n  repeat: 1-3\n'), 'at most one page with "repeat:"');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {n}\n'), '"{n}" only on the page with "repeat:"');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {count}\n'), '"{count}" needs a page with "repeat:"');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'counts at 2 characters');
});

test('an example fills a page list copy by copy, up to its max', () => {
  const list = 'page\n  purpose: notice\n  repeat: 1-2\n';
  const s = parse(`${list}\nexample\n  page 1\n    secondary: One\n  page 1\n    secondary: Two\n`);
  assertEq(s.examples[0].pages.map(p => [p.page, p.texts.secondary]), [[1, 'One'], [1, 'Two']], 'two copies');
  assertThrows(() => parse(`${list}\nexample\n  page 1\n    secondary: A\n  page 1\n    secondary: B\n  page 1\n    secondary: C\n`), 'more than 2 copies of page 1');
});

const TIME = parseTimeFile(`founded: 2019-05-04
season winter
  label: Winter
  from: 12-01
season summer
  label: Summer
  from: 06-01
windows
  christmas: 11-27..12-24
daily
  oven: 04:00 Oven on
`, 't.time');
const NO_TIME = parseTimeFile('', 't.time');

test('when: names the .time entry the story fits', () => {
  const s = parse('when: christmas\npage\n  purpose: notice\n');
  assertEq(s.when, 'christmas', 'parsed');
  assertEq('when' in parse('page\n  purpose: notice\n'), false, 'absent');
  assertThrows(() => parse('when: Christmas Time\npage\n  purpose: notice\n'), 'invalid when');
  assertEq(checkStory(s, { ...BRAND, time: TIME }, 's.story'), [], 'known');
  assertEq(checkStory(s, { ...BRAND, time: NO_TIME }, 's.story'), ['s.story: when "christmas" is not in the .time'], 'unknown');
  assertEq(checkStory(s, { ...BRAND, time: null }, 's.story'), ['s.story: when "christmas" is not in the .time (the brand has no .time)'], 'no .time');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'not checked when unknown');
});

test('an example may name its season with when:', () => {
  const s = parse('page\n  purpose: notice\nexample\n  when: christmas\n  page 1\n    topic: A\nexample\n  page 1\n    topic: B\n');
  assertEq(s.examples.map(e => e.when), ['christmas', undefined], 'parsed');
  assertThrows(() => parse('page\n  purpose: notice\nexample\n  when: Not A Name\n  page 1\n    topic: A\n'), 'invalid when');
  assertEq(checkStory(s, { ...BRAND, time: NO_TIME }, 's.story').filter(m => m.includes('when')), ['s.story: example 1: when "christmas" is not in the .time'], 'unknown');
});

test('a page has no when: since v0.44; an occasion is a work', () => {
  assertThrows(() => parse('page\n  purpose: notice\n  when: tasting\n'), 'when: is not a page key');
});

test('time variables need their part of the .time', () => {
  const s = parse('page\n  purpose: notice\n  primary: {season} {founded} {years} {daily oven}\n');
  assertEq(s.pages[0].texts.primary, '{season} {founded} {years} {daily oven}', 'texts');
  assertEq(storyTextVariables('{daily oven}'), ['daily oven'], 'daily with its name');
  assertEq(checkStory(s, { ...BRAND, time: TIME }, 's.story'), ['s.story: page 1: slot "primary" is 24 characters long, maxLength is 20'], 'Summer + 2019 + 7 + 10:30 AM');
  assertEq(checkStory(s, { ...BRAND, time: NO_TIME }, 's.story'), [
    's.story: page 1: variable "{season}" needs season blocks in the .time',
    's.story: page 1: variable "{founded}" needs founded: in the .time',
    's.story: page 1: variable "{years}" needs founded: in the .time',
    's.story: page 1: variable "{daily oven}" needs a daily moment "oven" in the .time',
  ], 'empty .time');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'not checked');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {daily}\n'), '"{daily}" needs the moment\'s name');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {daily-oven}\n'), 'unknown variable "{daily-oven}"');
  assertEq(parse('page\n  purpose: notice\n  primary: {daily Oven}\n').pages[0].texts.primary, '{daily Oven}', 'not lowercase: plain text');
});

const THOMAS = parsePersonFile('id: thomas\nname: Thomas\nrole: Regular in Lemkenhafen\nsince: 2006\nreason: Holiday without a programme\n\nquote\n  The dyke is enough.\n', 'thomas.person');
const BAKER = parsePersonFile('id: baker\nrole: Baker\n', 'baker.person');
const REQUIRED = parsePurposeFile('id: portrait\ncompositions: stack\nperson: required\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 20\n\nexample\n  primary: Thomas\n', 'portrait.purpose');

test('person: names the story\'s or the page\'s person', () => {
  const s = parse('person: thomas\npage\n  purpose: notice\n\npage\n  purpose: notice\n  person: baker\n');
  assertEq(s.person, 'thomas', 'story');
  assertEq(s.pages.map(p => p.person), [undefined, 'baker'], 'pages');
  assertThrows(() => parse('person: Thomas\npage\n  purpose: notice\n'), 'invalid person');
  assertEq(checkStory(s, { ...BRAND, people: [THOMAS, BAKER] }, 's.story'), [], 'both exist');
  assertEq(checkStory(s, { ...BRAND, people: [THOMAS] }, 's.story'), ['s.story: page 2: person "baker" does not exist'], 'unknown page person');
  assertEq(checkStory(s, { ...BRAND, people: [] }, 's.story'), ['s.story: person "thomas" does not exist', 's.story: page 2: person "baker" does not exist'], 'nobody');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'not checked');
});

test('person variables need a person and what they show', () => {
  const s = parse('person: thomas\npage\n  purpose: notice\n  primary: {person} {role} {since} {since-years} {reason}\n');
  assertEq(checkStory(s, { ...BRAND, people: [THOMAS] }, 's.story'), ['s.story: page 1: slot "primary" is 66 characters long, maxLength is 20'], 'at their lengths');
  const b = parse('person: baker\npage\n  purpose: notice\n  primary: {person}, {since}\n  detail:\n    {reason}\n');
  assertEq(checkStory(b, { ...BRAND, people: [BAKER] }, 's.story'), [
    's.story: page 1: variable "{since}" needs since: in person "baker"',
    's.story: page 1: variable "{reason}" needs reason: in person "baker"',
  ], 'role as the name, since and reason missing');
  const n = parse('page\n  purpose: notice\n  primary: {person}\n');
  assertEq(checkStory(n, { ...BRAND, people: [THOMAS] }, 's.story'), ['s.story: page 1: variable "{person}" needs a person: on the page or the story'], 'no person');
});

test('person: required needs a person with a quote or a photo', () => {
  const brand = { ...BRAND, purposes: [PURPOSE, REQUIRED], people: [THOMAS, BAKER] };
  assertEq(checkStory(parse('person: thomas\npage\n  purpose: portrait\n'), brand, 's.story'), [], 'a quote');
  assertEq(checkStory(parse('page\n  purpose: portrait\n'), brand, 's.story'), ['s.story: page 1: purpose "portrait" has person: required, but neither the page nor the story names a person'], 'nobody named');
  assertEq(checkStory(parse('page\n  purpose: portrait\n  person: baker\n'), brand, 's.story'), ['s.story: page 1: person "baker" has neither a quote nor a photo, and purpose "portrait" has person: required'], 'nothing to show');
  assertEq(checkStory(parse('page\n  purpose: portrait\n'), { ...brand, people: undefined }, 's.story'), [], 'not checked');
});

test('place: names the story\'s place', () => {
  const s = parse('place: quay\n\npage\n  purpose: notice\n  primary: {opens}\n');
  assertEq(s.place, 'quay', 'parsed');
  assertEq(checkStory(s, { ...BRAND, places: [HARBOUR, QUAY] }, 's.story'), [], 'found');
  assertEq(checkStory(s, { ...BRAND, places: [HARBOUR] }, 's.story'), ['s.story: place "quay" does not exist'], 'unknown, reported once');
  assertEq(storyPlace(s, [HARBOUR, QUAY])?.id, 'quay', 'storyPlace');
  assertEq(storyPlace(parse('page\n  purpose: notice\n'), [HARBOUR])?.id, 'harbour', 'only place');
});

test('place variables need what they show', () => {
  const s = parse('page\n  purpose: notice\n  primary: {address}\n');
  assertEq(checkStory(s, { ...BRAND, places: [HARBOUR] }, 's.story'), ['s.story: page 1: variable "{address}" needs an address: in place "harbour"'], 'address');
  const h = parse('page\n  purpose: notice\n  primary: {closes}\n');
  assertEq(checkStory(h, { ...BRAND, places: [HARBOUR] }, 's.story'), ['s.story: page 1: variable "{closes}" needs an hours block in place "harbour"'], 'hours');
  const st = parse('page\n  purpose: notice\n  primary: {street}\n');
  assertEq(checkStory(st, { ...BRAND, places: [HARBOUR] }, 's.story'), ['s.story: page 1: variable "{street}" needs an address: in place "harbour"'], 'street');
  assertEq(addressStreet('Quay 3, Harbour Town'), 'Quay 3', 'street part');
  const op = parse('page\n  purpose: notice\n  primary: {opening}\n');
  assertEq(checkStory(op, { ...BRAND, places: [HARBOUR] }, 's.story'), ['s.story: page 1: variable "{opening}" needs an opening: in place "harbour"'], 'opening');
  assertEq(checkStory(op, { ...BRAND, places: [{ ...HARBOUR, opening: '2026-11-28' }] }, 's.story'), [], 'opening given');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {opening-day}\n'), 'unknown variable "{opening-day}"');
});

test('{hours} counts as its lines for the place', () => {
  // Quay: up to two ranges a day, the longest "Lunch, " + 17
  const s = parse('page\n  purpose: notice\n  detail: {hours}\n');
  assertEq(checkStory(s, { ...BRAND, places: [QUAY] }, 's.story'), ['s.story: page 1: slot "detail" is 24 characters long, maxLength is 12', 's.story: page 1: slot "detail" is 24 characters long, maxLength is 12'], 'two lines, each too long');
  const p = parse('page\n  purpose: notice\n  primary: {place}\n');
  assertEq(checkStory(p, { ...BRAND, places: [{ ...HARBOUR, name: 'The Harbour Café on the Quay' }] }, 's.story'), ['s.story: page 1: slot "primary" is 28 characters long, maxLength is 20'], 'name length');
});

test('{hours NAME} shows a set of special days', () => {
  const xmas = { ...QUAY, specialHours: [{ name: 'christmas', days: [
    { from: '2026-12-24', to: '2026-12-24', ranges: [{ from: '08:00', to: '12:00' }] },
    { from: '2026-12-25', to: '2026-12-26', ranges: [] },
  ] }] };
  const s = parse('page\n  purpose: notice\n  detail: {hours christmas}\n');
  // "Thu 30. Sep " + 17, and "Thu 30. Sep – Sat 30. Sep " + "geschlossen"
  assertEq(checkStory(s, { ...BRAND, places: [xmas] }, 's.story'), ['s.story: page 1: slot "detail" is 29 characters long, maxLength is 12', 's.story: page 1: slot "detail" is 37 characters long, maxLength is 12'], 'one line per line of the set');
  assertEq(checkStory(s, { ...BRAND, places: [QUAY] }, 's.story'), ['s.story: page 1: variable "{hours christmas}" needs an "hours christmas" block in place "quay"'], 'needs the set');
  // A special day with more ranges than any weekday makes {hours} longer
  const long = { ...HARBOUR, hours: { mon: [{ from: '08:00', to: '18:00' }] }, specialHours: [{ name: 'fair', days: [{ from: '2026-09-05', to: '2026-09-05', ranges: [{ from: '08:00', to: '12:00' }, { from: '14:00', to: '18:00' }, { from: '20:00', to: '23:00' }] }] }] };
  assertEq(checkStory(parse('page\n  purpose: notice\n  detail: {hours}\n'), { ...BRAND, places: [long] }, 's.story').slice(0, 1), ['s.story: page 1: slot "detail" has 3 items, maxItems is 2'], '{hours} counts the special days');
});

test('{new-week-hours} and {new-hours-from} announce the next regular week', () => {
  const s = parse('page\n  purpose: notice\n  primary: From {new-hours-from short}\n  detail: {new-week-hours}\n');
  assertEq(checkStory(s, { ...BRAND, places: [QUAY] }, 's.story'), ['s.story: page 1: variable "{new-hours-from short}" needs an "hours from" block in place "quay"', 's.story: page 1: variable "{new-week-hours}" needs an "hours from" block in place "quay"'], 'need the block');
  const next = { ...QUAY, hoursFrom: [{ from: '2027-03-02', hours: { tue: [{ from: '10:00', to: '12:00' }], thu: [{ from: '10:00', to: '12:00' }] } }] };
  // Two lines, each "Mon–Fri " + 17
  assertEq(checkStory(s, { ...BRAND, places: [next] }, 's.story'), ['s.story: page 1: slot "detail" is 25 characters long, maxLength is 12', 's.story: page 1: slot "detail" is 25 characters long, maxLength is 12'], 'counts the new week');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {new-week-hours short}\n'), '{new-week-hours} has no short form');
});

test('{week-hours} counts as one line per group of days', () => {
  // Quay: Thursday only, two ranges: "Mon–Fri " + 2 × 17 + ", "
  const s = parse('page\n  purpose: notice\n  detail: {week-hours}\n');
  assertEq(checkStory(s, { ...BRAND, places: [QUAY] }, 's.story'), ['s.story: page 1: slot "detail" is 44 characters long, maxLength is 12'], 'one line');
  assertEq(checkStory(s, { ...BRAND, places: [HARBOUR] }, 's.story'), ['s.story: page 1: variable "{week-hours}" needs an hours block in place "harbour"'], 'needs hours');
  // A later week of three short lines does not hide the one long line of the week before it
  const weeks = { ...QUAY, hoursFrom: [{ from: '2027-03-02', hours: { tue: [{ from: '10:00', to: '12:00' }], thu: [{ from: '11:00', to: '12:00' }], sat: [{ from: '12:00', to: '13:00' }] } }] };
  assertEq(checkStory(s, { ...BRAND, places: [weeks] }, 's.story'), ['s.story: page 1: slot "detail" has 3 items, maxItems is 2', ...Array(3).fill('s.story: page 1: slot "detail" is 44 characters long, maxLength is 12')], 'most lines and longest line of any week');
});

const FENSTER = parseGroupFile('id: fenster\nname: Fenster\nrole: Band on the label\nsince: 2021\nwhere: Leipzig\nmembers: lena\n\nquote\n  No festivals that don\'t pay the opening act.\n', 'fenster.group');
const DRAX = parseGroupFile('id: drax-mill\nname: Drax mill\nrole: The mill\n', 'drax-mill.group');
const LENA = parsePersonFile('id: lena\nname: Lena\nrole: Singer\ngroup: fenster\n', 'lena.person');
const ALBUM = parseWorkFile('id: nachtfahrt\ntitle: Nachtfahrt\nkind: album\nby: fenster, lena\non: 2026-11-20\nprice: from €15\n', 'nachtfahrt.work');
const LOAF = parseWorkFile('id: rye-loaf\ntitle: Rye loaf\nkind: bread\n', 'rye-loaf.work');
const GROUP_REQUIRED = parsePurposeFile('id: band\ncompositions: stack\ngroup: required\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 20\n\nexample\n  primary: Fenster\n', 'band.purpose');
const WORK_REQUIRED = parsePurposeFile('id: release\ncompositions: stack\nwork: required\n\nslot primary\n  label: Headline\n  typography: headline\n  maxLength: 20\n\nexample\n  primary: Out now\n', 'release.purpose');

console.log('\nstory groups and works:');

test('group: and work: name the story\'s or the page\'s group and work', () => {
  const s = parse('group: fenster\nwork: nachtfahrt\npage\n  purpose: notice\n\npage\n  purpose: notice\n  group: drax-mill\n  work: rye-loaf\n');
  assertEq([s.group, s.work], ['fenster', 'nachtfahrt'], 'story');
  assertEq(s.pages.map(p => [p.group, p.work]), [[undefined, undefined], ['drax-mill', 'rye-loaf']], 'pages');
  assertThrows(() => parse('group: Fenster\npage\n  purpose: notice\n'), 'invalid group');
  assertThrows(() => parse('page\n  purpose: notice\n  work: Rye Loaf\n'), 'invalid work');
  assertEq(checkStory(s, { ...BRAND, groups: [FENSTER, DRAX], works: [ALBUM, LOAF] }, 's.story'), [], 'all exist');
  assertEq(checkStory(s, { ...BRAND, groups: [FENSTER], works: [LOAF] }, 's.story'), ['s.story: work "nachtfahrt" does not exist', 's.story: page 2: group "drax-mill" does not exist'], 'unknown');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'not checked');
});

test('group variables need a group, or a person with one', () => {
  const s = parse('group: fenster\npage\n  purpose: notice\n  primary: {group} {where} {group-since} {group-years}\n');
  assertEq(checkStory(s, { ...BRAND, groups: [FENSTER] }, 's.story'), ['s.story: page 1: slot "primary" is 24 characters long, maxLength is 20'], 'Fenster + Leipzig + 2021 + 25');
  const d = parse('group: drax-mill\npage\n  purpose: notice\n  primary: {where} {group-since}\n');
  assertEq(checkStory(d, { ...BRAND, groups: [DRAX] }, 's.story'), [
    's.story: page 1: variable "{where}" needs where: in group "drax-mill"',
    's.story: page 1: variable "{group-since}" needs since: in group "drax-mill"',
  ], 'where and since missing');
  const p = parse('person: lena\npage\n  purpose: notice\n  primary: {group}\n');
  assertEq(checkStory(p, { ...BRAND, people: [LENA], groups: [FENSTER] }, 's.story'), [], 'the person\'s group');
  assertEq(checkStory(p, { ...BRAND, people: [LENA], groups: [] }, 's.story'), ['s.story: page 1: person "lena": group "fenster" does not exist'], 'the person\'s group is unknown');
  const n = parse('page\n  purpose: notice\n  primary: {group}\n');
  assertEq(checkStory(n, { ...BRAND, groups: [FENSTER] }, 's.story'), ['s.story: page 1: variable "{group}" needs a group: on the page or the story, or a person with a group'], 'no group');
});

test('item variables and background: {item}', () => {
  const COLOURS = parseWorkFile('id: colour-of-the-day\ntitle: Colour of the day\nkind: series\non: 2026-12-01\nitems:\n  #1F3A5F  Harbour Night\n    After dark.\n  #F2C14E  Mustard\n    Warm.\n', 'c.work');
  const WORDS = parseWorkFile('id: word-of-the-week\ntitle: Word of the week\nkind: series\non: 2026-01-05\nitems:\n  Fernweh  Far-sickness\n', 'w.work');
  const s = parse('work: colour-of-the-day\npage\n  purpose: notice\n  background: {item}\n  primary: {item-name}\n');
  assertEq(s.pages[0].background, '{item}', 'parsed');
  assertEq(checkStory(s, { ...BRAND, works: [COLOURS] }, 's.story'), [], 'fits');
  const w = parse('work: word-of-the-week\npage\n  purpose: notice\n  background: {item}\n  primary: {item} {item-note}\n');
  assertEq(checkStory(w, { ...BRAND, works: [WORDS] }, 's.story'), [
    's.story: page 1: background {item} needs colours, but item "Fernweh" of work "word-of-the-week" is not #RRGGBB',
    's.story: page 1: variable "{item-note}" needs a note on every item of work "word-of-the-week", "Fernweh" has none',
  ], 'words are no colours');
  const n = parse('work: rye-loaf\npage\n  purpose: notice\n  background: {item}\n  primary: {item}\n');
  assertEq(checkStory(n, { ...BRAND, works: [LOAF] }, 's.story'), [
    's.story: page 1: background {item} needs items: in work "rye-loaf"',
    's.story: page 1: variable "{item}" needs items: in work "rye-loaf"',
  ], 'no items');
  const none = parse('page\n  purpose: notice\n  background: {item}\n');
  assertEq(checkStory(none, { ...BRAND, works: [COLOURS] }, 's.story'), ['s.story: page 1: background {item} needs a work: on the page or the story'], 'no work');
  assertEq(parse('page\n  purpose: notice\n  background: #FFCC00\n').pages[0].background, '#FFCC00', 'a fixed hex');
});

test('background: NAME names a background of the .brand', () => {
  const s = parse('page\n  purpose: notice\n  theme: Dawn\n  background: dawn-drift\n');
  assertEq(s.pages[0].backgroundName, 'dawn-drift', 'parsed');
  assertEq(s.pages[0].background, undefined, 'not a ground');
  const brand = { ...BRAND, themes: ['Dawn', 'Dusk'], backgrounds: [{ id: 'dawn-drift', themes: ['Dawn'] }, { id: 'dots' }] };
  assertEq(checkStory(s, brand, 's.story'), [], 'fits');
  assertEq(checkStory(parse('page\n  purpose: notice\n  background: dots\n'), brand, 's.story'), [], 'a background without themes');
  assertEq(checkStory(parse('page\n  purpose: notice\n  background: dusk-mesh\n'), brand, 's.story'), ['s.story: page 1: background "dusk-mesh" does not exist'], 'unknown');
  assertEq(checkStory(parse('page\n  purpose: notice\n  theme: Dusk\n  background: dawn-drift\n'), brand, 's.story'), ['s.story: page 1: background "dawn-drift" does not lie under theme "Dusk"'], 'other theme');
  let err = '';
  try { parse('page\n  purpose: notice\n  background: Dawn Drift\n'); } catch (e) { err = (e as Error).message; }
  assertEq(err.includes('expected #RRGGBB, {item} or a background name'), true, 'invalid');
  assertThrows(() => parse('page\n  purpose: notice\n  background: {work}\n'), 'invalid background');
  assertThrows(() => parse('page\n  purpose: notice\n  background: #FFCC0\n'), 'invalid background');
});

test('background: a colour is a plain page, without a background block', () => {
  const s = parse('page\n  purpose: notice\n  theme: Dawn\n  background: #FFCC00\npage\n  purpose: notice\n  theme: Dawn\n');
  assertEq([s.pages[0].background, s.pages[0].backgroundName], ['#FFCC00', undefined], 'plain colour, no block');
  assertEq([s.pages[1].background, s.pages[1].backgroundName], [undefined, undefined], 'no key: the theme decides');
  const brand = { ...BRAND, themes: ['Dawn'], backgrounds: [{ id: 'dawn-drift', themes: ['Dawn'] }] };
  assertEq(checkStory(s, brand, 's.story'), [], 'a plain page under a theme with a gradient');
});

test('work variables need a work and what it has', () => {
  const s = parse('work: nachtfahrt\npage\n  purpose: notice\n  primary: {work} {kind} {by} {price}\n  detail:\n    {on} {days-until}\n');
  assertEq(checkStory(s, { ...BRAND, works: [ALBUM], groups: [FENSTER], people: [LENA] }, 's.story'), [
    's.story: page 1: slot "primary" is 42 characters long, maxLength is 20',
    's.story: page 1: slot "detail" is 17 characters long, maxLength is 12',
  ], 'Nachtfahrt + album + Fenster and Lena + from €15; 13 + 3');
  const l = parse('work: rye-loaf\npage\n  purpose: notice\n  primary: {by}\n  detail:\n    {price}\n    {time}\n');
  assertEq(checkStory(l, { ...BRAND, works: [LOAF], name: 'Krume' }, 's.story'), [
    's.story: page 1: variable "{price}" needs price: in work "rye-loaf"',
    's.story: page 1: variable "{time}" needs time: in work "rye-loaf"',
    's.story: page 1: slot "detail" is 17 characters long, maxLength is 12',
  ], 'without by: the brand\'s name (Krume fits); price and time missing, {time} at 17');
  const n = parse('page\n  purpose: notice\n  primary: {days-until}\n');
  assertEq(checkStory(n, { ...BRAND, works: [LOAF] }, 's.story'), ['s.story: page 1: variable "{days-until}" needs a work: on the page or the story'], 'no work');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {occasion}\n'), 'unknown variable "{occasion}"');
});

test('group: required and work: required', () => {
  const brand = { ...BRAND, purposes: [PURPOSE, GROUP_REQUIRED, WORK_REQUIRED], groups: [FENSTER, DRAX], works: [LOAF], people: [LENA] };
  assertEq(checkStory(parse('group: fenster\npage\n  purpose: band\n'), brand, 's.story'), [], 'a quote');
  assertEq(checkStory(parse('person: lena\npage\n  purpose: band\n'), brand, 's.story'), [], 'the person\'s group');
  assertEq(checkStory(parse('page\n  purpose: band\n'), brand, 's.story'), ['s.story: page 1: purpose "band" has group: required, but neither the page nor the story names a group'], 'no group');
  assertEq(checkStory(parse('page\n  purpose: band\n  group: drax-mill\n'), brand, 's.story'), ['s.story: page 1: group "drax-mill" has neither a quote nor a photo, and purpose "band" has group: required'], 'nothing to show');
  assertEq(checkStory(parse('work: rye-loaf\npage\n  purpose: release\n'), brand, 's.story'), [], 'a work');
  assertEq(checkStory(parse('page\n  purpose: release\n'), brand, 's.story'), ['s.story: page 1: purpose "release" has work: required, but neither the page nor the story names a work'], 'no work');
  assertEq(checkStory(parse('page\n  purpose: release\n'), { ...brand, works: undefined }, 's.story'), [], 'not checked');
});

test('prompt block: the brief that writes the open slots', () => {
  const s = parse('page\n  purpose: notice\n\nexample\n  page 1\n    primary: Open today\n\nprompt\n  Look at what the week brought.\n\n  # one line, {not a variable}\n  Write the headline.\n');
  assertEq(s.prompt, 'Look at what the week brought.\n# one line, {not a variable}\nWrite the headline.', 'lines as written');
  assertEq(checkStory(s, BRAND, 's.story'), [], 'primary and detail are open');
  assertEq(parse('page\n  purpose: notice\n').prompt, undefined, 'no prompt');
  const after = parse('prompt\n  Write it.\npage\n  purpose: notice\n  primary: Open\n');
  assertEq([after.prompt, after.pages[0].texts.primary], ['Write it.', 'Open'], 'a block after the prompt');
  const fixed = parse('page\n  purpose: notice\n  primary: Open\n  detail:\n    One\nprompt\n  Write it.\n');
  assertEq(checkStory(fixed, BRAND, 's.story'), ['s.story: prompt: no page has an open slot for it to write'], 'every slot fixed');
  const m = parse('page\n  purpose: notice\nprompt\n  model: small-one\n  Write it.\n  model: stays text\n');
  assertEq([m.promptModel, m.prompt], ['small-one', 'Write it.\nmodel: stays text'], 'model: as the first line');
  assertEq(s.promptModel, undefined, 'no model');
  assertThrows(() => parse('page\n  purpose: notice\nprompt\n  model: Big One\n  Write it.\n'), 'invalid model');
  assertThrows(() => parse('page\n  purpose: notice\nprompt\n  model: small-one\n'), '"prompt" has no text');
  assertThrows(() => parse('page\n  purpose: notice\nprompt\n'), '"prompt" has no text');
  assertThrows(() => parse('page\n  purpose: notice\nprompt\n  One.\nprompt\n  Two.\n'), 'duplicate "prompt"');
});

test('a page may fix a slot a purpose names itself', () => {
  const s = parse('page\n  purpose: notice\n  opening-hours: Mon to Fri\n');
  assertEq(s.pages[0].texts, { 'opening-hours': 'Mon to Fri' }, 'texts');
  assertThrows(() => parse('page\n  purpose: notice\n  Opening_Hours: x\n'), 'unknown key "Opening_Hours"');
});


test('items: an example page lists its items, their slots at 6 spaces', () => {
  const story = parseStoryFile(`id: board\nformat: board\n\npage\n  purpose: board\n\nexample\n  page 1\n    here: Market square\n    way\n      arrow: ←\n      destination: Harbour\n    way\n      arrow: →\n      destination:\n        Old\n        Museum\n`, 'board.story');
  assertEq(story.examples[0].pages[0].texts, { here: 'Market square' });
  assertEq(story.examples[0].pages[0].items, [
    { item: 'way', texts: { arrow: '←', destination: 'Harbour' } },
    { item: 'way', texts: { arrow: '→', destination: 'Old\nMuseum' } },
  ]);
  assertThrows(() => parseStoryFile(`id: b\nformat: b\n\npage\n  purpose: b\n\nexample\n  page 1\n    way\n        arrow: ←\n`, 'b.story'), 'unexpected indent in example');
});

test('items: an item names its own photo, which must exist', () => {
  const text = `id: board\nformat: board\n\npage\n  purpose: board\n\nexample\n  page 1\n    way\n      photo: quay\n      destination: Harbour\n    way\n      destination: Museum\n`;
  const story = parseStoryFile(text, 'board.story');
  assertEq(story.examples[0].pages[0].items, [{ item: 'way', texts: { destination: 'Harbour' }, photo: 'quay' }, { item: 'way', texts: { destination: 'Museum' } }]);
  const problems = (photos?: string[]) => checkStory(story, { ...BRAND, photos }, 'b.story').filter(p => p.includes('photo'));
  assertEq(problems(['other']), ['b.story: example 1, page 1, way 1: photo "quay" does not exist'], 'unknown');
  assertEq(problems(['quay']), [], 'known');
  assertThrows(() => parseStoryFile(text.replace('photo: quay', 'photo: quay, pier'), 'b.story'), 'names one photo');
});

console.log('\npages: of the format');

const PAPER = { ...BRAND, formats: ['paper'], formatPages: [{ id: 'paper', pages: { min: 4, max: 12, step: 4 } }] };
const pagesOf = (n: number, rest = '') => parseStoryFile('id: s\nformat: paper\n' + 'page\n  purpose: notice\n  primary: Fixed\n\n'.repeat(n) + rest, 's.story');

test('a page count the format takes passes', () => {
  assertEq(checkStory(pagesOf(4), PAPER, 's.story'), [], '4');
  assertEq(checkStory(pagesOf(8), PAPER, 's.story'), [], '8');
});

test('a count outside the range or between the steps is reported', () => {
  assertEq(checkStory(pagesOf(6), PAPER, 's.story'), ['s.story: 6 pages, format "paper" takes 4 to 12, in multiples of 4'], '6');
  assertEq(checkStory(pagesOf(16), PAPER, 's.story'), ['s.story: 16 pages, format "paper" takes 4 to 12, in multiples of 4'], '16');
});

test('a format without pages takes any count', () => {
  assertEq(checkStory(pagesOf(3), { ...PAPER, formatPages: [{ id: 'paper' }] }, 's.story'), [], '3');
});

test('a page list counts as each example fills it, MIN copies without one', () => {
  const list = 'page\n  purpose: notice\n  repeat: 1-5\n\n';
  assertEq(checkStory(pagesOf(3, list), PAPER, 's.story'), [], 'MIN fills 4');
  const filled = pagesOf(3, list + 'example\n  page 4\n    primary: One\n  page 4\n    primary: Two\n');
  assertEq(checkStory(filled, PAPER, 's.story'), ['s.story: example 1: 5 pages, format "paper" takes 4 to 12, in multiples of 4'], 'two copies');
});

console.log('\nspread: a page across two pages of the format');

const PLAIN = 'page\n  purpose: notice\n  primary: Fixed\n\n';
const SPREAD = 'page\n  purpose: notice\n  primary: Fixed\n  spread: true\n\n';
const spreadStory = (before: number, after: number, rest = '') => parseStoryFile('id: s\nformat: paper\n' + PLAIN.repeat(before) + SPREAD + PLAIN.repeat(after) + rest, 's.story');

test('spread: true is read; false and absent are none', () => {
  assertEq(spreadStory(3, 3).pages[3].spread, true, 'parsed');
  assertEq('spread' in spreadStory(3, 3).pages[0], false, 'absent');
  assertEq('spread' in parse('page\n  purpose: notice\n  spread: false\n').pages[0], false, 'false');
  assertThrows(() => parse('page\n  purpose: notice\n  spread: yes\n'), 'invalid spread "yes"');
});

test('a spread is no page list, and neither continues nor is continued', () => {
  assertThrows(() => parse('page\n  purpose: notice\n  repeat: 1-3\n  spread: true\n'), 'is no spread');
  assertThrows(() => parse('page\n  purpose: notice\n\npage\n  continues: true\n  spread: true\n'), 'neither continues');
  assertThrows(() => parse('page\n  purpose: notice\n  spread: true\n\npage\n  continues: true\n'), 'neither continues');
});

test('a spread counts two pages', () => {
  assertEq(checkStory(spreadStory(3, 3), PAPER, 's.story'), [], '7 story pages are 8');
  assertEq(checkStory(spreadStory(2, 2), PAPER, 's.story'), [
    's.story: 6 pages, format "paper" takes 4 to 12, in multiples of 4',
    's.story: page 3: spread: true lies on the two middle pages, which face each other only where the story\'s page count is a multiple of 4; it has 6',
  ], '6');
});

test('a spread anywhere but in the middle is reported', () => {
  assertEq(checkStory(spreadStory(1, 5), PAPER, 's.story'), ['s.story: page 2: spread: true lies on the two middle pages: of 8 pages, 4 and 5; this one lies on 2 and 3'], 'early');
  assertEq(checkStory(spreadStory(1, 1), PAPER, 's.story'), [], 'the middle of four pages');
  const two = parseStoryFile('id: s\nformat: paper\n' + PLAIN.repeat(1) + SPREAD + SPREAD + PLAIN.repeat(1), 's.story');
  assertEq(checkStory(two, { ...PAPER, formatPages: [{ id: 'paper' }] }, 's.story').length, 2, 'two spreads: neither is the middle');
});

test('with a page list the middle is checked for each count it starts with', () => {
  const list = 'page\n  purpose: notice\n  repeat: 1-5\n\n';
  const story = parseStoryFile('id: s\nformat: paper\n' + list + SPREAD + PLAIN + 'example\n  page 1\n    primary: One\n\nexample\n  page 1\n    primary: One\n  page 1\n    primary: Two\n  page 1\n    primary: Three\n', 's.story');
  assertEq(checkStory(story, { ...PAPER, formatPages: [{ id: 'paper' }] }, 's.story'), ['s.story: example 2: page 2: spread: true lies on the two middle pages, which face each other only where the story\'s page count is a multiple of 4; it has 6'], 'only the longer one');
});

test('photo KEY: the photos of a page\'s elements, with a crop\'s focus and zoom', () => {
  const s = parse('page\n  purpose: notice\n  photo large: one\n  photo small: two focus 40% 62.5% zoom 120%\n\nexample\n  page 1\n    photo large: two focus 10% 90%\n');
  assertEq(s.pages[0].placedPhotos, { large: { photo: 'one' }, small: { photo: 'two', focus: [40, 62.5], zoom: 120 } });
  assertEq(s.examples[0].pages[0].placedPhotos, { large: { photo: 'two', focus: [10, 90] } });
  assertThrows(() => parse('page\n  purpose: notice\n  photo a: one\n  photo a: two\n'), 'duplicate "photo a"');
  assertThrows(() => parse('page\n  purpose: notice\n  photo a: one focus 40%\n'), 'invalid photo a');
  assertThrows(() => parse('page\n  purpose: notice\n  photo a: one focus 40% 120%\n'), 'a point of the photo');
  assertThrows(() => parse('page\n  purpose: notice\n  photo a: one focus 40% 40% zoom 80%\n'), 'zoom is at least 100%');
});

test('a marked part of a text: its parts, and the text without the signs', () => {
  assertEq(markedText('We roast and sell very, ==very== good\nbread'), { before: 'We roast and sell very,', mark: 'very', after: 'good\nbread' });
  assertEq(markedText('==Bread== daily'), { before: '', mark: 'Bread', after: 'daily' });
  assertEq([markedText('a == b == c'), unmarkedText('a == b == c'), markCount('==a== and ==b c==')], [undefined, 'a == b == c', 2]);
  assertEq(unmarkedText('Our ==bread==.'), 'Our bread.');
});

// ── The document ────────────────────────────────────────────────────────────

const PAPER_STORY = parseStoryFile(`id: paper
format: 9:16
story issue: Issue 3

page
  purpose: notice
  primary: {contents secondary}

page
  purpose: notice
  secondary: Where it ==began==

page
  purpose: notice
  spread: true
  primary: {story issue}, page {folio}

page
  purpose: notice
  secondary:
    Come
    by

example
  page 3
    secondary: The range
`, 'paper.story');

test('document: page numbers count a spread two, pages face in pairs', () => {
  assertEq(storyFolios(PAPER_STORY), [1, 2, 3, 5]);
  assertEq([0, 1, 2, 3].map(i => facingPage(PAPER_STORY, i)), [undefined, undefined, undefined, undefined]);
  const four = { pages: [1, 2, 3, 4].map(() => ({ purpose: 'notice', texts: {} })) };
  assertEq([0, 1, 2, 3].map(i => facingPage(four, i)), [undefined, 2, 1, undefined]);
});

test('document: folio, story lines and a contents list from the pages', () => {
  assertEq(PAPER_STORY.values, { issue: 'Issue 3' });
  assertEq(resolveDocumentVariables(PAPER_STORY.pages[0].texts.primary!, PAPER_STORY, 0), '**2**\u2002Where it began\n**3**\u2002The range\n**5**\u2002Come by');
  assertEq(resolveDocumentVariables(PAPER_STORY.pages[2].texts.primary!, PAPER_STORY, 2), 'Issue 3, page 3');
  assertEq(resolveDocumentVariables('{folio} {date}', PAPER_STORY, 2, { folio: 4 }), '4 {date}');
});

test('document: the pages of a section are one line of a contents list, at the first', () => {
  const story = parseStoryFile(`${HEAD}page\n  purpose: notice\n  primary: {contents secondary}\n\npage\n  purpose: notice\n  secondary: Bread\n\npage\n  purpose: notice\n  section: loaves\n  secondary: Rye\n\npage\n  purpose: notice\n  section: loaves\n  secondary: Spelt\n\npage\n  purpose: notice\n  secondary: Come by\n`, 's.story');
  assertEq(story.pages.map(p => p.section), [undefined, undefined, 'loaves', 'loaves', undefined]);
  assertEq(resolveDocumentVariables(story.pages[0].texts.primary!, story, 0), '**2**\u2002Bread\n**3**\u2002Rye\n**5**\u2002Come by');
  assertThrows(() => parseStoryFile(`${HEAD}page\n  purpose: notice\n  section: Loaves\n`, 's.story'), 'invalid section');
});

test('document: what a story cannot answer', () => {
  const problems = (text: string, head = '') => checkStory(parseStoryFile(`${HEAD}${head}page\n  purpose: notice\n  primary: ${text}\n`, 's.story'), BRAND, 's.story');
  assertEq(problems('{story issue}', 'story issue: 3\n'), []);
  assertEq(problems('{story issue}'), ['s.story: page 1: {story issue} needs a "story issue:" line in the story']);
  assertEq(problems('{contents title}'), ['s.story: page 1: {contents title}: no page writes "title"']);
  assertThrows(() => parseStoryFile(`${HEAD}page\n  purpose: notice\n  primary: {contents}\n`, 's.story'), 'needs the slot');
  assertThrows(() => parseStoryFile(`${HEAD}story issue: {date}\npage\n  purpose: notice\n`, 's.story'), 'takes no variables');
});

test('page place: a page speaks for its own place', () => {
  const story = parseStoryFile(`${HEAD}place: harbour\npage\n  purpose: notice\n  primary: {address}\npage\n  purpose: notice\n  place: mill\n  primary: {street}\n`, 's.story');
  assertEq(story.pages.map(p => p.place), [undefined, 'mill']);
  const places: ParsedPlace[] = [{ id: 'harbour', name: 'Harbour', context: '', address: '1 Quay, Port' }, { id: 'mill', name: 'Mill', context: '' }] as ParsedPlace[];
  assertEq(checkStory(story, { ...BRAND, places }, 's.story'), ['s.story: page 2: variable "{street}" needs an address: in place "mill"']);
  assertEq(checkStory(story, { ...BRAND, places: [places[0]] }, 's.story'), ['s.story: page 2: place "mill" does not exist']);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
