import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// package.json#scripts.test 未列入独立用例文件前，由本用例带入 inject 声明回归守卫，
// 确保每次 `npm test` 都实际执行 test/inject-declaration.test.mjs。
import './inject-declaration.test.mjs';

// Release guard: a published tarball only contains package.json#files. A runtime
// module missing from that allow-list works locally but makes the npm package
// fail at import time, so verify the allow-list covers every relative import.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const pkg = JSON.parse(read('package.json'));

assert.equal(pkg.name, 'dsh-plugin-codex-review', 'public npm package name');
assert.equal(pkg.version, '1.0.1');
assert.equal(pkg.license, 'MIT');
assert.notEqual(pkg.private, true, 'publishable package must not be private');
assert.equal(pkg.publishConfig?.access, 'public');
assert.ok(pkg.files.includes('LICENSE'), 'LICENSE is packed');
assert.ok(read('LICENSE').includes('MIT License'), 'MIT license text is present');

const patch = read('cordis.patch.yml');
assert.match(patch, new RegExp(`name: ['"]?${pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]?`), 'bundle patch declares the public package name');
assert.match(patch, /autoFix: false/, 'local auto-fix is read-only by default');
assert.match(patch, /prAutoFix: false/, 'PR auto-fix is read-only by default');
assert.match(patch, /allowReviewBypass: false/);
assert.match(patch, /allowFixBypass: false/);

const packed = new Set();
for (const entry of pkg.files) {
  if (entry === 'locale/*.json') {
    for (const name of fs.readdirSync(path.join(root, 'locale'))) {
      if (name.endsWith('.json')) packed.add(`locale/${name}`);
    }
  } else {
    packed.add(entry.replace(/^\.\//, ''));
  }
}
for (const required of ['index.js', 'client.js', 'review-service.js', 'check-fix-service.js', 'pr-api.js', 'git-service.js', 'redact.js', 'cordis.patch.yml', 'locale/zh.json', 'locale/en.json', 'icon.svg']) {
  assert.ok(packed.has(required), `${required} must be included in package.json#files`);
}
for (const file of packed) {
  assert.ok(fs.existsSync(path.join(root, file)), `packed file exists: ${file}`);
}

const queue = [...packed].filter((file) => file.endsWith('.js'));
const seen = new Set();
const importPattern = /(?:from\s+|import\s*\(\s*)['"](\.\/[^'"]+)['"]/g;
while (queue.length) {
  const file = queue.pop();
  if (seen.has(file)) continue;
  seen.add(file);
  const source = read(file);
  for (const match of source.matchAll(importPattern)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]));
    assert.ok(!target.startsWith('../'), `${file} imports outside package: ${match[1]}`);
    assert.ok(packed.has(target), `${file} imports ${target}, which is missing from package.json#files`);
    assert.ok(fs.existsSync(path.join(root, target)), `${file} import target exists: ${target}`);
    if (target.endsWith('.js')) queue.push(target);
  }
}
for (const exportTarget of ['./index.js', './client.js', './cordis.patch.yml', './package.json', './icon.svg']) {
  assert.ok(fs.existsSync(path.join(root, exportTarget)), `export target exists: ${exportTarget}`);
}

console.log(`PACKAGE_CONTRACT_OK files=${packed.size} runtime_js=${[...seen].filter((file) => file.endsWith('.js')).length}`);
