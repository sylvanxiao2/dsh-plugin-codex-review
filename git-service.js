import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const DEFAULT_TIMEOUT = 120000;

function gitEnv() {
  return { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
}

function cleanError(error, fallback) {
  const stderr = String(error?.stderr || '').trim();
  const stdout = String(error?.stdout || '').trim();
  const detail = stderr || stdout || error?.message || String(error);
  const wrapped = new Error(detail);
  wrapped.code = error?.code;
  wrapped.stderr = stderr;
  wrapped.stdout = stdout;
  wrapped.cause = error;
  if (!detail) wrapped.message = fallback;
  return wrapped;
}

export class GitService {
  constructor(repoPath) {
    this.repoPath = repoPath;
    this.cwd = repoPath;
  }

  runGit(...args) {
    return this.execGit(args, DEFAULT_TIMEOUT);
  }

  execGit(args, timeout = DEFAULT_TIMEOUT, trim = true) {
    return new Promise((resolve, reject) => {
      execFile(
        'git',
        ['-c', 'core.quotepath=false', ...args],
        {
          cwd: this.cwd,
          env: gitEnv(),
          encoding: 'utf8',
          maxBuffer: 20 * 1024 * 1024,
          timeout,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          if (error) {
            reject(cleanError({ ...error, stdout, stderr }, `git ${args[0]} failed`));
            return;
          }
          resolve({
            stdout: trim ? String(stdout || '').trim() : String(stdout || ''),
            stderr: trim ? String(stderr || '').trim() : String(stderr || ''),
          });
        },
      );
    });
  }

  async isGitRepo() {
    try {
      const { stdout } = await this.runGit('rev-parse', '--is-inside-work-tree');
      return stdout === 'true';
    } catch {
      return false;
    }
  }

  async toplevel() {
    const { stdout } = await this.runGit('rev-parse', '--show-toplevel');
    return path.resolve(stdout);
  }

  async currentBranch() {
    const { stdout } = await this.runGit('branch', '--show-current');
    return stdout;
  }

  async revParse(ref) {
    const { stdout } = await this.runGit('rev-parse', '--verify', `${ref}^{commit}`);
    return stdout;
  }

  async refExists(ref) {
    try {
      await this.revParse(ref);
      return true;
    } catch {
      return false;
    }
  }

  async status() {
    const { stdout } = await this.runGit('status', '--porcelain', '-uall');
    return stdout;
  }

  async diff(cached = false) {
    const { stdout } = await this.runGit('diff', ...(cached ? ['--cached'] : []));
    return stdout;
  }

  async addAll() {
    await this.runGit('add', '-A');
  }

  async add(paths) {
    await this.runGit('add', '--', ...paths);
  }

  /**
   * Map every changed/untracked working-tree path to a content digest.
   * Callers compare two snapshots to stage only the files changed by one
   * automated fix, rather than sweeping unrelated user files into a commit.
   * Symlinks are hashed by target and never followed outside the repository.
   */
  async worktreeDigests() {
    const { stdout } = await this.execGit(['status', '--porcelain=v1', '-uall', '--no-renames'], DEFAULT_TIMEOUT, false);
    const digests = new Map();
    for (const line of stdout.split(/\r?\n/)) {
      if (line.length < 4) continue;
      const status = line.slice(0, 2);
      const relative = line.slice(3);
      if (!relative) continue;
      const absolute = path.join(this.cwd, relative);
      let digest;
      try {
        const stat = await fs.lstat(absolute);
        if (stat.isSymbolicLink()) {
          digest = `symlink:${await fs.readlink(absolute)}`;
        } else if (stat.isFile()) {
          digest = createHash('sha1').update(await fs.readFile(absolute)).digest('hex');
        } else {
          digest = status.includes('D') ? 'deleted' : 'other';
        }
      } catch {
        digest = 'missing';
      }
      digests.set(relative, `${status.trim()}:${digest}`);
    }
    return digests;
  }

  async commit(message) {
    const { stdout } = await this.runGit('commit', '-m', message);
    return stdout;
  }

  async push(branch) {
    const { stdout } = await this.runGit('push', '-u', 'origin', branch);
    return stdout;
  }

  async pull(branch) {
    const { stdout } = await this.runGit('pull', '--ff-only', 'origin', branch);
    return stdout;
  }

  async createBranch(branch) {
    await this.runGit('checkout', '-b', branch);
  }

  async checkout(branch) {
    await this.runGit('checkout', branch);
  }

  async merge(target, source, message) {
    await this.checkout(target);
    const { stdout } = await this.runGit('merge', '--no-ff', '-m', message, source);
    return stdout;
  }

  async mergeAbort() {
    await this.runGit('merge', '--abort');
  }

  async fetch(remote, branch) {
    await this.runGit('fetch', remote, branch);
  }

  async listBranches() {
    const { stdout } = await this.runGit('branch', '-a');
    return stdout
      .split('\n')
      .map((b) => b.trim().replace(/^\* /, ''))
      .filter(Boolean);
  }

  async hasOrigin() {
    try {
      await this.runGit('remote', 'get-url', 'origin');
      return true;
    } catch {
      return false;
    }
  }

  async hasRemote() {
    try {
      const { stdout } = await this.runGit('remote');
      return stdout.trim().length > 0;
    } catch {
      return false;
    }
  }

  async remoteUrl() {
    const { stdout } = await this.runGit('remote', 'get-url', 'origin');
    return stdout;
  }

  async commitCount(fromRef, toRef = 'HEAD') {
    const { stdout } = await this.runGit('rev-list', '--count', `${fromRef}..${toRef}`);
    return Number.parseInt(stdout, 10) || 0;
  }

  /**
   * Fingerprint the working tree relative to HEAD so a fix round can prove it
   * actually changed something. Untracked file contents are included.
   */
  async fingerprint() {
    const status = await this.status();
    let diff = '';
    try {
      diff = (await this.runGit('diff', 'HEAD')).stdout;
    } catch {
      diff = (await this.diff()).trim();
    }
    const parts = [];
    for (const line of status.split('\n')) {
      if (!line.startsWith('?? ')) continue;
      const rel = line.slice(3).trim().replace(/^"|"$/g, '');
      if (!rel) continue;
      try {
        const full = path.join(this.cwd, rel);
        const stat = await fs.stat(full);
        if (!stat.isFile()) continue;
        const bytes = await fs.readFile(full);
        parts.push(`${rel}:${createHash('sha1').update(bytes).digest('hex')}`);
      } catch {
        // Ignore unreadable untracked paths; status + diff still fingerprint the rest.
      }
    }
    return createHash('sha1').update(`${status}\n${diff}\n${parts.join('\n')}`).digest('hex');
  }
}
