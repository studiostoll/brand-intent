/**
 * A marked part of a slot's text: `sehr, ==sehr== leckeren`. A composition can place the part apart from the rest
 * (`text lead.mark`); everywhere else the signs are gone and the text reads as written.
 */

/** The parts a marked text falls into. */
export const TEXT_PARTS = ['before', 'mark', 'after'] as const;
export type TextPart = typeof TEXT_PARTS[number];

/** A pair of `==` with something between them that neither starts nor ends in a space. */
const MARK = /==(?=[^\s=])([^=]*?[^\s=])==/g;

/** The text without its marks' signs. A lone `==` is text. */
export function unmarkedText(text: string): string {
  return text.replace(MARK, '$1');
}

/** How many parts of a text are marked. */
export function markCount(text: string): number {
  return [...text.matchAll(MARK)].length;
}

/** A text by its (first) mark: what stands before it, the marked words, what follows, each without the spaces and line
 *  breaks that part them. Undefined for a text without a mark. */
export function markedText(text: string): Record<TextPart, string> | undefined {
  const m = [...text.matchAll(MARK)][0];
  if (!m) return undefined;
  return { before: text.slice(0, m.index).trim(), mark: m[1], after: text.slice(m.index + m[0].length).trim() };
}
