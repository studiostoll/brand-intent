/**
 * Every problem of a set of Brand Intent files, not only the first.
 *
 * `parseXxxFile` throws the first thing that is wrong with a file. `diagnose` parses the same files the
 * same way and goes on: it returns all of them, each with its file and, where the parser knows it, its
 * line. It reads each file for itself; `checkFiles` checks parsed files against each other.
 *
 * Pure, like the parsers: it takes texts and reads nothing.
 */

import { parseIdentityFile } from './identityParser';
import { parseBrandFile } from './brandParser';
import { parseFormatFile } from './formatParser';
import { parsePurposeFile } from './purposeParser';
import { parseCompositionFile } from './compositionParser';
import { parseStoryFile } from './storyParser';
import { parsePlaceFile } from './placeParser';
import { parseTimeFile } from './timeParser';
import { parsePersonFile } from './personParser';
import { parseGroupFile } from './groupParser';
import { parseWorkFile } from './workParser';
import { collect } from './recover';

/** One file as `diagnose` takes it. */
export interface SourceFile {
  /** The file's name or path; its extension says which parser reads it. */
  name: string;
  content: string;
}

export interface Diagnostic {
  /** An error means the file does not parse; a warning breaks nothing. */
  severity: 'error' | 'warning';
  /** The `name` the file was given. */
  file: string;
  /** 1-based. Absent where the problem is one of the whole file, such as a missing key. */
  line?: number;
  /** Without the "file:line: " the parser's error starts with. */
  message: string;
}

const PARSERS: Record<string, (content: string, fileName: string) => unknown> = {
  identity: parseIdentityFile,
  brand: parseBrandFile,
  format: parseFormatFile,
  purpose: parsePurposeFile,
  composition: parseCompositionFile,
  story: parseStoryFile,
  place: parsePlaceFile,
  time: parseTimeFile,
  person: parsePersonFile,
  group: parseGroupFile,
  work: parseWorkFile,
};

/** "quote.purpose:12: message" → the line and the message. */
function split(text: string, file: string): { line?: number; message: string } {
  if (!text.startsWith(`${file}:`)) return { message: text };
  const rest = text.slice(file.length + 1);
  const m = /^(\d+):\s*/.exec(rest);
  return m ? { line: Number(m[1]), message: rest.slice(m[0].length) } : { message: rest.trimStart() };
}

function diagnoseFile({ name, content }: SourceFile): Diagnostic[] {
  const extension = name.slice(name.lastIndexOf('.') + 1);
  if (!Object.hasOwn(PARSERS, extension)) return [];
  const parse = () => PARSERS[extension](content, name);
  let parsed: unknown;
  let errors: ReturnType<typeof collect> = [];
  try {
    parsed = parse();
  } catch (err) {
    errors = collect(() => { parsed = parse(); });
    if (!errors.length) errors = [{ message: err instanceof Error ? err.message : String(err) }];
  }
  const out: Diagnostic[] = errors.map(({ message, line }) => {
    const found = split(message, name);
    const at = found.line ?? line;
    return { severity: 'error', file: name, ...(at !== undefined ? { line: at } : {}), message: found.message };
  });
  for (const warning of (parsed as { warnings?: string[] } | undefined)?.warnings ?? []) {
    const { line, message } = split(warning, name);
    out.push({ severity: 'warning', file: name, ...(line !== undefined ? { line } : {}), message });
  }
  // In the order a reader meets them; a problem of the whole file first
  return out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}

/**
 * All parse problems of `files`, in the order the files are given. A valid set gives an empty list, apart
 * from the parser's own warnings (deprecated keys). A file whose extension is no Brand Intent one is
 * passed over. Never throws.
 */
export function diagnose(files: SourceFile[]): Diagnostic[] {
  return files.flatMap(diagnoseFile);
}
