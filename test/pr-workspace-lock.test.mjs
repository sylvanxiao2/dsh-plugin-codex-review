import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

// Regression: a workspace can be locked on Windows when an orphaned process
// (for example a headless browser left behind by an earlier fix round's smoke
// test) still has it as its current directory. Preparing a new job for the
// same PR must not fail with EBUSY on rmdir; it should clone a fresh sibling
// workspace and leave the locked directory untouched.

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-workspace-lock-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let lockChild = null;

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    }, { once: true });
  });
}

function makeRepo(name) {
  const seed = path.join(root, `${name}-seed`);
  const bare = path.join(root, `${name}.git`);
  execFileSync('git', ['init', '-b', 'main', seed], { stdio: 'ignore' });
  git(seed, ['config', 'user.name', 'Test Author']);
  git(seed, ['config', 'user.email', 'author@example.test']);
  git(seed, ['config', 'commit.gpgsign', 'false']);
  execFileSync('git', ['init', '--bare', bare], { stdio: 'ignore' });
  git(seed, ['remote', 'add', 'origin', bare]);
  writeFileSync(path.join(seed, 'README.md'), '# demo\n', 'utf8');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'chore: initial commit']);
  const baseSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['checkout', '-b', 'fix/add']);
  mkdirSync(path.join(seed, 'src'), { recursive: true });
  writeFileSync(path.join(seed, 'src', 'math.js'), 'export function add(a, b) {\n  return a - b;\n}\n', 'utf8');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'fix: change add helper']);
  const headSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['push', 'origin', 'main', 'fix/add']);
  git(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  return { seed, bare, baseSha, headSha };
}

const PR_DIFF = [
  'diff --git a/src/math.js b/src/math.js',
  'new file mode 100644',
  '--- /dev/null',
  '+++ b/src/math.js',
  '@@ -0,0 +1,3 @@',
  '+export function add(a, b) {',
  '+  return a - b;',
  '+}',
  '',
].join('\n');

function makeForge(repo) {
  const state = { headSha: repo.headSha, submissions: [] };
  return {
    changeRequestFromUrl(raw) {
      const match = String(raw || '').match(/^https:\/\/github\.com\/acme\/demo\/pull\/(\d+)(?:[/?#].*)?$/);
      if (!match) return undefined;
      return {
        repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' },
        number: Number(match[1]),
      };
    },
    changeRequestUrl(ref) {
      return `https://github.com/${ref.repository.owner}/${ref.repository.name}/pull/${ref.number}`;
    },
    async fetchChecks(ref) {
      return {
        headSha: state.headSha,
        title: `fix: add helper (PR #${ref.number})`,
        url: `https://github.com/acme/demo/pull/${ref.number}`,
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/add',
        baseBranch: 'main',
        baseSha: repo.baseSha,
        additions: 3,
        deletions: 0,
      };
    },
    async diff() { return PR_DIFF; },
    async readDescription() { return { body: 'This PR adds an add helper.' }; },
    async submitReview(ref, request, signal) {
      state.submissions.push({ ref, request });
      await delay(5, signal);
      return { ok: true, url: `https://github.com/acme/demo/pull/${ref.number}#pullrequestreview-${1000 + state.submissions.length}` };
    },
  };
}

const issue = {
  severity: 'high',
  title: 'add 返回差值',
  file: 'src/math.js',
  line: 2,
  description: 'add(2, 3) 返回 -1 而不是 5。',
  suggestion: '改回 a + b。',
};
const issueReview = { verdict: 'issues', summary: 'add 的实现存在阻塞缺陷', findings: [issue] };
const cleanReview = { verdict: 'clean', summary: '修复已通过复审。', findings: [] };
const goodFix = {
  summary: '把减法改回加法',
  edits: [{ file: 'src/math.js', oldText: '  return a - b;', newText: '  return a + b;' }],
};

function makeLlm({ reviews, fixes = [] }) {
  const calls = [];
  const reviewQueue = [...reviews];
  const fixQueue = [...fixes];
  return {
    calls,
    stream(request) {
      return (async function* () {
        await delay(10, request.signal);
        const system = String(request.system || '');
        let payload;
        if (system.includes('fixing blocking code review findings')) {
          if (fixQueue.length === 0) throw new Error('fake LLM: unexpected fix call');
          payload = fixQueue.shift();
          calls.push({ kind: 'fix', request });
        } else {
          if (reviewQueue.length === 0) throw new Error('fake LLM: unexpected review call');
          payload = reviewQueue.shift();
          calls.push({ kind: 'review', request });
        }
        const text = JSON.stringify(payload);
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'block-end', index: 0, block: { type: 'text', text } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

function makeService(name, { forge, llm }) {
  const service = new ReviewService({
    config: { engine: 'auto', autoFix: true, prAutoFix: true },
    forge,
    llm,
    stateRoot: path.join(root, `state-${name}`),
    logger: { warn() {}, error() {} },
  });
  service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
  return service;
}

async function waitTerminal(service, url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await service.statusPr(url, { waitSeconds: 1 });
    if (snapshot && snapshot.status !== 'running' && !snapshot.commenting
      && !['none', 'pending'].includes(snapshot.commentStatus)) return snapshot;
    await delay(20);
  }
  throw new Error(`Timed out waiting for terminal PR review: ${JSON.stringify(snapshot && { status: snapshot.status, phase: snapshot.phase, message: snapshot.message, error: snapshot.error, commentStatus: snapshot.commentStatus })}`);
}

try {
  const repo = makeRepo('lock');
  const url = 'https://github.com/acme/demo/pull/401';
  const forge = makeForge(repo);
  const llm = makeLlm({ reviews: [issueReview, cleanReview], fixes: [goodFix] });
  const service = makeService('lock', { forge, llm });
  try {
    await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
    const final = await waitTerminal(service, url);
    assert.equal(final.status, 'clean');
    assert.equal(final.fixRounds.length, 1);
    const job = service.prJobs.get(url);
    assert(job, 'job should be retained in memory');
    const oldWorkspace = final.workspaceDir;
    assert.equal(oldWorkspace, path.join(job.dir, 'workspace'));
    assert.equal(existsSync(oldWorkspace), true);

    // Simulate a leaked process holding the old workspace as its cwd. On
    // Windows this makes rmdir fail with EBUSY; on POSIX removal still works.
    lockChild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      cwd: oldWorkspace,
      stdio: 'ignore',
      windowsHide: true,
    });
    await delay(500);

    await service.preparePrWorkspace(job, job.pr);
    const newWorkspace = job.workspaceDir;
    const expectedHead = job.pr.headSha;
    assert.notEqual(expectedHead, repo.headSha, 'the pushed fix commit should have advanced the PR head');
    assert.equal(git(newWorkspace, ['rev-parse', 'HEAD']), expectedHead);
    assert.equal(git(newWorkspace, ['status', '--porcelain']), '');
    assert.match(git(newWorkspace, ['show', 'HEAD:src/math.js']), /return a \+ b;/);

    if (process.platform === 'win32') {
      assert.notEqual(newWorkspace, oldWorkspace, 'locked workspace must not be reused or deleted');
      assert.match(path.basename(newWorkspace), /^workspace-/);
      assert.equal(existsSync(oldWorkspace), true, 'locked old workspace must stay untouched');
      assert.equal(git(oldWorkspace, ['rev-parse', 'HEAD']), expectedHead, 'old workspace content must remain intact');
      assert.match(job.logs.join('\n'), /旧 PR 工作副本被其他进程占用/);
      console.log('PASS PR workspace lock: locked workspace falls back to a fresh sibling clone and clones the PR head');
    } else {
      assert.equal(newWorkspace, oldWorkspace);
      console.log('PASS PR workspace lock: workspace is recreated on a platform that allows removing an in-use directory');
    }
  } finally {
    service.dispose();
  }
} finally {
  if (lockChild) {
    try { lockChild.kill(); } catch { /* already exited */ }
    await delay(400);
  }
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
}
