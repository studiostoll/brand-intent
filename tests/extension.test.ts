/**
 * Tests for the diagnostics of the VS Code extension: the bundled `diagnose` and what it puts on a document.
 *
 * Run: npm test (which builds vscode-extension/diagnose.js first)
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { registerDiagnostics } = require('../vscode-extension/diagnostics.js');
const { diagnose } = require('../vscode-extension/diagnose.js');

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

function document(fileName: string, languageId: string, text: string) {
  const lines = text.split('\n');
  return {
    fileName, languageId, uri: fileName, lineCount: lines.length,
    getText: () => lines.join('\n'),
    lineAt: (i: number) => ({ text: lines[i], firstNonWhitespaceCharacterIndex: lines[i].search(/\S|$/) }),
  };
}
type Doc = ReturnType<typeof document>;

/** As much of the `vscode` module as the diagnostics use. */
function editor(open: Doc[]) {
  const shown = new Map<string, unknown[]>();
  const on: Record<string, (x: unknown) => void> = {};
  const listen = (event: string) => (handler: (x: unknown) => void) => { on[event] = handler; return {}; };
  const vscode = {
    languages: { createDiagnosticCollection: () => ({
      set: (uri: string, list: Array<{ range: number[]; message: string; severity: string; source: string }>) =>
        shown.set(uri, list.map(d => [...d.range, d.severity, d.source, d.message])),
      delete: (uri: string) => shown.delete(uri),
    }) },
    workspace: { textDocuments: open, onDidOpenTextDocument: listen('open'), onDidChangeTextDocument: listen('change'), onDidCloseTextDocument: listen('close') },
    Diagnostic: class { source = ''; constructor(public range: number[], public message: string, public severity: string) {} },
    Range: class { constructor(...at: number[]) { return at as never; } },
    DiagnosticSeverity: { Error: 'error', Warning: 'warning' },
  };
  registerDiagnostics(vscode, { subscriptions: [] }, diagnose);
  return { shown, on };
}

console.log('\nVS Code diagnostics:');

const person = document('/brand/people/sam.person', 'brand-intent-person', 'id: sam\n  age: 4\n');

test('an open file shows every problem, on its line; a missing key stands on the first', () => {
  const { shown } = editor([person]);
  const found = shown.get(person.uri) as unknown[][];
  assertEq(found.map(d => d.slice(0, 6)), [[0, 0, 0, 7, 'error', 'brand-intent'], [1, 2, 1, 8, 'error', 'brand-intent']], 'ranges');
});

test('a change checks again and closing clears; other languages are left alone', () => {
  const { shown, on } = editor([]);
  on.open(person);
  on.change({ document: document(person.fileName, person.languageId, 'id: sam\nrole: baker\n') });
  assertEq(shown.get(person.uri), [], 'after the fix');
  on.close(person);
  assertEq(shown.has(person.uri), false, 'after closing');
  on.open(document('/notes.md', 'markdown', 'age: 4\n'));
  assertEq(shown.size, 0, 'markdown');
});

test('an untitled file is read as its language says', () => {
  const untitled = document('Untitled-1', 'brand-intent-person', 'age: 4\n');
  const { shown } = editor([untitled]);
  assertEq((shown.get(untitled.uri) as unknown[]).length > 0, true, 'problems');
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
