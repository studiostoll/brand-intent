/**
 * A number in a circle, written `((1))` in a slot's text: one or two digits. It is one piece of its line, drawn as a
 * filled circle in the text's colour with the digits cut out of it (the brand's `number-mark:` block says in which face
 * and how large). Plain-text readers read it as the number. Anything else in the brackets is literal text.
 */

/** Every number mark in a text; the first group is its digits. */
export const NUMBER_MARK = /\(\((\d{1,2})\)\)/g;

/** The look a brand without a `number-mark:` block, or a key it leaves out, gets: the digits' weight, the circle's
 *  diameter and the digits' size, both in em of the surrounding type. Without `font:` the digits are set in the brand's
 *  body face. */
export const NUMBER_MARK_DEFAULTS = { weight: 400, diameter: 0.87, digit: 0.83 } as const;

/** The text as plain text reads it: each number mark as its number. */
export function unnumberedText(text: string): string {
  return text.replace(NUMBER_MARK, '$1');
}
