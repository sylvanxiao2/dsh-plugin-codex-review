import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ReviewService } from '../review-service.js';

// 本地代码审查必须默认打开当前会话的仓库：忽略旧版本遗留的全局路径，
// 支持“外层工作目录 + 唯一 Git 子项目”，并明确拒绝把远端链接当成本地目录。
const root = mkdtempSync(path.join(os.tmpdir(), 'codex-review-local-repo-'));
const service = new ReviewService({ stateRoot: path.join(root, 'state') });

function makeRepo(dir) {
  mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-b', 'feat/local-review', dir], { stdio: 'ignore' });
  writeFileSync(path.join(dir, 'app.js'), 'export const value = 1;\n', 'utf8');
  execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
}

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing function ${name}`);
  let depth = 0;
  let opened = false;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '{') {
      depth += 1;
      opened = true;
    } else if (source[index] === '}') {
      depth -= 1;
      if (opened && depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

let passed = 0;
function pass(name) {
  passed += 1;
  console.log(`PASS local repo path ${name}`);
}

try {
  const singleRoot = path.join(root, 'workspace');
  const nestedRepo = path.join(singleRoot, 'codex-review');
  mkdirSync(singleRoot, { recursive: true });
  writeFileSync(path.join(singleRoot, 'README.md'), '# outer workspace\n', 'utf8');
  makeRepo(nestedRepo);

  const nested = await service.resolveRepo(singleRoot);
  assert.equal(nested, nestedRepo);
  pass('outer non-Git workspace selects its single nested Git repository');

  const quoted = await service.resolveRepo(`"${nestedRepo}"`);
  assert.equal(quoted, nestedRepo);
  pass('explicit local repository path and quoted path remain supported');

  for (const remote of [
    'https://github.com/sylvanxiao2/dsh-plugin-codex-review.git',
    'git@github.com:sylvanxiao2/dsh-plugin-codex-review.git',
    'ssh://git@github.com/sylvanxiao2/dsh-plugin-codex-review.git',
    'github.com/sylvanxiao2/dsh-plugin-codex-review',
  ]) {
    await assert.rejects(
      () => service.resolveRepo(remote),
      (error) => /只能填写本地 Git 仓库目录/.test(error.message) && /不能填写 GitHub 等远端链接/.test(error.message),
    );
  }
  pass('remote links are rejected with local-directory guidance');

  const multipleRoot = path.join(root, 'multi');
  makeRepo(path.join(multipleRoot, 'one'));
  makeRepo(path.join(multipleRoot, 'two'));
  await assert.rejects(
    () => service.resolveRepo(multipleRoot),
    (error) => /检测到多个子仓库/.test(error.message) && /one/.test(error.message) && /two/.test(error.message),
  );
  pass('multiple nested repositories are never guessed');

  const emptyRoot = path.join(root, 'empty');
  mkdirSync(emptyRoot, { recursive: true });
  await assert.rejects(
    () => service.resolveRepo(emptyRoot),
    (error) => /不是 Git 仓库或无法访问/.test(error.message) && /本地 Git 仓库目录/.test(error.message),
  );
  const missingRoot = path.join(root, 'missing');
  await assert.rejects(
    () => service.resolveRepo(missingRoot),
    (error) => /不是 Git 仓库或无法访问/.test(error.message),
  );
  pass('missing or non-Git directories keep an actionable error');

  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  const storage = new Map([
    ['codex-review:repoPath', 'C:\\Users\\a\\Documents\\deleted-workspace\\.tmp-real-review-repo'],
    ['codex-review:repoPath:session-a', 'D:\\work\\repo-a'],
  ]);
  const fakeWindow = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  };
  const helpers = new Function(
    'window',
    `${extractFunction(client, 'repoStorageKey')}\n${extractFunction(client, 'readStoredRepo')}\n${extractFunction(client, 'isRepoPathError')}\n${extractFunction(client, 'defaultRepoInput')}\n${extractFunction(client, 'normalizeRepoOverride')}\nreturn { repoStorageKey, readStoredRepo, isRepoPathError, defaultRepoInput, normalizeRepoOverride };`,
  )(fakeWindow);
  assert.equal(helpers.readStoredRepo('session-a'), 'D:\\work\\repo-a');
  assert.equal(helpers.readStoredRepo('session-b'), '', 'legacy cross-session path must be ignored');
  assert.equal(helpers.readStoredRepo(undefined), '');
  assert.equal(helpers.repoStorageKey('session-a'), 'codex-review:repoPath:session-a');
  assert.equal(helpers.isRepoPathError('「仓库路径」只能填写本地 Git 仓库目录，不能填写 GitHub 等远端链接。'), true);
  assert.equal(helpers.isRepoPathError('当前目录不是 Git 仓库或无法访问：D:\\missing'), true);
  assert.equal(helpers.isRepoPathError('网络请求超时'), false);
  pass('client reads repository paths only from the current session scope');

  assert.equal(helpers.defaultRepoInput('', 'D:\\workspace'), 'D:\\workspace');
  assert.equal(helpers.defaultRepoInput('D:\\work\\repo-a', 'D:\\workspace'), 'D:\\work\\repo-a');
  assert.equal(helpers.normalizeRepoOverride('  D:\\workspace  ', 'D:\\workspace'), '');
  assert.equal(helpers.normalizeRepoOverride('', 'D:\\workspace'), '');
  assert.equal(helpers.normalizeRepoOverride('D:\\work\\repo-a', 'D:\\workspace'), 'D:\\work\\repo-a');
  assert.equal(helpers.normalizeRepoOverride('/work/app', '/work/App'), '/work/app');
  pass('panel shows session cwd by default and stores only explicit overrides');

  assert.doesNotMatch(client, /localStorage\.getItem\(\s*['"]codex-review:repoPath['"]\s*\)/);
  assert.match(client, /localStorage\.removeItem\(\s*['"]codex-review:repoPath['"]\s*\)/);
  assert.match(client, /useState\(\(\) => defaultRepoInput\(readStoredRepo\(sessionId\), sessionCwd\)\)/);
  assert.match(client, /if \(repoPath && repoSelection\.fromStorage && !switchingRef\.current\) \{[\s\S]*?setRepoPath\(''\);[\s\S]*?return;/);
  assert.match(client, /placeholder: '默认使用当前会话工作区，可填写其他本地 Git 仓库目录'/);
  assert.match(client, /key:\s*sessionId,\s*sessionId,/);
  pass('client clears legacy and invalid stored overrides before falling back to session cwd');

  assert.doesNotMatch(client, /if \(!result\) \{\s*if \(!silent\) setError\('读取状态失败'\);/);
  assert.match(client, /if \(result\) \{\s*setSnapshot\(result\);\s*setNotice\(''\);\s*\} else \{\s*setSnapshot\(null\);\s*\}/);
  pass('empty local state is a valid refresh result');
} finally {
  await service.dispose();
}

console.log(`LOCAL_REPO_PATH_TESTS_PASSED ${passed}`);
