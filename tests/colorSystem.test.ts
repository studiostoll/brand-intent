/**
 * Tests for pair themes, color-rules and color-families (v0.10.0).
 *
 * Run: npm test
 */

import { parseBrandFile, checkBrand } from '../parser/brandParser';
import { parseTimeFile } from '../parser/timeParser';
import {
  contrastRatio,
  toneClass,
  reachableFamilies,
  enumerateFamilyPairs,
  toneAnchorsFrom,
  familyIndexForDate,
  cycleMembers,
  DEFAULT_COLOR_RULES,
} from '../parser/colorSystem';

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

const HEADER = `id: test\nname: Test\nlanguage: en\nlocale: en-US\n`;

// ── Contrast + tone math ──────────────────────────────────────────────────────

console.log('\nContrast and tones:');

test('black on white is 21:1', () => {
  assertEq(contrastRatio('#000000', '#FFFFFF').toFixed(1), '21.0');
});

test('tone classes with default thresholds', () => {
  assertEq(toneClass('#F9FF9D'), 'light');
  assertEq(toneClass('#F4A14C'), 'mid');
  assertEq(toneClass('#2C3520'), 'dark');
});

// ── Pair themes ───────────────────────────────────────────────────────────────

console.log('\nPair themes:');

const PAIR_BRAND = `${HEADER}brand-colors
  gruen: #049A3B
  weiss: #FFFFFF
  schwarz: #1A1A1A

theme Gruen
  ground: $gruen
  figure: $weiss
  text:   $weiss

theme Override
  ground: $weiss
  figure: $gruen
  text:   $schwarz
  cta:    $schwarz
`;

test('pair theme derives all slots', () => {
  const out = parseBrandFile(PAIR_BRAND, 't.brand');
  const t = out.themes!.Gruen;
  assertEq(t.background, '#049A3B', 'background');
  assertEq(t['text-primary'], '#FFFFFF', 'text-primary');
  assertEq(t['text-secondary'], 'rgba(255, 255, 255, 0.85)', 'text-secondary');
  assertEq(t.logo, '#FFFFFF', 'logo');
  assertEq(t['sticker-fg'], '#049A3B', 'sticker-fg');
  assertEq(t['label-fg'], '#049A3B', 'label-fg');
  assertEq('ground' in t, false, 'pair keys removed from slots');
  assertEq(out.themePairs!.Gruen, { ground: '#049A3B', figure: '#FFFFFF', text: '#FFFFFF' }, 'themePairs');
});

test('explicit slot overrides derived value', () => {
  const t = parseBrandFile(PAIR_BRAND, 't.brand').themes!.Override;
  assertEq(t.cta, '#1A1A1A', 'cta');
  assertEq(t.logo, '#049A3B', 'logo');
});

test('text resolves to black/white when omitted and no neutral group', () => {
  const src = `${HEADER}brand-colors\n  gelb: #F6EA65\n  rot: #E32D39\ntheme Gelb\n  ground: $gelb\n  figure: $rot\n`;
  assertEq(parseBrandFile(src, 't.brand').themes!.Gelb['text-primary'], '#000000');
});

test('ground without figure is rejected', () => {
  const src = `${HEADER}brand-colors\n  a: #FFFFFF\ntheme X\n  ground: $a\n`;
  assertThrows(() => parseBrandFile(src, 't.brand'), /needs both "ground:" and "figure:"/, 'half pair');
});

test('pair color with alpha is rejected', () => {
  const src = `${HEADER}brand-colors\n  a: #FFFFFF\n  b: #000000\ntheme X\n  ground: $a 50%\n  figure: $b\n`;
  assertThrows(() => parseBrandFile(src, 't.brand'), /solid 6-digit color/, 'alpha ground');
});

// ── color-rules ───────────────────────────────────────────────────────────────

console.log('\ncolor-rules:');

test('parses rules', () => {
  const src = `${HEADER}brand-colors\n  a: #FFFFFF\ncolor-rules\n  text: 7\n  figure: 3\n  avoid: light+light, mid+mid\n  tones: 1.5, 5\n`;
  assertEq(parseBrandFile(src, 't.brand').colorRules, { text: 7, figure: 3, avoid: [['light', 'light'], ['mid', 'mid']], tones: [1.5, 5] });
});

test('rejects unknown tone in avoid', () => {
  const src = `${HEADER}brand-colors\n  a: #FFFFFF\ncolor-rules\n  avoid: light+bright\n`;
  assertThrows(() => parseBrandFile(src, 't.brand'), /avoid "light\+bright"/, 'bad avoid');
});

test('warns on slot theme below text rule', () => {
  const src = `${HEADER}brand-colors\n  gruen: #049A3B\n  weiss: #FFFFFF\ncolor-rules\n  text: 4.5\ntheme Gruen\n  background: $gruen\n  text-primary: $weiss\n  logo: $weiss\n`;
  const w = parseBrandFile(src, 't.brand').colorWarnings ?? [];
  assertEq(w.length, 1, 'warning count');
  assertEq(/text-primary #FFFFFF on #049A3B is 3\.\d:1/.test(w[0]), true, 'warning text');
});

test('no rule warnings without color-rules block', () => {
  const src = `${HEADER}brand-colors\n  gruen: #049A3B\n  weiss: #FFFFFF\ntheme Gruen\n  background: $gruen\n  text-primary: $weiss\n`;
  assertEq(parseBrandFile(src, 't.brand').colorWarnings, undefined);
});

// ── Reach ─────────────────────────────────────────────────────────────────────

console.log('\nReach:');

const reach = (count: number, i: number, order: 'cycle' | 'sequence', borrow: 'previous' | 'next' | 'both' | 'none', distance = 1) =>
  [...reachableFamilies(count, i, { order, borrow, distance }).entries()].sort((a, b) => a[0] - b[0]);

test('cycle both distance 1 wraps', () => {
  assertEq(reach(4, 0, 'cycle', 'both'), [[1, 'next'], [3, 'prev']]);
});
test('cycle previous only', () => {
  assertEq(reach(4, 0, 'cycle', 'previous'), [[3, 'prev']]);
});
test('sequence does not wrap at the edges', () => {
  assertEq(reach(5, 0, 'sequence', 'both'), [[1, 'next']]);
  assertEq(reach(5, 4, 'sequence', 'both'), [[3, 'prev']]);
});
test('sequence distance 2 from the middle', () => {
  assertEq(reach(5, 2, 'sequence', 'both', 2), [[0, 'prev'], [1, 'prev'], [3, 'next'], [4, 'next']]);
});
test('cycle of 6 with distance 2 skips the opposite', () => {
  assertEq(reach(6, 0, 'cycle', 'both', 2), [[1, 'next'], [2, 'next'], [4, 'prev'], [5, 'prev']]);
});
test('borrow none reaches nothing', () => {
  assertEq(reach(4, 1, 'cycle', 'none'), []);
});

// ── Seasons fixture ──────────────────────────────────────────────────────────

console.log('\ncolor-families (seasons fixture):');

const seasons = (borrow: string, extra = '') => `${HEADER}brand-colors
  blue: #5B00F8
  white: #FFFFFF

color-rules
  text: 4.5
  figure: 3
  avoid: light+light, mid+mid

color-mode: guided

color-families
  order: cycle
  borrow: ${borrow}
  shared: $blue, $white
${extra}
  family Winter
    core:     #0012FA  Ink
    accent:   #41595C
    accent:   #BCC8E2
    contrast: #193410
    pairs
      #0012FA / #D5FF9D
      #193410 / #B6C7FC
      #D5FF9D / #5B00F8
      #BCC8E2 / #5B00F8
      #193410 / #FC2949
      #41595C / #BCC8E2
      #5B00F8 / #BCC8E2

  family Spring
    core:     #B6C7FC
    accent:   #B5E5DD
    accent:   #D5FF9D
    contrast: #0F305C
    pairs
      #B6C7FC / #0F305C
      #0F305C / #B5E5DD
      #B5E5DD / #5B00F8
      #D5FF9D / #0F305C
      #5B00F8 / #D5FF9D
      #0F305C / #D5FF9D
      #BCC8E2 / #0F305C

  family Summer
    core:     #E8F8AD
    accent:   #488652
    accent:   #F4DF4C
    contrast: #1E1A5C
    pairs
      #E8F8AD / #488652
      #1E1A5C / #F4DF4C
      #F4DF4C / #1E1A5C
      #E8F8AD / #5B00F8
      #4A3515 / #F4DF4C
      #1E1A5C / #B6C7FC
      #0F305C / #F4DF4C

  family Autumn
    core:     #FC2949
    accent:   #6F928B
    accent:   #846833
    contrast: #4A3515
    pairs
      #4A3515 / #FC2949
      #E8F8AD / #846833
      #846833 / #F4DF4C
      #846833 / #E8F8AD
      #FFFFFF / #FC2949
      #F4DF4C / #4A3515
      #BCC8E2 / #846833
`;

const rejectedCount = (src: string) => {
  const out = parseBrandFile(src, 't.brand');
  return out.colorFamilies!.families.flatMap(f => f.pairs).filter(p => !p.valid).length;
};

test('all 28 pairs valid with borrow: both', () => {
  const out = parseBrandFile(seasons('both'), 't.brand');
  const pairs = out.colorFamilies!.families.flatMap(f => f.pairs);
  assertEq(pairs.length, 28, 'pair count');
  assertEq(pairs.filter(p => !p.valid).map(p => p.reasons), [], 'rejected');
  assertEq(Object.keys(out.themes!).length, 28, 'emitted themes');
});

test('borrow: previous rejects 5', () => assertEq(rejectedCount(seasons('previous')), 5));
test('borrow: next rejects 8', () => assertEq(rejectedCount(seasons('next')), 8));

test('family colors join the flat projection with generated names', () => {
  const out = parseBrandFile(seasons('both'), 't.brand');
  assertEq(out.brandColors!['ink'], '#0012FA', 'authored name');
  assertEq(out.brandColors!['winter-accent-2'], '#BCC8E2', 'generated accent name');
  assertEq(out.brandColors!['autumn-contrast'], '#4A3515', 'generated contrast name');
});

test('text falls back to white when the contrast color fails', () => {
  const out = parseBrandFile(seasons('both'), 't.brand');
  assertEq(out.themePairs!['Winter-1'], { ground: '#0012FA', figure: '#D5FF9D', text: '#FFFFFF', family: 'Winter' });
  assertEq(out.themes!['Winter-1']['text-primary'], '#FFFFFF');
});

test('text uses the family contrast color on light grounds', () => {
  const out = parseBrandFile(seasons('both'), 't.brand');
  assertEq(out.themePairs!['Spring-1'].text, '#0F305C');
});

test('rejected pair names its owning family', () => {
  const out = parseBrandFile(seasons('previous'), 't.brand');
  const w = (out.colorWarnings ?? []).find(x => x.startsWith('Winter-1'));
  assertEq(!!w && /#D5FF9D from Spring is out of reach/.test(w), true, `warning: ${w}`);
  assertEq(out.themes!['Winter-1'], undefined, 'rejected pair emits no theme');
});

const withStrong = (line: string) => seasons('both').replace('    contrast: #193410\n', `    contrast: #193410\n    ${line}\n`);

test('strong: names one of the family pairs', () => {
  const out = parseBrandFile(withStrong('strong:   #193410 / #B6C7FC'), 't.brand');
  assertEq(out.colorFamilies!.families[0].strong, 'Winter-2');
  assertEq(out.colorFamilies!.families[1].strong, undefined);
  assertEq(Object.keys(out.themes!).length, 28, 'no extra theme');
});

test('strong: the pair is written in its figure where that reads', () => {
  const out = parseBrandFile(withStrong('strong:   #193410 / #B6C7FC'), 't.brand');
  assertEq(out.themes!['Winter-2']['text-primary'], '#B6C7FC');
  assertEq(out.themes!['Winter-2']['headline'], '#B6C7FC');
  assertEq(out.themePairs!['Winter-2'].text, '#B6C7FC');
});

test('strong: that is no valid pair is ignored with a warning', () => {
  const out = parseBrandFile(withStrong('strong: #B6C7FC / #193410'), 't.brand');
  assertEq(out.colorFamilies!.families[0].strong, undefined);
  assertEq((out.colorWarnings ?? []).some(w => /Winter: strong: .* not one of/.test(w)), true);
});

test('strong: needs two known colors, once', () => {
  assertThrows(() => parseBrandFile(withStrong('strong: #193410'), 't.brand'), /ground \/ figure/, 'one color');
  assertThrows(() => parseBrandFile(withStrong('strong: $nope / #B6C7FC'), 't.brand'), /not a known/, 'unknown ref');
  assertThrows(() => parseBrandFile(withStrong('strong: #193410 / #B6C7FC\n    strong: #193410 / #B6C7FC'), 't.brand'), /twice/, 'twice');
});

test('guided passes with families and no grouped brand-colors', () => {
  assertEq(parseBrandFile(seasons('both'), 't.brand').colorMode, 'guided');
});

test('distance covering every family warns', () => {
  const w = parseBrandFile(seasons('both', '  distance: 2'), 't.brand').colorWarnings ?? [];
  assertEq(w.some(x => /reaches every family/.test(x)), true);
});

test('enumeration excludes the opposite season', () => {
  const out = parseBrandFile(seasons('both'), 't.brand');
  const sys = out.colorFamilies!;
  const pairs = enumerateFamilyPairs(0, sys, { order: 'cycle', borrow: 'both', distance: 1 }, out.colorRules!);
  const valid = pairs.filter(p => p.valid);
  const sommer = sys.families[2].colors.map(c => c.hex);
  assertEq(valid.some(p => sommer.includes(p.ground) || sommer.includes(p.figure)), false, 'no Summer color in Winter');
  assertEq(valid.length > 28 / 4, true, 'more valid pairs than the curated ones');
  assertEq(valid.every(p => p.figureRatio >= DEFAULT_COLOR_RULES.figure), true, 'contrast floor');
});

test('family needs exactly one core', () => {
  const src = `${HEADER}brand-colors\n  w: #FFFFFF\ncolor-families\n  family A\n    accent: #000000\n    contrast: #111111\n`;
  assertThrows(() => parseBrandFile(src, 't.brand'), /exactly one core/, 'missing core');
});

test('unknown family key is rejected', () => {
  const src = `${HEADER}brand-colors\n  w: #FFFFFF\ncolor-families\n  family A\n    core: #000000\n    highlight: #111111\n`;
  assertThrows(() => parseBrandFile(src, 't.brand'), /expected season \/ core \/ accent \/ contrast \/ strong \/ signal \/ level \/ pairs/, 'bad role');
});

test('invalid borrow is rejected', () => {
  assertThrows(() => parseBrandFile(seasons('sideways'), 't.brand'), /borrow must be/, 'bad borrow');
});
test('photo-fallback resolves refs in declared order, absent when not declared', () => {
  const out = parseBrandFile(seasons('both', '  photo-fallback: $white, $blue'), 't.brand');
  assertEq(out.colorFamilies!.photoFallback, [{ name: 'white', hex: '#FFFFFF' }, { name: 'blue', hex: '#5B00F8' }]);
  assertEq(parseBrandFile(seasons('both'), 't.brand').colorFamilies!.photoFallback, undefined);
});
test('photo-fallback rejects unknown and non-$ refs', () => {
  assertThrows(() => parseBrandFile(seasons('both', '  photo-fallback: $night-blue'), 't.brand'), /photo-fallback "\$night-blue" is not a known/, 'unknown ref');
  assertThrows(() => parseBrandFile(seasons('both', '  photo-fallback: #1D0050'), 't.brand'), /photo-fallback entries must be \$refs/, 'hex');
});

const seasonal = (a: string, b: string) =>
  `${HEADER}brand-colors\n  w: #FFFFFF\ncolor-families\n  family A\n    season: ${a}\n    core: #000000\n    contrast: #111111\n  family B\n    ${b}\n    core: #222222\n    contrast: #333333\n`;
const TIME = parseTimeFile('season winter\n  label: Winter\n  from: 12-01\nseason spring\n  label: Spring\n  from: 03-01\nseason summer\n  label: Summer\n  from: 06-01\nseason autumn\n  label: Autumn\n  from: 09-01\n', 't.time');

test('family season: is parsed', () => {
  const out = parseBrandFile(seasonal('winter', 'season: summer'), 't.brand');
  assertEq(out.colorFamilies!.families.map(f => f.season), ['winter', 'summer']);
  assertEq(checkBrand(out, { time: TIME }, 't.brand'), [], 'seasons exist');
});

test('families without a season next to seasonal ones are off the cycle', () => {
  const out = parseBrandFile(seasonal('winter', 'accent: #444444'), 't.brand');
  assertEq(out.colorFamilies!.families.map(f => f.season), ['winter', undefined], 'season');
  assertEq(familyIndexForDate(out.colorFamilies!.families, TIME, new Date(2026, 0, 1)), 0, 'the seasonal family in its season');
  assertEq(familyIndexForDate(out.colorFamilies!.families, TIME, new Date(2026, 5, 1)), -1, 'no family for summer');
  const fam = [{ season: 'winter' }, {}, { season: 'spring' }, { season: 'summer' }];
  assertEq([...reachableFamilies(4, 0, { order: 'cycle', borrow: 'both', distance: 1 }, cycleMembers(fam)).keys()].sort(), [2, 3], 'Plain is skipped');
  assertEq(reachableFamilies(4, 1, { order: 'cycle', borrow: 'both', distance: 1 }, cycleMembers(fam)).size, 0, 'Plain borrows nothing');
});

test('season: must be an id; from: is ignored with a warning', () => {
  assertThrows(() => parseBrandFile(seasonal('Winter', 'season: summer'), 't.brand'), /season: must name a .time season/, 'capitalised');
  const out = parseBrandFile(seasonal('winter', 'from: 06-01'), 't.brand');
  assertEq(out.colorFamilies!.families.map(f => f.season), ['winter', undefined], 'from: is not a season');
  assertEq(out.warnings, ['t.brand:13: family "B" from: is ignored — seasons live in the .time; name the family\'s season with "season: NAME"'], 'warning');
});

test('two families naming one season is rejected; an unknown season is reported', () => {
  assertThrows(() => parseBrandFile(seasonal('summer', 'season: summer'), 't.brand'), /both name season "summer"/, 'same season');
  const out = parseBrandFile(seasonal('winter', 'season: monsoon'), 't.brand');
  assertEq(checkBrand(out, { time: TIME }, 't.brand'), ['t.brand: family "B": season "monsoon" is not in the .time'], 'unknown');
  assertEq(checkBrand(out, { time: null }, 't.brand'), ['t.brand: family "A": season "winter" is not in the .time (the brand has no .time)', 't.brand: family "B": season "monsoon" is not in the .time (the brand has no .time)'], 'no .time');
  assertEq(checkBrand(out, {}, 't.brand'), [], 'not checked');
});

test('familyIndexForDate picks the family of the day\'s season, wrapping over new year', () => {
  const fam = [{ season: 'winter' }, { season: 'spring' }, { season: 'summer' }, { season: 'autumn' }];
  const at = (m: number, d: number) => familyIndexForDate(fam, TIME, new Date(2026, m - 1, d));
  assertEq(at(1, 15), 0, 'January → winter');
  assertEq(at(2, 28), 0, 'end of Feb → winter');
  assertEq(at(3, 1), 1, '1 March → spring');
  assertEq(at(8, 31), 2, 'end of Aug → summer');
  assertEq(at(10, 19), 3, 'October → autumn');
  assertEq(at(12, 1), 0, '1 Dec → winter');
  assertEq(familyIndexForDate([{}, {}], TIME, new Date()), -1, 'no seasons on the families');
  assertEq(familyIndexForDate(fam, undefined, new Date()), -1, 'no .time');
});

// ── Levels ──────────────────────────────────────────────────────────────────

console.log('\nlevels:');

const LEVELS_BRAND = (rules = '', extra = '') => `${HEADER}brand-colors
  blue:  #2B4C7E
  white: #FFFFFF
  green: #40604B
  sky:   #C2CCD4
  sand:  #F4EBC8
${rules}
tones
  steps: 10, 30, 80, 95
  $blue:  #0B1A30 #2B4C7E #C5D3E8 #F0F4FA
  $green: #14231A #40604B #B2CEBC #E2F2E8
  $sky:   #1E2226 #4F5961 #C2CCD4 #E8EDF1
  $sand:  #2A2410 #6E6236 #D8CB9A #F4EBC8

levels
  level Light
    ground:              $white
    on-ground/headline:  a1.30
    on-ground/text:      $blue.10
    on-ground/accent:    a1
    on-ground/line:      light.on-ground/accent
    on-ground/divider:   a2.95
    contrast:            light.on-ground/accent
    on-contrast:         $white
    inset:               a2.95
    on-inset/text:       $blue.10
    on-inset/accent:     a1
  level Strong
    ground:              required
    on-ground/headline:  a2.95
    on-ground/text:      $white
    on-ground/accent:    a1.80
    on-ground/line:      a1.80
    on-ground/divider:   p.80
    contrast:            a2.95
    on-contrast:         Strong.ground
    inset:               a2.95
    on-inset/text:       strong.ground
    on-inset/accent:     strong.ground

color-families
  family Plain
    core: $blue
    signal: $blue / $white
    level Strong
      ground: $blue.10
  family Dusk
    season: winter
    core:   $sky
    accent: $green
    accent: $sky
    signal: a1 / $white
    level Strong
      ground: a2.10
${extra}`;

test('every family × level resolves all 13 slots', () => {
  const out = parseBrandFile(LEVELS_BRAND(), 't.brand');
  assertEq(out.levels!.names, ['Light', 'Strong'], 'names');
  const w = out.levels!.cells.Dusk;
  assertEq(Object.keys(w.Light).length, 13, 'slot count');
  assertEq(w.Light['on-ground/headline'], '#40604B', 'a1.30');
  assertEq(w.Light['on-ground/line'], '#40604B', 'cell ref');
  assertEq(w.Strong.ground, '#1E2226', 'family override');
  assertEq(w.Strong['on-inset/text'], '#1E2226', 'cell ref to override');
  assertEq(w.Strong['on-contrast'], '#1E2226', 'cell ref, level name in any case');
  assertEq([w.Light.signal, w.Strong['on-signal']], ['#40604B', '#FFFFFF'], 'signal in every level');
  const m = out.levels!.cells.Plain;
  assertEq(m.Light['on-ground/accent'], '#2B4C7E', 'a1 falls back to core');
  assertEq(m.Strong['on-ground/accent'], '#C5D3E8', 'a1.80 falls back to core tones');
  assertEq(out.colorFamilies!.families[0].colors.map(c => c.role), ['core'], 'Plain: core only, no contrast');
});

test('color-mode: brand is satisfied by levels', () => {
  const out = parseBrandFile(LEVELS_BRAND('color-mode: brand\n'), 't.brand');
  assertEq(out.colorMode, 'brand', 'mode');
});

test('color-rules warn per cell, divider unchecked', () => {
  const out = parseBrandFile(LEVELS_BRAND('color-rules\n  text: 4.5\n  figure: 3\n', '    level Light\n      on-ground/accent: a2\n'), 't.brand');
  const w = out.colorWarnings ?? [];
  if (!w.some(x => x.startsWith('Dusk / Light / on-ground/accent on ground'))) throw new Error(`missing accent warning: ${w.join(' | ')}`);
  if (w.some(x => x.includes('divider'))) throw new Error('divider must not be checked');
  assertEq(parseBrandFile(LEVELS_BRAND(), 't.brand').colorWarnings, undefined, 'no rules, no warnings');
});

test('levels errors', () => {
  const p = (src: string) => () => parseBrandFile(src, 't.brand');
  const base = LEVELS_BRAND();
  assertThrows(p(base.replace('    level Strong\n      ground: a2.10\n', '')), /Dusk" level Strong ground is required/, 'required');
  assertThrows(p(base.replace('    on-ground/divider:   a2.95', '    on-ground/border:    a2.95')), /unknown slot "on-ground\/border"/, 'unknown slot');
  assertThrows(p(base.replace('    on-ground/divider:   a2.95\n', '')), /level Light on-ground\/divider is not set/, 'unset');
  assertThrows(p(base.replace('      ground: a2.10', '      ground: strong.inset\n    level Medium\n      ground: a2')), /overrides unknown level "Medium"/, 'unknown level');
  assertThrows(p(base.replace('    on-ground/accent:    a1\n', '    on-ground/accent:    light.on-ground/line\n')), /circular cell reference/, 'cycle');
  assertThrows(p(base.replace('on-ground/headline:  a1.30', 'on-ground/headline:  a1.50')), /has no tone 50/, 'missing tone');
  assertThrows(p(base.replace('    signal: a1 / $white', '    signal: a1')), /signal must be "signal \/ on-signal"/, 'signal');
  assertThrows(p(`${HEADER}brand-colors\n  w: #FFFFFF\ncolor-families\n  family A\n    core: #000000\n    level Strong\n      ground: #000000\n`), /need a levels block/, 'no levels');
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);

// ── Tones in family pairs ───────────────────────────────────────────────────

console.log('\ntones in family pairs:');

const TONE_PAIRS_BRAND = (tones = true) => `${HEADER}brand-colors
  blue:  #2B4C7E
  white: #FFFFFF
  green: #40604B
  sand:  #F4EBC8
${tones ? `
tones
  steps: 10, 30, 95
  $blue:  #0B1A30 #2B4C7E #F0F4FA
  $green: #14231A #40604B #E2F2E8
  $sand:  #2A2410 #F4EBC8 #FCF9EE
` : ''}
color-families
  borrow: none
  shared: $white, $sand
  family Sea
    core: $blue
    pairs
      ${tones ? '$blue.10 / $sand.95' : '$blue / $white'}
      ${tones ? '$blue.95 / $green.10' : '$blue / $green'}
  family Land
    core: $green
`;

test('a tone counts as its color: own, shared, out of reach', () => {
  const out = parseBrandFile(TONE_PAIRS_BRAND(), 't.brand');
  const [own, foreign] = out.colorFamilies!.families[0].pairs;
  assertEq(own.origins, ['own', 'shared'], 'family tone own, shared tone shared');
  assertEq(own.valid, true, 'tone pair valid');
  assertEq(foreign.origins, ['own', 'outside'], 'neighbour tone without reach');
  if (!foreign.reasons.some(r => r.includes('from Land is out of reach'))) throw new Error(`reason: ${foreign.reasons.join(' | ')}`);
});

test('family pairs without tones still check exact colors', () => {
  const out = parseBrandFile(TONE_PAIRS_BRAND(false), 't.brand');
  const [a, b] = out.colorFamilies!.families[0].pairs;
  assertEq([a.origins, a.valid], [['own', 'shared'], true], 'own / shared');
  assertEq(b.origins, ['own', 'outside'], 'out of reach');
});

test('toneAnchorsFrom maps tones to their color, skips the color itself', () => {
  const anchors = toneAnchorsFrom({ blue: { 10: '#0B1A30', 30: '#2B4C7E' } }, n => (n === 'blue' ? '#2B4C7E' : undefined));
  assertEq(anchors, { '#0B1A30': ['#2B4C7E'] }, 'anchors');
  assertEq(toneAnchorsFrom(undefined, () => undefined), {}, 'no tones');
});
