/**
 * Tests for .story files: pages, open/fixed/variable slots, examples, cross-file checks.
 *
 * Run: npm test
 */

import { parseStoryFile, checkStory, storyPlace, variablePlace, storyTextVariables, parseStoryVariable } from '../parser/storyParser';
import { addressStreet, parsePlaceFile, type ParsedPlace } from '../parser/placeParser';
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
  assertThrows(() => parse('page\n  purpose: notice\n  body: x\n'), 'unknown key "body"');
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
  const s = parse('page\n  purpose: notice\n  primary: {weekday short}, {date short}, {place short}, {opening short}, {on short}\n');
  assertEq(s.pages[0].texts.primary, '{weekday short}, {date short}, {place short}, {opening short}, {on short}', 'texts');
  assertEq(storyTextVariables('{weekday short}, {date}'), ['weekday short', 'date'], 'names with their second word');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {weather short}\n'), '"{weather short}": {weather} has no short form ({weekday short}, {date short}, {place short}, {opening short}, {new-hours-from short}, {on short})');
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
  // The regular days between two lines are a line: "Thu 30. Sep – Sat 30. Sep " + "regulär geöffnet"
  const gap = { ...xmas, hours: { mon: [{ from: '08:00', to: '18:00' }] }, specialHours: [{ name: 'christmas', days: [...xmas.specialHours[0].days, { from: '2026-12-31', to: '2026-12-31', ranges: [] }] }] };
  const withGap = checkStory(s, { ...BRAND, places: [gap] }, 's.story');
  assertEq([withGap.some(p => p.includes('has 4 items')), withGap.some(p => p.includes('is 42 characters long'))], [true, true], 'the regular days count');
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

console.log('\nseveral places:');

const CAFE: ParsedPlace = parsePlaceFile(`id: harbour
name: Harbour Café
short: Harbour
address: Quay 3, Harbour Town
latitude: 54.32
longitude: 10.14
opening: 2026-11-28

hours
  mon-fri: 08:00-18:00

hours christmas
  2026-12-24: 10:00-14:00
  2026-12-25..2026-12-26: closed
`, 'harbour.place');
const MILL: ParsedPlace = parsePlaceFile(`id: mill
name: The Old Mill

hours
  sat: 10:00-16:00

hours christmas
  2026-12-31: closed
`, 'mill.place');
const BOTH = [CAFE, MILL];
const WIDE = parsePurposeFile(`id: wide
compositions: stack

slot primary
  label: Headline
  typography: headline
  maxLength: 200

slot detail
  label: Days
  typography: body
  maxLength: 60
  type: list
    maxItems: 12
    labels: beside
    divider: rows

example
  primary: Open
  detail:
    Today: open
`, 'wide.purpose');
const TWO = { ...BRAND, purposes: [PURPOSE, WIDE], places: BOTH };
const days = (place: string, text: string, maxLength = 60, extra = '') => {
  const s = parse(`${place}page\n  purpose: wide\n  detail:\n    ${text.split('\n').join('\n    ')}\n${extra}`);
  const purpose = { ...WIDE, slots: WIDE.slots.map(slot => (slot.id === 'detail' ? { ...slot, maxLength } : slot)) };
  return checkStory(s, { ...TWO, purposes: [purpose] }, 's.story');
};

test('place: takes one id or a list', () => {
  const one = parse('place: harbour\npage\n  purpose: notice\n');
  assertEq([one.place, one.places], ['harbour', ['harbour']], 'one');
  const two = parse('place: harbour, mill\npage\n  purpose: notice\n');
  assertEq([two.place, two.places], [undefined, ['harbour', 'mill']], 'two');
  assertEq([storyPlace(one, BOTH)?.id, storyPlace(two, BOTH), storyPlace(two, [CAFE])], ['harbour', undefined, undefined], 'storyPlace');
  assertEq(parse('page\n  purpose: notice\n').places, undefined, 'none');
  assertThrows(() => parse('place: harbour, Mill\npage\n  purpose: notice\n'), 'invalid place "Mill"');
  assertThrows(() => parse('place: harbour,\npage\n  purpose: notice\n'), 'invalid place ""');
  assertThrows(() => parse('place: mill, mill\npage\n  purpose: notice\n'), 'named twice');
  assertEq(checkStory(parse('place: harbour, pier\npage\n  purpose: notice\n'), TWO, 's.story'), ['s.story: place "pier" does not exist'], 'unknown in the list');
});

test('a variable names its place with "of"', () => {
  const s = parse('place: harbour, mill\npage\n  purpose: wide\n  primary: {place of harbour} {place short of harbour} {week-hours of mill} {hours christmas of harbour} {hours christmas short of mill} {opening short of harbour} {opens of mill}\n');
  assertEq(checkStory(s, TWO, 's.story'), [], 'all fill');
  assertEq(storyTextVariables(s.pages[0].texts.primary!)[4], 'hours christmas short of mill', 'as written');
  assertEq(parseStoryVariable('hours christmas short of mill'), { key: 'hours', short: true, of: 'mill', name: 'christmas' }, 'taken apart');
  assertEq(parseStoryVariable('hours short'), { key: 'hours', short: false, name: 'short' }, 'the set named short');
  assertEq([variablePlace('hours of mill', s, BOTH)?.id, variablePlace('hours', s, BOTH), variablePlace('sunrise', s, BOTH), variablePlace('hours of mill', parse('place: harbour\npage\n  purpose: notice\n'), BOTH), variablePlace('hours of mill', null, BOTH)?.id], ['mill', undefined, undefined, undefined, 'mill'], 'variablePlace');
});

test('"of" must name a place of the story, and with several places it is needed', () => {
  const at = (head: string, text: string) => checkStory(parse(`${head}page\n  purpose: wide\n  primary: ${text}\n`), TWO, 's.story');
  assertEq(at('place: harbour\n', '{hours of mill}'), [`s.story: page 1: variable "{hours of mill}": the story's "place:" doesn't name "mill"`], 'not named');
  assertEq(at('', '{place of mill}'), [`s.story: page 1: variable "{place of mill}": the story's "place:" doesn't name "mill"`], 'no place:');
  assertEq(at('place: harbour\n', '{hours of harbour} {place}'), [], 'one named place');
  assertEq(at('place: harbour, mill\n', '{hours}'), ['s.story: page 1: variable "{hours}": say which place: {hours of harbour}'], 'which');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {date of harbour}\n'), 'only a place variable takes "of"');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {sunrise of harbour}\n'), 'only a place variable takes "of"');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {weather of harbour}\n'), 'only a place variable takes "of"');
  assertEq(storyTextVariables('{a cup of tea} {Tea} {hours christmas of harbour}'), ['hours christmas of harbour'], 'other braces stay text');
});

test('with several places sky and weather use the brand location', () => {
  const s = parse('place: harbour, mill\npage\n  purpose: wide\n  primary: {sunrise}\n');
  assertEq(checkStory(s, { ...TWO, location: false }, 's.story'), ['s.story: page 1: variable "{sunrise}" needs a location block in the .brand'], 'no location');
  assertEq(checkStory(s, { ...TWO, location: true }, 's.story'), [], 'location');
});

test('{place short} shows short: and needs it', () => {
  const s = parse('place: harbour, mill\npage\n  purpose: notice\n  primary: {place short of mill}\n');
  assertEq(checkStory(s, TWO, 's.story'), ['s.story: page 1: variable "{place short of mill}" needs a short: in place "mill"'], 'missing');
  const long = parse('place: harbour\npage\n  purpose: notice\n  primary: {place short} {place short} {place short}\n');
  assertEq(checkStory(long, TWO, 's.story'), ['s.story: page 1: slot "primary" is 23 characters long, maxLength is 20'], 'length of short:');
});

test('{hours NAME short} counts its date part at 8 or 17, plus the times', () => {
  const s = parse('place: harbour\npage\n  purpose: notice\n  detail: {hours christmas short}\n');
  // "31.12.26 " + 17, and "31.12.26–31.12.27 " + "geschlossen"
  assertEq(checkStory(s, TWO, 's.story'), ['s.story: page 1: slot "detail" is 26 characters long, maxLength is 12', 's.story: page 1: slot "detail" is 29 characters long, maxLength is 12'], 'lengths');
  assertThrows(() => parse('page\n  purpose: notice\n  primary: {hours christmas long}\n'), 'after the name of a set comes only "short"');
});

test('labels: beside takes days as label and times as value', () => {
  assertEq(days('place: harbour\n', '{hours christmas}'), [], 'set');
  assertEq(days('place: harbour, mill\n', '{hours christmas short of harbour}\n{week-hours of mill}\nRing: the bell'), [], 'mixed');
  // One character more than in another slot, for the colon
  assertEq(days('place: harbour\n', '{hours christmas}', 37), ['s.story: page 1: slot "detail" is 38 characters long, maxLength is 37'], 'colon counted');
  assertEq(days('place: harbour\n', '{week-hours}', 25), ['s.story: page 1: slot "detail" is 26 characters long, maxLength is 25'], 'week');
  for (const text of ['{hours}', '{place}', 'Open all week', '{hours christmas} only']) {
    const problems = days('place: harbour\n', text);
    if (!problems.some(p => p.includes('every item needs a label'))) throw new Error(`${text}: ${JSON.stringify(problems)}`);
  }
  assertEq(days('place: harbour\n', 'Today: {hours}'), [], 'written label');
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

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
