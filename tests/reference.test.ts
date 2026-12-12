/**
 * The language reference (SPEC.md) lists what the parsers read.
 *
 * Run: npm test
 */

import { readFileSync } from 'node:fs';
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

const read = (...path: string[]) => readFileSync(join(__dirname, '..', ...path), 'utf8');
const spec = read('SPEC.md');
/** The text from a heading up to the next one of the same or a higher level. */
const section = (heading: string, after = 0): string => {
  const start = spec.indexOf(`\n${heading}\n`, after);
  if (start < 0) throw new Error(`no heading "${heading}"`);
  const level = heading.match(/^#+/)![0].length;
  const rest = spec.slice(start + heading.length + 2);
  const end = rest.search(new RegExp(`^#{1,${level}} `, 'm'));
  return end < 0 ? rest : rest.slice(0, end);
};
const layer = (heading: string) => spec.indexOf(`\n${heading}`);
const missing = (keys: string[], table: string, row: (key: string) => string) => {
  const gone = keys.filter(k => !table.includes(row(k)));
  if (gone.length) throw new Error(`not in the reference: ${gone.join(', ')}`);
};

console.log('\nlanguage reference:');

test('every asset block the .brand parser reads is a key of the .brand', () => {
  const kinds = read('parser', 'brandParser.ts').match(/const assetMatch = raw\.match\(\/\^\(([a-z|]+)\)/)![1].split('|');
  missing(kinds, section('### Top-Level Keys', layer('## Layer 2')), k => `| \`${k} NAME\` |`);
});

test('every top-level key the .purpose parser reads is in its key table', () => {
  const keys = [...read('parser', 'purposeParser.ts').matchAll(/if \(line\.startsWith\('([a-zA-Z-]+):'\)/g)].map(m => m[1]);
  // `icon:` is the deprecated spelling of `defaultIcon:`; `audience:` and `pillars:` are keys inside `scope`
  missing(keys.filter(k => !['icon', 'audience', 'pillars'].includes(k)), section('### Top-Level Keys', layer('## Layer 4')), k => `| \`${k}:\` |`);
});

test('the slot modifiers of a flow item are listed with it', () => {
  missing(['columns:N', 'gap:TOKEN'], spec, k => `[${k}]`);
});

test('no version number in the title or at the end, where it would go stale', () => {
  const ends = [spec.split('\n')[0], spec.trimEnd().split('\n').at(-1)!];
  if (ends.some(line => /v\d+\.\d+/.test(line))) throw new Error(ends.join(' … '));
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
