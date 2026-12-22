import assert from 'node:assert/strict';
import { parseBrandFile } from '../parser/brandParser';
import { NUMBER_MARK, unnumberedText } from '../parser/numberMark';

const brand = (block: string) => `id: acme
name: Acme
language: en
locale: en-GB

brand-colors
  primary: #112233
  white: #ffffff

theme Light
  ground: $white
  figure: $primary
  text: $primary

font body
  name: Body
  source: local
  static-400: body.ttf

font numbers
  name: Numbers
  source: local
  static-400: numbers.ttf

typography body
  weight: 400
  size: 4
  lineHeight: 1.4
${block}`;

assert.equal(unnumberedText('((1)) Taste ((12)) and ((123)), ((a)), (1)'), '1 Taste 12 and ((123)), ((a)), (1)');
assert.equal([...'((1))((2))'.matchAll(NUMBER_MARK)].length, 2);

assert.equal(parseBrandFile(brand(''), 'acme.brand').numberMark, undefined);
assert.deepEqual(parseBrandFile(brand('\nnumber-mark:\n  font: $numbers\n  diameter: 1\n'), 'acme.brand').numberMark,
  { font: 'numbers', weight: 400, diameter: 1, digit: 0.83 });
assert.throws(() => parseBrandFile(brand('\nnumber-mark:\n  colour: red\n'), 'acme.brand'), /number-mark takes/);
assert.throws(() => parseBrandFile(brand('\nnumber-mark:\n  font: $nope\n'), 'acme.brand'), /no font of the brand/);
assert.throws(() => parseBrandFile(brand('\nnumber-mark:\n  digit: big\n'), 'acme.brand'), /needs a number/);
console.log('✓ numberMark');
