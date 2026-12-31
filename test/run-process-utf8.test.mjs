import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService, runProcess } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-run-process-'));
const node = process.execPath;

// 1. 多字节 UTF-8 字符被管道 chunk 边界切断时，不得被解码成 U+FFFD。
{
  const script = [
    "const buf = Buffer.from('归属待核·场地核对','utf8');",
    'process.stdout.write(buf.subarray(0, 2));',
    'setTimeout(() => process.stdout.write(buf.subarray(2, 11)), 40);',
    'setTimeout(() => process.stdout.write(buf.subarray(11)), 80);',
  ].join('');
  const result = await runProcess(node, ['-e', script], {});
  assert.equal(result.code, 0);
  assert.equal(result.stdout, '归属待核·场地核对');
  assert.equal(result.stdout.includes('\uFFFD'), false, 'split multibyte characters must be buffered across chunks');
  console.log('PASS runProcess buffers split multibyte UTF-8 characters across chunks');
}

// 2. 默认仍保留 stdout 尾部；显式 stdoutFromStart 时保留头部（diff 送审需要）。
{
  const script = "process.stdout.write('abcdefghij')";
  const tail = await runProcess(node, ['-e', script], { maxStdoutChars: 4 });
  assert.equal(tail.stdout, 'ghij');
  const head = await runProcess(node, ['-e', script], { maxStdoutChars: 4, stdoutFromStart: true });
  assert.equal(head.stdout, 'abcd');
  console.log('PASS runProcess stdout limit keeps tail by default and head when stdoutFromStart is set');
}

// 3. prDiffForReview 返回完整 diff 的头部，而不是 240000 字符尾部截断后的中间片段。
{
  const repo = path.join(root, 'repo');
  await fs.mkdir(repo, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
  git('init');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  await fs.writeFile(path.join(repo, 'README.md'), '# base\n');
  git('add', 'README.md');
  git('commit', '-m', 'base');
  const baseSha = git('rev-parse', 'HEAD').toString('utf8').trim();

  await fs.mkdir(path.join(repo, 'docs'), { recursive: true });
  await fs.mkdir(path.join(repo, 'portal'), { recursive: true });
  const lines = ['# 运营数据核对说明', ''];
  for (let i = 0; i < 10000; i++) lines.push(`- 第 ${i} 条：运营数据核对说明，主播归属与流水基线。`);
  await fs.writeFile(path.join(repo, 'docs', 'notes.md'), lines.join('\n') + '\n');
  await fs.writeFile(path.join(repo, 'portal', 'workbench.js'), [
    'function matchesHost(r, filter) {',
    "  if (filter === '归属待核') return r.checkOwner;",
    '  return true;',
    '}',
    '',
  ].join('\n'));
  git('add', 'docs/notes.md', 'portal/workbench.js');
  git('commit', '-m', 'add docs and workbench');

  const raw = execFileSync('git', ['diff', '--find-renames', `${baseSha}...HEAD`], { cwd: repo, maxBuffer: 32 * 1024 * 1024 }).toString('utf8');
  assert.ok(raw.length > 240000, `fixture diff must exceed the legacy 240000 char tail cap (got ${raw.length})`);
  assert.ok(raw.indexOf('function matchesHost') > 240000 - 80000, 'fixture must place workbench.js beyond the legacy visible window');

  const service = new ReviewService({ stateRoot: path.join(root, 'state') });
  const job = { workspaceDir: repo, cancelRequested: false, logs: [] };
  const diff = await service.prDiffForReview(job, { baseSha, baseBranch: 'main' }, 'HEAD');
  assert.equal(diff.length, raw.length, 'full local diff should be preserved for head truncation and accurate char count');
  assert.ok(diff.startsWith('diff --git a/docs/notes.md b/docs/notes.md'), 'diff must start from the first changed file');
  assert.equal(diff.includes('\uFFFD'), false, 'diff must not contain replacement characters');
  assert.ok(diff.includes("if (filter === '归属待核') return r.checkOwner;"), 'Chinese literal in later file must stay intact');
  assert.ok(diff.includes('portal/workbench.js'), 'later files must remain in the full diff before the prompt slices the head');
  console.log(`PASS prDiffForReview keeps full head diff (${diff.length} chars) without UTF-8 corruption`);
}

await fs.rm(root, { recursive: true, force: true });
console.log('RUN_PROCESS_UTF8_TESTS_PASSED');
