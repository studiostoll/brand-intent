#!/usr/bin/env node

import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, readdirSync, statSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createInterface } from 'readline';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PKG_ROOT = resolve(__dirname, '..');

const SKILL_FILES = ['brand-intent.md', 'brief.md'];

// ── Harness detection ──

const HARNESSES = [
  { id: 'claude',  label: 'Claude Code',      dir: '.claude/commands' },
  { id: 'cursor',  label: 'Cursor',           dir: '.cursor/rules' },
  { id: 'gemini',  label: 'Gemini CLI',       dir: '.gemini' },
  { id: 'copilot', label: 'VS Code Copilot',  dir: '.github/copilot-instructions' },
];

function detectHarnesses(cwd) {
  return HARNESSES.filter(h => {
    const parent = h.dir.split('/')[0];
    return existsSync(join(cwd, parent));
  });
}

// ── Readline ──

let _rl;
function rl() {
  if (!_rl) {
    _rl = createInterface({ input: process.stdin, output: process.stdout });
  }
  return _rl;
}
function closeRl() {
  if (_rl) { _rl.close(); _rl = null; }
}

function ask(q) {
  return new Promise((res) => rl().question(q, res));
}

// ── File operations ──

function copyDirRecursive(src, dest) {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src)) {
    const srcPath = join(src, entry);
    const destPath = join(dest, entry);
    if (statSync(srcPath).isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      copyFileSync(srcPath, destPath);
    }
  }
}

function scaffoldExample(targetDir) {
  const src = join(PKG_ROOT, 'examples', 'krume');
  const dest = join(targetDir, 'examples', 'krume');
  copyDirRecursive(src, dest);
  console.log('  \u2713 examples/krume/ \u2014 reference implementation (identity, brand, format, purpose, composition, story, time, place, person, group, work)');
}

// ── Install skill ──

async function installSkills(cwd) {
  const skills = SKILL_FILES.map(name => {
    const path = join(PKG_ROOT, 'skills', name);
    if (!existsSync(path)) {
      console.error('Error: skill file not found at', path);
      process.exit(1);
    }
    return { name, content: readFileSync(path, 'utf-8') };
  });

  let harnesses = detectHarnesses(cwd);

  if (harnesses.length === 0) {
    console.log('  Which AI tools do you use?\n');
    HARNESSES.forEach((h, i) => {
      console.log(`  ${i + 1}) ${h.label}`);
    });
    console.log(`  ${HARNESSES.length + 1}) all of the above`);
    console.log('');
    const answer = await ask(`  Choose [1-${HARNESSES.length + 1}]: `);
    const idx = parseInt(answer, 10) - 1;
    if (idx === HARNESSES.length) {
      harnesses = HARNESSES;
    } else if (idx >= 0 && idx < HARNESSES.length) {
      harnesses = [HARNESSES[idx]];
    } else {
      harnesses = [HARNESSES[0]];
    }
  }

  for (const { label, dir } of harnesses) {
    const target = join(cwd, dir);
    mkdirSync(target, { recursive: true });
    for (const { name, content } of skills) {
      const dest = join(target, name);
      writeFileSync(dest, content, 'utf-8');
      console.log(`  ✓ ${label} — ${dir}/${name}`);
    }
  }

  return harnesses;
}

// ── CLI entry point ──

const args = process.argv.slice(2);
const command = args[0];
const cwd = process.cwd();

const pkg = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf-8'));
console.log(`Brand Intent v${pkg.version}\n`);

// ── media and check: from the bundled checker (cli/check.ts → cli/check.mjs) ──

if (command === 'photos') {
  console.log('  brand-intent photos is brand-intent media since v0.52: photos live in media/photos/, videos in media/videos/.\n');
  process.exit(1);
}

if (command === 'media') {
  const { mediaIndexText, MEDIA_KINDS } = await import('./check.mjs');
  const check = args.includes('--check');
  const dirs = args.slice(1).filter(a => a !== '--check');
  let stale = 0;
  for (const dir of dirs.length ? dirs : ['.']) {
    let found = false;
    for (const { kind, folder, extensions } of MEDIA_KINDS) {
      const mediaDir = join(resolve(cwd, dir), folder);
      if (!existsSync(mediaDir)) continue;
      found = true;
      const indexFile = join(mediaDir, 'index.json');
      const skipped = [];
      const next = mediaIndexText(mediaDir, extensions, skipped);
      for (const s of skipped) console.log(`  ! ${dir}/${folder}/${s}: not a ${kind}, left out`);
      const current = existsSync(indexFile) ? readFileSync(indexFile, 'utf-8') : '';
      if (current === next) { console.log(`  ✓ ${dir}: ${folder}/index.json is current`); continue; }
      if (check) { console.log(`  ✗ ${dir}: ${folder}/index.json is out of date; run brand-intent media ${dir}`); stale++; continue; }
      writeFileSync(indexFile, next, 'utf-8');
      console.log(`  ✓ ${dir}: ${folder}/index.json written (${JSON.parse(next).length} ${kind}s)`);
    }
    if (!found) console.log(`  - ${dir}: no media/photos/ or media/videos/ folder`);
  }
  process.exit(stale ? 1 : 0);
}

if (command === 'check') {
  const { checkFolder } = await import('./check.mjs');
  const dirs = args.slice(1);
  let failed = 0;
  for (const dir of dirs.length ? dirs : ['.']) {
    const { errors, warnings, counts } = checkFolder(resolve(cwd, dir), dir);
    const files = Object.entries(counts).map(([ext, n]) => `${n} .${ext}`).join(', ');
    for (const w of warnings) console.log(`  ! ${w}`);
    for (const e of errors) console.log(`  ✗ ${e}`);
    if (errors.length) { failed++; console.log(`  ✗ ${dir}: ${errors.length} problem${errors.length === 1 ? '' : 's'} (${files})`); }
    else console.log(`  ✓ ${dir}: ${files || 'no Brand Intent files'}${warnings.length ? `, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}`);
  }
  process.exit(failed ? 1 : 0);
}

if (command && command !== 'init' && command !== 'install-skills' && command !== '--help' && command !== '-h') {
  console.log(`  Unknown command: ${command}\n`);
}

if (!command || command === '--help' || command === '-h') {
  console.log('Usage:');
  console.log('  brand-intent init              Install the Brand Intent and Brief skills for your AI agent');
  console.log('  brand-intent install-skills     Same as init (alias)');
  console.log('  brand-intent media [folder…]    Write media/photos/index.json and media/videos/index.json: the files below them (--check: only compare)');
  console.log('  brand-intent check [folder…]    Check a brand folder: every file parses and the files fit each other');
  console.log('');
  console.log('Example:');
  console.log('  npx brand-intent init');
  process.exit(0);
}

// Ask for project folder
console.log('  Brand Intent \u2014 What a brand means. Authored, structured, shared.\n');
const folder = await ask('  Project folder (. for current directory): ');
const targetDir = resolve(cwd, folder.trim() || '.');
if (targetDir !== cwd) {
  mkdirSync(targetDir, { recursive: true });
}
console.log('\n  This will:');
console.log('  \u2014 Copy the Krume bakery reference into examples/krume/');
console.log('  \u2014 Install the Brand Intent and Brief skills for your AI agent\n');
const proceed = await ask('  Proceed? (Y/n) ');
if (proceed.trim().toLowerCase() === 'n') {
  closeRl();
  process.exit(0);
}
console.log('');

scaffoldExample(targetDir);
await installSkills(targetDir);
closeRl();

console.log('\n  Done. Now open your AI agent and try:\n');
console.log('    "Onboard my brand"');
console.log('    "Show me the Krume bakery example"');
console.log('\n  Skill commands:\n');
console.log('    /brand-intent onboard     Create your brand through a guided interview');
console.log('    /brand-intent example     Scaffold the Krume reference implementation');
console.log('    /brand-intent validate    Validate content against your brand rules');
console.log('    /brand-intent             Discover brand files and available purposes');
console.log('    /brief                    Generate a portable brand brief');
console.log('');
