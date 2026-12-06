/**
 * Tests for .format files: categories and post.
 *
 * Run: npm test
 */

import { parseFormatFile, formatEdges } from '../parser/formatParser';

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

const printed = (extra: string, category = 'print') => parseFormatFile(`id: sheet\nlabel: Sheet\nsublabel: Print\ncategory: ${category}\n\nsize: 200mm 300mm\ngrid: 10 6\n${extra}`, 'sheet.format');

test('a line grid: fields and margin counted in lines', () => {
  const b = printed('baseline: 12pt\nfields: 5l 2l\n').baseline!;
  assertEq([Math.round(b.lineMm * 1000) / 1000, b.field, b.gap, Math.round(b.marginMm * 100) / 100], [4.233, 5, 2, 6.07], 'baseline');
  assertEq(printed('').baseline, undefined, 'none');
});

test('a line grid: errors', () => {
  assertThrows(() => printed('baseline: 12pt\n'), 'needs both');
  assertThrows(() => printed('fields: 5l 2l\n'), 'needs both');
  assertThrows(() => printed('baseline: 12\nfields: 5l 2l\n'), 'in pt or mm');
  assertThrows(() => printed('baseline: 12pt\nfields: 5 2\n'), 'in lines');
  assertThrows(() => printed('baseline: 12pt\nfields: 8l 2l\n'), 'more than the page');
  assertThrows(() => printed('baseline: 12pt\nfields: 5l 2l\n', 'instagram'), 'for a print format');
});

const format = (category: string) =>
  `id: 1.91:1\nlabel: 1.91:1\nsublabel: Feed Landscape\ncategory: ${category}\n\nsize: 1200 630\ngrid: 3 6\n`;

test('facebook is a category with px dimensions', () => {
  const f = parseFormatFile(format('facebook'), 'f.format');
  assertEq(f.category, 'facebook', 'category');
  assertEq([f.widthPx, f.heightPx], [1200, 630], 'size');
});

test('presentation is a category with px dimensions, not posted', () => {
  const f = parseFormatFile('id: 16:9\nlabel: 16:9\nsublabel: Presentation\ncategory: presentation\n\nsize: 1920 1080\ngrid: 4 6\n', 'p.format');
  assertEq(f.category, 'presentation', 'category');
  assertEq([f.widthPx, f.heightPx], [1920, 1080], 'size');
  assertEq(f.post, undefined, 'post');
  assertEq(f.dpi, undefined, 'dpi');
});

test('digital-signage is a category with px dimensions, not posted', () => {
  const f = parseFormatFile('id: screen\nlabel: Full HD\nsublabel: Digital Signage\ncategory: digital-signage\n\nsize: 1920 1080\ngrid: 4 12\ncomfort: 40\n', 's.format');
  assertEq(f.category, 'digital-signage', 'category');
  assertEq([f.widthPx, f.heightPx], [1920, 1080], 'size');
  assertEq(f.post, undefined, 'post');
  assertEq(f.dpi, undefined, 'dpi');
});

test('an unknown category is refused', () => {
  assertThrows(() => parseFormatFile(format('tiktok'), 'f.format'), 'category must be');
});

test('post is feed, story or reel, absent when not set', () => {
  assertEq(parseFormatFile(format('instagram') + 'post: reel\n', 'f.format').post, 'reel', 'reel');
  assertEq(parseFormatFile(format('facebook') + 'post: story\n', 'f.format').post, 'story', 'story');
  assertEq(parseFormatFile(format('instagram') + 'post: feed\n', 'f.format').post, 'feed', 'feed');
  assertEq(parseFormatFile(format('facebook'), 'f.format').post, undefined, 'absent');
});

test('an unknown post value is refused', () => {
  assertThrows(() => parseFormatFile(format('instagram') + 'post: carousel\n', 'f.format'), 'post must be');
});

console.log('\ninline comments:');

test('values keep their meaning when a comment follows', () => {
  const f = parseFormatFile('id: 4:5   # the feed portrait\nlabel: 4:5\nsublabel: Feed Portrait\ncategory: instagram # platform\npost: feed\nsize: 1080 1350  # px\ngrid: 5 4           # 5 rows × 4 columns\ncrop: 0 34 0 34     # profile grid\ncomfort: 40 # margin\npurposes: daily-bread, seasonal-special   # editorially valid here\n', 'x.format');
  assertEq(f.id, '4:5', 'id');
  assertEq(f.category, 'instagram', 'category');
  assertEq(f.grid, { rows: 5, cols: 4 }, 'grid');
  assertEq(f.purposes, ['daily-bread', 'seasonal-special'], 'purposes');
});

console.log('\npages:');

test('pages is a range, with a step', () => {
  assertEq(parseFormatFile(format('print') + 'pages: 4-64 by 4\n', 'f.format').pages, { min: 4, max: 64, step: 4 }, 'by 4');
  assertEq(parseFormatFile(format('print') + 'pages: 1-8\n', 'f.format').pages, { min: 1, max: 8, step: 1 }, 'no step');
  assertEq(parseFormatFile(format('print'), 'f.format').pages, undefined, 'absent');
});

test('a malformed pages range is refused', () => {
  assertThrows(() => parseFormatFile(format('print') + 'pages: 8\n', 'f.format'), 'pages must be');
  assertThrows(() => parseFormatFile(format('print') + 'pages: 8-4\n', 'f.format'), 'MIN ≤ MAX');
  assertThrows(() => parseFormatFile(format('print') + 'pages: 4-62 by 4\n', 'f.format'), 'multiples of STEP');
  assertThrows(() => parseFormatFile(format('instagram') + 'pages: 1-4\n', 'f.format'), 'print format');
});

console.log('\ntype edges, print area, fold:');

const edged = (extra: string) => parseFormatFile('id: x\nlabel: X\nsublabel: X\ncategory: print\nsize: 289mm 380mm\ngrid: 12 12\nbaseline: 12pt\nfields: 6l 1l\n' + extra, 'x.format');
const r2 = (n: number) => Math.round(n * 100) / 100;

test('fields run from a cap line to a baseline, the gutter is the gap between two fields', () => {
  const b = edged('edges: cap 2.346mm\n').baseline!;
  assertEq([r2(b.marginMm), r2(b.gutterMm!)], [15.26, 6.12], 'margin and gutter');
  const e = formatEdges(edged('edges: cap 2.346mm\n'));
  assertEq([r2(e.fields[0].top), r2(e.fields[0].foot - e.fields[0].top), r2(e.fields[1].top - e.fields[0].foot)], [15.26, 23.51, 6.12], 'fields');
  assertEq([r2(e.columns[0].left), r2(e.columns[11].right), r2(e.columns[1].left - e.columns[0].right)], [15.26, 273.74, 6.12], 'columns');
  assertEq([e.lines.length, r2(e.lines[0]), r2(e.lines[82]), r2(e.fields[11].foot)], [83, 17.61, 364.74, 364.74], 'lines');
});

test('the print area stays off the trim, not off the fold', () => {
  const f = edged('edges: cap 2.346mm\nprint-area: 15mm\nfold: inside\n');
  assertEq(formatEdges(f, { page: 1 }).printArea, { left: 0, top: 15, right: 274, bottom: 365 }, 'a right page');
  assertEq(formatEdges(f, { page: 2 }).printArea, { left: 15, top: 15, right: 289, bottom: 365 }, 'a left page');
  const s = formatEdges(f, { spread: true });
  assertEq([s.fold, s.printArea, s.columns.length, r2(s.columns[12].left)], [289, { left: 15, top: 15, right: 563, bottom: 365 }, 24, 304.26], 'a spread');
});

test('a format names where its guidelines come from', () => {
  const src = 'source-name: Newspaper Club\nsource: https://example.com/a#b\nsource-date: 2026-12-06\nsource-note: No bleed, 4 to 64 pages\n';
  assertEq(printed(src).source, { name: 'Newspaper Club', url: 'https://example.com/a#b', date: '2026-12-06', note: 'No bleed, 4 to 64 pages' }, 'source');
  assertEq(printed('').source, undefined, 'no source');
  assertThrows(() => printed('source: https://example.com\n'), 'source-date');
  assertThrows(() => printed('source-date: 2026-12-06\n'), 'source');
  assertThrows(() => printed('source: example.com\nsource-date: 2026-12-06\n'), 'address');
  assertThrows(() => printed('source: https://example.com\nsource-date: 6.12.2026\n'), 'YYYY-MM-DD');
});

test('type edges, print area and fold are refused where they can\'t hold', () => {
  assertThrows(() => printed('edges: cap 2mm\n'), 'need a line grid');
  assertThrows(() => edged('edges: 2mm\n'), 'cap HEIGHT');
  assertThrows(() => edged('edges: cap 5mm\n'), 'don\'t fit a line');
  assertThrows(() => edged('edges: cap 2.346mm\nprint-area: 16mm\n'), 'stay blank');
  assertThrows(() => parseFormatFile(format('instagram') + 'print-area: 5mm\n', 'f.format'), 'for a print format');
  assertThrows(() => edged('fold: outside\n'), 'fold must be');
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
