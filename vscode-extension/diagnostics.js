// @ts-check
/** Squiggles from the Brand Intent parsers: every problem of an open file, on its line. */

const LANGUAGE = 'brand-intent-';

/**
 * @param {typeof import('vscode')} vscode
 * @param {import('vscode').ExtensionContext} context
 * @param {(files: { name: string, content: string }[]) => { severity: 'error' | 'warning', line?: number, message: string }[]} diagnose
 *   the package's `diagnose`, bundled into `diagnose.js` by `npm run build:ext`
 */
function registerDiagnostics(vscode, context, diagnose) {
  const collection = vscode.languages.createDiagnosticCollection('brand-intent');

  /** @param {import('vscode').TextDocument} document */
  function check(document) {
    if (!document.languageId.startsWith(LANGUAGE)) return;
    const kind = `.${document.languageId.slice(LANGUAGE.length)}`;
    const base = document.fileName.split(/[\\/]/).pop() ?? '';
    // The parsers go by the extension; a file without it (an untitled one) gets it from the language
    const name = base.endsWith(kind) ? base : `${base}${kind}`;
    collection.set(document.uri, diagnose([{ name, content: document.getText() }]).map(problem => {
      // A problem of the whole file (a missing key) has no line: it stands on the first
      const index = Math.min(Math.max((problem.line ?? 1) - 1, 0), document.lineCount - 1);
      const line = document.lineAt(index);
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(index, line.firstNonWhitespaceCharacterIndex, index, line.text.length),
        problem.message,
        problem.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
      );
      diagnostic.source = 'brand-intent';
      return diagnostic;
    }));
  }

  context.subscriptions.push(
    collection,
    vscode.workspace.onDidOpenTextDocument(check),
    vscode.workspace.onDidChangeTextDocument(event => check(event.document)),
    vscode.workspace.onDidCloseTextDocument(document => collection.delete(document.uri)),
  );
  vscode.workspace.textDocuments.forEach(check);
}

module.exports = { registerDiagnostics };
