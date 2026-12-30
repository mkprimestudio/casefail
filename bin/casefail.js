#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const SOURCE_EXT = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.vue', '.svelte']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', 'coverage', '.cache', 'vendor']);
const RESOLVE_SUFFIXES = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.vue', '.svelte', '.json'];
const INDEX_FILES = ['index.js', 'index.jsx', 'index.ts', 'index.tsx', 'index.mjs', 'index.cjs'];

const USAGE = `casefail - find imports that only work on a case-insensitive filesystem.

Your Mac and Windows machines do not care about capital letters. Your Linux CI does.
This walks your source files, resolves every relative import the way the bundler would,
and tells you where the name on disk differs in case from the name in the import.

Usage:
  casefail [paths...]        Default: the current folder
  casefail --json            Machine readable output
  casefail --ignore a,b      Extra folders to skip

Exit code 1 when at least one import breaks on a case-sensitive filesystem, 0 when clean.`;

function parseArgs(argv) {
  const opts = { paths: [], ignore: [], json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--version' || arg === '-v') opts.version = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--ignore') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value after --ignore');
      opts.ignore.push(...value.split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('-')) throw new Error('Unknown option: ' + arg);
    else opts.paths.push(arg);
  }
  if (opts.paths.length === 0) opts.paths.push('.');
  return opts;
}

function walk(target, skip, files = []) {
  let stat;
  try { stat = fs.statSync(target); } catch { return files; }
  if (stat.isFile()) { files.push(target); return files; }
  let entries;
  try { entries = fs.readdirSync(target, { withFileTypes: true }); } catch { return files; }
  for (const entry of entries) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) {
      if (skip.has(entry.name)) continue;
      walk(full, skip, files);
    } else if (entry.isFile() && SOURCE_EXT.has(path.extname(entry.name).toLowerCase())) {
      files.push(full);
    }
  }
  return files;
}

const IMPORT_PATTERNS = [
  /(?:^|[^.\w$])import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
  /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /(?:^|[^.\w$])export\s+(?:[\s\S]*?\s+from\s+)['"]([^'"]+)['"]/g,
  /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g
];

function specifiers(text) {
  const found = [];
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const offset = match[0].lastIndexOf(match[1]);
      found.push({ spec: match[1], index: match.index + (offset >= 0 ? offset : 0) });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === '\n') line++;
  return line;
}

function listDir(dir) {
  try { return fs.readdirSync(dir); } catch { return null; }
}

/** Returns { status: 'ok'|'case'|'missing', actual?: string, at?: number } */
function resolveCase(fromDir, spec) {
  const parts = spec.split('/');
  let current = fromDir;
  let actualSoFar = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === '' || part === '.') continue;
    if (part === '..') { current = path.dirname(current); actualSoFar.push('..'); continue; }
    const entries = listDir(current);
    if (entries === null) return { status: 'missing' };
    const isLast = i === parts.length - 1;
    if (isLast) {
      if (entries.includes(part)) {
        if (isDirectory(path.join(current, part))) {
          actualSoFar.push(part);
          const inside = listDir(path.join(current, part)) || [];
          return INDEX_FILES.some((f) => inside.includes(f)) ? { status: 'ok' } : { status: 'missing' };
        }
        actualSoFar.push(part);
        return { status: 'ok' };
      }
      for (const suffix of RESOLVE_SUFFIXES.slice(1)) {
        const candidate = part + suffix;
        if (entries.includes(candidate)) {
          actualSoFar.push(candidate);
          return { status: 'ok' };
        }
        const near = entries.find((e) => e.toLowerCase() === candidate.toLowerCase());
        if (near) {
          actualSoFar.push(near);
          return { status: 'case', actual: actualSoFar.join('/'), at: i };
        }
      }
      const lowerPart = part.toLowerCase();
      const folder = entries.find((e) => e.toLowerCase() === lowerPart && isDirectory(path.join(current, e)));
      if (folder) {
        actualSoFar.push(folder);
        return { status: 'case', actual: actualSoFar.concat(parts.slice(i + 1)).join('/'), at: i };
      }
      return { status: 'missing' };
    }
    const exact = entries.includes(part);
    if (exact) { actualSoFar.push(part); current = path.join(current, part); continue; }
    const lower = part.toLowerCase();
    const near = entries.find((e) => e.toLowerCase() === lower && isDirectory(path.join(current, e)));
    if (near) {
      actualSoFar.push(near);
      current = path.join(current, near);
      return { status: 'case', actual: actualSoFar.concat(parts.slice(i + 1)).join('/'), at: i };
    }
    return { status: 'missing' };
  }
  return { status: 'ok' };
}

function isDirectory(target) {
  try { return fs.statSync(target).isDirectory(); } catch { return false; }
}

function scan(options) {
  const cwd = options.cwd || process.cwd();
  const skip = new Set([...SKIP_DIRS, ...(options.ignore || [])]);
  const files = [];
  for (const target of options.paths || ['.']) {
    const full = path.resolve(cwd, target);
    if (isDirectory(full)) walk(full, skip, files);
    else if (fs.existsSync(full)) files.push(full);
  }
  const problems = [];
  for (const file of files) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const { spec, index } of specifiers(text)) {
      if (!spec.startsWith('.')) continue;
      const result = resolveCase(path.dirname(file), spec);
      if (result.status !== 'case') continue;
      const actual = spec.startsWith('./') ? './' + result.actual : result.actual;
      problems.push({
        file: path.relative(cwd, file),
        line: lineOf(text, index),
        spec,
        actual
      });
    }
  }
  return { files: files.length, problems };
}

function format(result) {
  if (result.problems.length === 0) {
    return `OK: ${result.files} source files, every relative import matches the name on disk.`;
  }
  const lines = result.problems.map((p) =>
    `${p.file}:${p.line}  ${p.spec}  ->  on disk: ${p.actual}`);
  lines.push(`FAIL: ${result.problems.length} import(s) will break on a case-sensitive filesystem (Linux CI).`);
  return lines.join('\n');
}

function main(argv, options = {}) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    process.stderr.write('casefail: ' + error.message + '\n\n' + USAGE + '\n');
    return 2;
  }
  if (opts.help) { process.stdout.write(USAGE + '\n'); return 0; }
  if (opts.version) { process.stdout.write(require('../package.json').version + '\n'); return 0; }
  const result = scan({ ...opts, cwd: options.cwd });
  const out = opts.json ? JSON.stringify(result, null, 2) : format(result);
  if (!options.silent) process.stdout.write(out + '\n');
  return result.problems.length > 0 ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { parseArgs, specifiers, resolveCase, scan, format, main };
