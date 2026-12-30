'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { specifiers, resolveCase, scan, main } = require('../bin/casefail.js');

function tree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casefail-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return dir;
}

test('extracts import, require and re-export specifiers', () => {
  const text = `import a from './a';\nconst b = require('./b');\nimport('./c');\nexport { x } from './d';\n`;
  const specs = specifiers(text).map((s) => s.spec);
  assert.deepStrictEqual(specs, ['./a', './b', './c', './d']);
});

test('a folder whose case differs is a failure', () => {
  const dir = tree({ 'src/Utils/helper.js': '', 'src/main.js': '' });
  const result = resolveCase(path.join(dir, 'src'), './Utils/helper');
  assert.strictEqual(result.status, 'ok');
  const wrong = resolveCase(path.join(dir, 'src'), './utils/helper');
  assert.strictEqual(wrong.status, 'case');
  assert.strictEqual(wrong.actual, 'Utils/helper');
});

test('a file whose case differs is a failure', () => {
  const dir = tree({ 'src/utils/Helper.js': '', 'src/main.js': '' });
  const result = resolveCase(path.join(dir, 'src'), './utils/helper');
  assert.strictEqual(result.status, 'case');
  assert.strictEqual(result.actual, 'utils/Helper.js');
});

test('extensionless imports resolve through the real extension', () => {
  const dir = tree({ 'src/util.ts': '', 'src/main.js': '' });
  assert.strictEqual(resolveCase(path.join(dir, 'src'), './util').status, 'ok');
  assert.strictEqual(resolveCase(path.join(dir, 'src'), './Util').status, 'case');
});

test('a folder import resolves to its index file', () => {
  const dir = tree({ 'src/Button/index.tsx': '', 'src/main.js': '' });
  assert.strictEqual(resolveCase(path.join(dir, 'src'), './Button').status, 'ok');
  assert.strictEqual(resolveCase(path.join(dir, 'src'), './button').status, 'case');
});

test('missing files are not case failures', () => {
  const dir = tree({ 'src/main.js': '' });
  assert.strictEqual(resolveCase(path.join(dir, 'src'), './nope').status, 'missing');
});

test('scan finds the bad import with its file and line', () => {
  const dir = tree({
    'src/Utils/helper.js': 'export default 1;\n',
    'src/main.js': "import x from './Utils/helper';\nimport y from './utils/helper';\n"
  });
  const result = scan({ cwd: dir, paths: ['src'] });
  assert.strictEqual(result.problems.length, 1);
  assert.strictEqual(result.problems[0].line, 2);
  assert.strictEqual(result.problems[0].file, path.join('src', 'main.js'));
  assert.strictEqual(result.problems[0].actual, './Utils/helper');
});

test('package imports and absolute paths are left alone', () => {
  const dir = tree({ 'src/main.js': "import react from 'react';\nimport fs from 'node:fs';\n" });
  const result = scan({ cwd: dir, paths: ['src'] });
  assert.strictEqual(result.problems.length, 0);
});

test('node_modules and build output are skipped', () => {
  const dir = tree({
    'node_modules/pkg/Util.js': '',
    'node_modules/pkg/index.js': "require('./util');\n",
    'src/main.js': 'export default 1;\n'
  });
  const result = scan({ cwd: dir, paths: ['.'] });
  assert.strictEqual(result.problems.length, 0);
});

test('exit codes: 0 clean, 1 on a case failure, 2 on bad arguments', () => {
  const dir = tree({
    'src/Utils/helper.js': '',
    'src/main.js': "import x from './utils/helper';\n"
  });
  assert.strictEqual(main(['--json'], { cwd: dir, silent: true }), 1);
  const clean = tree({ 'src/utils/helper.js': '', 'src/main.js': "import x from './utils/helper';\n" });
  assert.strictEqual(main(['--json'], { cwd: clean, silent: true }), 0);
  assert.strictEqual(main(['--nope'], { silent: true }), 2);
});
