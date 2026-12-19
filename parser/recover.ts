/**
 * How one parser serves both `parseXxxFile`, which throws the first problem, and `diagnose`, which
 * collects them all.
 *
 * Outside `collect` every function here does what a plain `throw` does: nothing is caught, nothing is
 * recorded, so what a parser accepts and returns does not depend on this file. Inside `collect` a
 * problem is recorded and parsing goes on. Parsing is synchronous, so one module-level collector is safe.
 */

/** One problem as a parser raised it: the message as thrown, and the line where the parser knows it. */
export interface RawProblem {
  message: string;
  line?: number;
}

interface Collector {
  problems: RawProblem[];
  /** Lines of the file that did not parse: what they would have set is missing for a reason. */
  failed: { line: number; text: string; until: number; orphan: boolean }[];
  /** Messages that would only repeat an earlier problem. */
  muted: RegExp[];
}

let collector: Collector | null = null;

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The line a thrown message names: "quote.purpose:12: …" → 12. */
function lineIn(message: string): number | undefined {
  const m = /^[^:\n]*:(\d+): /.exec(message);
  return m ? Number(m[1]) : undefined;
}

function record(message: string, line?: number) {
  if (collector!.muted.some(m => m.test(message))) return;
  const at = lineIn(message) ?? line;
  if (collector!.problems.some(p => p.message === message && p.line === at)) return;
  collector!.problems.push({ message, ...(at !== undefined ? { line: at } : {}) });
}

/**
 * A problem of the file as a whole or of one entry: thrown, or recorded while collecting, and then the
 * parser goes on. `line` places a problem whose message names none.
 */
export function report(message: string, line?: number): void {
  if (!collector) throw new Error(message);
  record(message, line);
}

/** Run one independent step, say one theme or one season; its error ends the step and not the file.
 *  Returns false when it failed. */
export function attempt(step: () => void, line?: number): boolean {
  if (!collector) { step(); return true; }
  try { step(); return true; } catch (err) { record(messageOf(err), line); return false; }
}

const indentOf = (line: string) => line.length - line.trimStart().length;

/** A line that is only wrong for where it stands. A run of them has one cause, a header that is missing
 *  or misspelled, and is reported once. */
const orphan = (message: string) => /^[^:\n]*:\d+: unexpected (indent|")/.test(message);

/** Record the error of the line at `index` and return the next line worth reading: what is indented
 *  deeper than a line that failed belongs to it, and would only fail because it did. */
function skipFrom(lines: string[], index: number, err: unknown): number {
  const message = messageOf(err);
  const failed = lines[index] ?? '';
  const blankOrComment = (line: string) => line.trim() === '' || line.trim().startsWith('#');
  let before = index - 1;
  while (before >= 0 && blankOrComment(lines[before])) before--;
  const inRun = orphan(message) && collector!.failed.some(f => f.orphan && f.until >= before + 1);
  if (!inRun) record(message, index + 1);
  let next = index + 1;
  while (next < lines.length && (blankOrComment(lines[next]) || indentOf(lines[next]) > indentOf(failed))) next++;
  collector!.failed.push({ line: index + 1, text: failed.trim(), until: next, orphan: orphan(message) });
  return next;
}

/** A parser's `for` loop over its lines, which goes on after a line that fails. `loop` runs from the
 *  parser's own line counter to the end; `at` reads that counter and `resume` sets it. */
export function readLines(lines: string[], at: () => number, resume: (index: number) => void, loop: () => void): void {
  if (!collector) { loop(); return; }
  for (;;) {
    try { loop(); return; } catch (err) { resume(skipFrom(lines, at(), err)); }
  }
}

/** The same for a parser that handles one line per call. */
export function eachLine(content: string, read: (line: string, index: number) => void): void {
  const lines = content.split('\n');
  if (!collector) { lines.forEach(read); return; }
  for (let i = 0; i < lines.length;) {
    try { read(lines[i], i); i++; } catch (err) { i = skipFrom(lines, i, err); }
  }
}

/** Whether a line from `from` to `to` did not parse, so that something missing there says nothing. */
export function failedWithin(from: number, to = Infinity): boolean {
  return !!collector?.failed.some(f => f.line >= from && f.line <= to);
}

/** Whether a line that starts with `word` did not parse: its "missing …" would repeat the line's error. */
export function failedKey(word: string): boolean {
  return !!collector?.failed.some(f => f.text === word || f.text.startsWith(`${word}:`) || f.text.startsWith(`${word} `));
}

/** Whether a line of a top-level block whose first line matches `header` did not parse. */
export function failedUnder(lines: string[], header: RegExp): boolean {
  return !!collector?.failed.some(({ line }) => {
    let i = line - 1;
    while (i > 0 && !/^[^\s#]/.test(lines[i])) i--;
    return header.test(lines[i]);
  });
}

/** How many problems are recorded so far; 0 outside `collect`. */
export function problemCount(): number {
  return collector?.problems.length ?? 0;
}

/** Drop later problems whose message matches: they would follow from one already recorded. */
export function mute(pattern: RegExp): void {
  collector?.muted.push(pattern);
}

/** Run a parse and return every problem it has. */
export function collect(parse: () => void): RawProblem[] {
  const outer = collector;
  const mine: Collector = { problems: [], failed: [], muted: [] };
  collector = mine;
  try {
    parse();
  } catch (err) {
    // What a parser throws is a problem of the file. Anything else is a step after an earlier problem
    // tripping over what that problem left unset; it matters only if there is nothing to show.
    if (!(err instanceof TypeError) || mine.problems.length === 0) record(messageOf(err));
  } finally {
    collector = outer;
  }
  return mine.problems;
}
