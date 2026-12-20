import http from 'node:http';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';
import { createPrApiHandler, PR_API_PATH } from '../pr-api.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-history-'));
const service = new ReviewService({
  stateRoot: root,
  config: { engine: 'dsh', prComment: false },
});
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS PR history ${name}${details ? `: ${details}` : ''}`);
}

function snapshotFor({ jobId, url, number, title, status = 'clean', startedAt, summary = '', findings = 1 }) {
  return {
    kind: 'pr',
    jobId,
    prUrl: url,
    forge: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo', number },
    repoPath: '',
    status,
    phase: 'done',
    message: status === 'clean' ? '未发现阻塞问题' : '发现阻塞问题',
    summary,
    engine: 'dsh',
    engineLabel: 'DSH 模型（fake/fake）',
    autoFix: true,
    readOnly: false,
    findings: Array.from({ length: findings }, (_, index) => ({
      severity: index === 0 ? 'high' : 'medium',
      title: `问题 ${index + 1}`,
      file: 'src/math.js',
      line: index + 1,
      description: '问题描述',
      suggestion: '修复建议',
    })),
    blockingFindings: findings > 0 ? [{
      severity: 'high', title: '问题 1', file: 'src/math.js', line: 1, description: '问题描述', suggestion: '修复建议',
    }] : [],
    fixRounds: [{ round: 1 }],
    reviewRounds: [{ verdict: 'issues' }],
    commentStatus: 'published',
    commentUrl: `https://github.com/acme/demo/pull/${number}#issuecomment-1`,
    startedAt,
    updatedAt: startedAt,
    finishedAt: startedAt,
    pr: {
      number,
      title,
      headSha: `sha-${number}`,
      headBranch: 'fix/history',
      baseBranch: 'main',
      author: 'octocat',
      additions: 3,
      deletions: 1,
    },
    logs: ['审查完成'],
  };
}

async function writeSaved(data, { archive = true, state = true } = {}) {
  const dir = service.prStateDir(data.prUrl);
  await fs.mkdir(dir, { recursive: true });
  if (state) {
    await fs.writeFile(path.join(dir, 'state.json'), JSON.stringify(data, null, 2), 'utf8');
  }
  if (archive) {
    await fs.mkdir(path.join(dir, 'history'), { recursive: true });
    await fs.writeFile(path.join(dir, 'history', `${data.jobId}.json`), JSON.stringify(data, null, 2), 'utf8');
  }
  return dir;
}

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function call(base, body) {
  const response = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

try {
  const url11 = 'https://github.com/acme/demo/pull/11';
  const url12 = 'https://github.com/acme/demo/pull/12';
  const first = snapshotFor({
    jobId: 'pr-first', url: url11, number: 11, title: '第一次审查', status: 'clean',
    startedAt: '2026-12-17T10:00:00.000Z', summary: '第一次结论', findings: 0,
  });
  const second = snapshotFor({
    jobId: 'pr-second', url: url11, number: 11, title: '第二次审查', status: 'clean',
    startedAt: '2026-12-17T10:10:00.000Z', summary: '第二次结论',
  });
  const other = snapshotFor({
    jobId: 'pr-other', url: url12, number: 12, title: '另一个 PR', status: 'issues_found',
    startedAt: '2026-12-17T10:20:00.000Z', summary: '另一个 PR 的结论', findings: 2,
  });
  await writeSaved(first);
  await writeSaved(second);
  await writeSaved(other);
  const damagedDir = service.prStateDir('https://github.com/acme/demo/pull/13');
  await fs.mkdir(path.join(damagedDir, 'history'), { recursive: true });
  await fs.writeFile(path.join(damagedDir, 'history', 'pr-damaged.json'), '{not json', 'utf8');

  const listed = await service.listPrHistory();
  assert.equal(listed.total, 3);
  assert.deepEqual(listed.history.map((item) => item.jobId), ['pr-other', 'pr-second', 'pr-first']);
  assert.equal(listed.history[0].prUrl, url12);
  assert.equal(listed.history[0].number, 12);
  assert.equal(listed.history[0].blockingCount, 1);
  assert.equal(listed.history[0].fixRounds, 1);
  assert.equal(listed.history[1].summary, '第二次结论');
  pass('lists every saved run newest first and ignores damaged files', `total=${listed.total}`);

  const limited = await service.listPrHistory({ limit: 2 });
  assert.equal(limited.history.length, 2);
  assert.equal(limited.total, 3);
  pass('respects limit while keeping total');

  const detail = await service.getPrHistoryEntry('pr-first');
  assert.equal(detail.prUrl, url11);
  assert.equal(detail.title || detail.pr.title, '第一次审查');
  assert.equal(detail.findings.length, 0);
  assert.equal(detail.commentStatus, 'published');
  pass('opens an archived review detail', detail.jobId);

  const running = snapshotFor({
    jobId: 'pr-running', url: 'https://github.com/acme/demo/pull/14', number: 14,
    title: '被中断的审查', status: 'running', startedAt: '2026-12-17T10:30:00.000Z',
  });
  await writeSaved(running, { archive: false });
  const interrupted = await service.getPrHistoryEntry('pr-running');
  assert.equal(interrupted.status, 'interrupted');
  assert.equal(interrupted.phase, 'done');
  assert.match(interrupted.message, /中断/);
  pass('normalizes an orphaned running state to interrupted');

  const { server, base } = await listen(createPrApiHandler(service));
  try {
    const historyResponse = await call(base, { action: 'history' });
    assert.equal(historyResponse.status, 200);
    assert.equal(historyResponse.json.ok, true);
    assert.equal(historyResponse.json.total, 4);
    assert.equal(historyResponse.json.history.length, 4);

    const detailResponse = await call(base, { action: 'history-detail', jobId: 'pr-other' });
    assert.equal(detailResponse.status, 200);
    assert.equal(detailResponse.json.ok, true);
    assert.equal(detailResponse.json.snapshot.jobId, 'pr-other');

    const missingResponse = await call(base, { action: 'history-detail' });
    assert.equal(missingResponse.status, 400);

    const unknownResponse = await call(base, { action: 'history-detail', jobId: 'pr-missing' });
    assert.equal(unknownResponse.status, 404);

    const methodResponse = await fetch(base, { method: 'GET' });
    assert.equal(methodResponse.status, 405);

    pass('history API serves list/detail and validates requests', `path=${PR_API_PATH}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  const saved = snapshotFor({
    jobId: 'pr-save-check', url: 'https://github.com/acme/demo/pull/15', number: 15,
    title: '写入测试', startedAt: '2026-12-17T10:40:00.000Z',
  });
  saved.dir = service.prStateDir(saved.prUrl);
  await service.save(saved);
  const archivePath = path.join(saved.dir, 'history', 'pr-save-check.json');
  assert.equal((await fs.readFile(archivePath, 'utf8')).includes('"jobId": "pr-save-check"'), true);
  pass('save() archives each PR run separately');

  console.log(`PR history tests: ${passed} passed`);
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
