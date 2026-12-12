/**
 * Where in a file a cross-file problem sits. `checkFiles` works on parsed files, which carry no
 * positions; given a file's text it finds the line from what the message names: the page or example,
 * the block, the key.
 */

/** Lines `from` up to `to` (0-based, `to` excluded). */
interface Span { from: number; to: number }

const indentOf = (line: string) => line.length - line.trimStart().length;

/** The block whose header is the `nth` (1-based) line in `span` matching `header`: that line and all
 *  lines indented deeper. */
function block(lines: string[], span: Span, header: RegExp, nth = 1): Span | undefined {
  let seen = 0;
  for (let i = span.from; i < span.to; i++) {
    if (!header.test(lines[i]) || ++seen !== nth) continue;
    let end = i + 1;
    while (end < span.to && (lines[end].trim() === '' || indentOf(lines[end]) > indentOf(lines[i]))) end++;
    return { from: i, to: end };
  }
  return undefined;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The 1-based line of a `checkFiles` problem in the file it is reported on, or undefined when the
 *  problem belongs to the file as a whole. */
export function locate(content: string, message: string): number | undefined {
  const lines = content.split('\n');
  let span: Span = { from: 0, to: lines.length };
  let narrowed = false;
  let rest = message;
  /** Narrow to a block named by the start of the message, and read on behind that name. */
  const enter = (prefix: RegExp, header: (m: RegExpExecArray) => RegExp, nth: (m: RegExpExecArray) => number = () => 1) => {
    const m = prefix.exec(rest);
    if (!m) return;
    const found = block(lines, span, header(m), nth(m));
    if (!found) return;
    span = found;
    narrowed = true;
    rest = rest.slice(m[0].length);
  };
  const find = (test: RegExp, nth = 1): number | undefined => {
    let seen = 0;
    for (let i = span.from; i < span.to; i++) {
      if (!lines[i].trimStart().startsWith('#') && test.test(lines[i]) && ++seen === nth) return i + 1;
    }
    return undefined;
  };
  const here = () => (narrowed ? span.from + 1 : undefined);
  const key = (name: string, nth = 1) => find(new RegExp(`^\\s*${escape(name)}(:|\\s|$)`), nth);

  // ── The block ──
  enter(/^example (\d+)(, |: )/, () => /^example\s*$/, m => Number(m[1]));
  if (narrowed) enter(/^page (\d+): /, m => new RegExp(`^\\s+page\\s+${m[1]}\\s*$`));
  else enter(/^page (\d+): /, () => /^page\s*$/, m => Number(m[1]));
  // A person's or group's photo that does not fit is reported on the .brand: the photo's block
  const listed = /^(?:person|group|work) "[^"]+": photo "([^"]+)"/.exec(rest);
  if (listed) return block(lines, span, new RegExp(`^photo\\s+${escape(listed[1])}\\s*$`))?.from! + 1 || undefined;
  enter(/^(photo|framing) "([^"]+)":? /, m => new RegExp(`^${m[1]}\\s+${escape(m[2])}\\s*$`));
  enter(/^(family) "([^"]+)": /, m => new RegExp(`^\\s+${m[1]}\\s+${escape(m[2])}\\s*$`));
  enter(/^slot "([^"]+)": (?=color )/, m => new RegExp(`^slot\\s+${escape(m[1])}\\s*$`));

  // ── The line ──
  const variable = /variable "(\{[^}]*\})"/.exec(rest);
  if (variable) return find(new RegExp(escape(variable[1]))) ?? here();

  const combine = /^combine: ground of "([^"]+)"/.exec(rest);
  if (combine) return find(new RegExp(`^combine:.*(?<![\\w-])${escape(combine[1])}(?![\\w-])`));

  const anchored = /^flow: (top|center|bottom) (has a (?:distance|width) for format "([^"]+)")?/.exec(rest);
  if (anchored) return (anchored[3] ? find(new RegExp(`^\\s*on\\s+${escape(anchored[3])}:`)) : undefined) ?? find(new RegExp(`^flow:\\s+${anchored[1]}\\b`));
  const twice = /^two flows are anchored to the (\w+)/.exec(rest);
  if (twice) return find(new RegExp(`^flow:\\s+${twice[1]}\\b`), 2);

  if (/^more than one \.\w+ has the id/.test(rest)) return key('id');
  if (/^example \d+, slot /.test(message)) rest = rest.replace(/^slot "([^"]+)".*/, '$1:');
  const slot = /^(?:slot )"([^"]+)"/.exec(rest);
  if (slot) return key(slot[1]) ?? here();
  const names = /names (person|group|work) "/.exec(rest);
  if (names) return key(names[1]) ?? here();

  const scoped = /^scope: (audience)/.exec(rest);
  const lead = scoped?.[1] ?? /^([A-Za-z-]+):/.exec(rest)?.[1] ?? /^([A-Za-z-]+) "/.exec(rest)?.[1] ?? /^(sticky|prompt|placeholder|background)\b/.exec(rest)?.[1];
  if (!lead) return here();
  const aliases: Record<string, string> = { member: 'members', purpose: rest.startsWith('purposes') ? 'purposes' : 'purpose', goal: 'goals' };
  return key(lead) ?? (aliases[lead] ? key(aliases[lead]) : undefined) ?? here();
}
