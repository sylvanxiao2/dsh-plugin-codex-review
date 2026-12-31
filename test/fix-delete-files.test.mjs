import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-fix-delete-'));
const repo = path.join(root, 'repo');
await fs.mkdir(path.join(repo, 'ops-share-data'), { recursive: true });
const workbook = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x01, 0x00]);
const workbookPaths = [
  'ops-share-data/运营数据更新/01每日必交/2026年经纪人原始数据.xlsx',
  'ops-share-data/线下主播场观原数据.xlsx',
  'ops-share-data/嘉年华运营比赛.xlsx',
];
for (const rel of workbookPaths) {
  await fs.mkdir(path.dirname(path.join(repo, rel)), { recursive: true });
}
for (const rel of workbookPaths) await fs.writeFile(path.join(repo, rel), workbook);
await fs.writeFile(path.join(repo, 'ops-share-data/manifest.json'), JSON.stringify({ files: workbookPaths }, null, 2));
await fs.writeFile(path.join(root, 'outside.txt'), 'do not delete');

const service = new ReviewService({ stateRoot: path.join(root, 'state') });

// 1. 删除已提交的二进制工作簿 + 新建 .gitignore，一次修复同时落盘。
{
  const job = { repoPath: repo, logs: [] };
  const applied = await service.applyModelEdits(job, [
    ...workbookPaths.map((file) => ({ file, delete: true })),
    { file: '.gitignore', create: true, newText: 'ops-share-data/**/*.xlsx\n' },
  ]);
  assert.equal(applied.length, workbookPaths.length + 1);
  for (const rel of workbookPaths) {
    await assert.rejects(() => fs.stat(path.join(repo, rel)), { code: 'ENOENT' }, `${rel} should be deleted`);
  }
  assert.equal(await fs.readFile(path.join(repo, '.gitignore'), 'utf8'), 'ops-share-data/**/*.xlsx\n');
  assert.equal(await fs.readFile(path.join(repo, 'ops-share-data/manifest.json'), 'utf8'), JSON.stringify({ files: workbookPaths }, null, 2));
  console.log('PASS applyModelEdits deletes committed binary workbooks and creates .gitignore');
}

// 2. 超过 40 条编辑（如 PR #57 的 ~40 份工作簿 + .gitignore）不受旧上限截断。
{
  const bulkDir = path.join(repo, 'bulk');
  await fs.mkdir(bulkDir, { recursive: true });
  const edits = [];
  for (let i = 0; i < 45; i += 1) {
    const rel = `bulk/private-${i}.xlsx`;
    await fs.writeFile(path.join(repo, rel), workbook);
    edits.push({ file: rel, delete: true });
  }
  edits.push({ file: '.gitignore', oldText: 'ops-share-data/**/*.xlsx\n', newText: 'ops-share-data/**/*.xlsx\nbulk/*.xlsx\n' });
  const applied = await service.applyModelEdits({ repoPath: repo, logs: [] }, edits);
  assert.equal(applied.length, 46);
  for (let i = 0; i < 45; i += 1) {
    await assert.rejects(() => fs.stat(path.join(repo, `bulk/private-${i}.xlsx`)), { code: 'ENOENT' });
  }
  assert.match(await fs.readFile(path.join(repo, '.gitignore'), 'utf8'), /bulk\/\*\.xlsx/);
  console.log('PASS applyModelEdits handles 45+ deletions plus .gitignore append');
}

// 3. 删除与新建同样受仓库边界及 .git 元数据保护。
{
  for (const forbidden of ['../outside.txt', '.git/config', '.GIT/config', 'src/../../outside.txt']) {
    await assert.rejects(
      () => service.applyModelEdits({ repoPath: repo, logs: [] }, [{ file: forbidden, delete: true }]),
      /拒绝访问/,
      `delete ${forbidden} must be rejected`,
    );
    await assert.rejects(
      () => service.applyModelEdits({ repoPath: repo, logs: [] }, [{ file: forbidden, create: true, newText: 'x' }]),
      /拒绝访问/,
      `create ${forbidden} must be rejected`,
    );
  }
  assert.equal(await fs.readFile(path.join(root, 'outside.txt'), 'utf8'), 'do not delete');
  await assert.rejects(
    () => service.applyModelEdits({ repoPath: repo, logs: [] }, [{ file: '.gitignore', create: true, newText: 'x' }]),
    /目标文件已存在/,
  );
  console.log('PASS delete/create path guard rejects traversal, .git and existing create targets');
}

// 4. collectFixContext 暴露二进制文件、.gitignore 与可删除文件清单（PR #57 场景）。
{
  const contextRepo = path.join(root, 'context-repo');
  await fs.mkdir(path.join(contextRepo, 'ops-share-data/01每日必交'), { recursive: true });
  await fs.writeFile(path.join(contextRepo, 'ops-share-data/01每日必交/2026年经纪人原始数据.xlsx'), workbook);
  await fs.writeFile(path.join(contextRepo, 'ops-share-data/manifest.json'), '{"files":["ops-share-data/01每日必交/2026年经纪人原始数据.xlsx"]}\n');
  await fs.writeFile(path.join(contextRepo, '.gitignore'), 'node_modules/\n');
  const git = (...args) => execFileSync('git', args, { cwd: contextRepo, encoding: 'utf8' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test User');
  git('add', '.');
  const contextService = new ReviewService({ stateRoot: path.join(root, 'state-context') });
  const job = { repoPath: contextRepo, workspaceDir: contextRepo, logs: [] };
  const context = await contextService.collectFixContext(job, [
    { no: 1, file: 'ops-share-data/manifest.json', line: 1, description: 'committed internal workbooks with PII' },
    { no: 1, file: 'ops-share-data/01每日必交/2026年经纪人原始数据.xlsx', line: 1, description: 'binary workbook' },
  ]);
  assert.match(context, /--- FILE: \.gitignore ---\nnode_modules\//);
  assert.match(context, /--- BINARY FILE: ops-share-data\/01每日必交\/2026年经纪人原始数据\.xlsx/);
  assert.match(context, /--- FILES AVAILABLE FOR DELETION/);
  assert.match(context, /ops-share-data\/01每日必交\/2026年经纪人原始数据\.xlsx\t9 bytes/);
  assert.match(context, /--- FILE: ops-share-data\/manifest\.json ---/);
  contextService.dispose();
  console.log('PASS collectFixContext surfaces binary files, .gitignore and deletable list');
}

// 5. runDshFix 端到端：模型返回删除 + .gitignore 创建时不再抛「未提出可应用的代码修改」。
{
  const fixRepo = path.join(root, 'fix-repo');
  await fs.mkdir(path.join(fixRepo, 'ops-share-data'), { recursive: true });
  const target = 'ops-share-data/线下主播场观原数据.xlsx';
  await fs.writeFile(path.join(fixRepo, 'README.md'), '# demo\n');
  const fixGit = (...args) => execFileSync('git', args, { cwd: fixRepo, encoding: 'utf8' }).trim();
  fixGit('init', '-b', 'main');
  fixGit('config', 'user.email', 'test@example.com');
  fixGit('config', 'user.name', 'Test User');
  fixGit('add', '.');
  fixGit('commit', '-m', 'base');
  const baseSha = fixGit('rev-parse', 'HEAD');
  await fs.writeFile(path.join(fixRepo, target), workbook);
  await fs.writeFile(path.join(fixRepo, 'ops-share-data/manifest.json'), '{"files":[]}\n');
  fixGit('add', '.');
  fixGit('commit', '-m', 'add workbooks');
  const fixService = new ReviewService({ stateRoot: path.join(root, 'state-fix') });
  let capturedPrompt = '';
  let capturedSystem = '';
  fixService.callDshModel = async (_jobArg, { system, prompt }) => {
    capturedSystem = system;
    capturedPrompt = prompt;
    return JSON.stringify({
      summary: 'Deleted committed binary workbooks and ignored future Excel exports.',
      edits: [
        { file: target, delete: true },
        { file: '.gitignore', create: true, newText: 'ops-share-data/**/*.xlsx\n' },
      ],
    });
  };
  const job = { repoPath: fixRepo, workspaceDir: fixRepo, pr: { baseSha }, logs: [] };
  const summary = await fixService.runDshFix(job, 1, [
    { no: 1, file: 'ops-share-data/manifest.json', severity: 'high', title: 'PII workbooks committed', description: 'committed Excel workbooks with PII', suggestion: 'delete the binaries and add .gitignore' },
  ]);
  assert.match(summary, /Deleted committed binary workbooks/);
  assert.match(capturedSystem, /file deletions, and new-file creations/);
  assert.match(capturedPrompt, /Supported edits:.*"delete":true/);
  assert.match(capturedPrompt, /FILES AVAILABLE FOR DELETION/);
  await assert.rejects(() => fs.stat(path.join(fixRepo, target)), { code: 'ENOENT' });
  assert.equal(await fs.readFile(path.join(fixRepo, '.gitignore'), 'utf8'), 'ops-share-data/**/*.xlsx\n');
  assert.equal(job.noFixNeededResult, null);
  fixService.dispose();
  console.log('PASS runDshFix applies binary deletion + .gitignore for PR #57-like finding');
}

service.dispose();
