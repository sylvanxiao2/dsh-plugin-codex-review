import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 真实 DSH 的 conversation.session.header.utilities 是 session 作用域标准 slot，
// 注入的是 sessionId/useProjection/useSessions/useWorkspaces，而不是 props.session。
// 旧实现只读 props.session.header.cwd，真实窗口恒为空，后端回退 Host 的
// process.cwd()（DSH 配置目录），导致“当前目录不是 Git 仓库”的误报。
// 本用例确保触发器用标准 hooks 解析会话目录，且不再依赖单一 props.session。
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
function pass(name) {
  passed += 1;
  console.log(`PASS session cwd ${name}`);
}

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing function ${name}`);
  let depth = 0;
  let opened = false;
  for (let index = start; index < src.length; index += 1) {
    if (src[index] === '{') {
      depth += 1;
      opened = true;
    } else if (src[index] === '}') {
      depth -= 1;
      if (opened && depth === 0) return src.slice(start, index + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

try {
  const triggerStart = source.indexOf('function createTrigger(');
  assert.ok(triggerStart >= 0, 'createTrigger not found');
  const triggerEnd = source.indexOf('function writeStoredPrUrl(', triggerStart);
  const triggerSource = source.slice(triggerStart, triggerEnd > triggerStart ? triggerEnd : undefined);

  // 稳定、无条件地读取三个标准 hooks；缺失时提供无状态回退，避免 hook 顺序漂移。
  assert.match(source, /function noSessionCwdHook\(selector\)/);
  assert.match(source, /function pickSessionCwd\(values\)/);
  assert.match(triggerSource, /typeof props\.useProjection === 'function' \? props\.useProjection : noSessionCwdHook/);
  assert.match(triggerSource, /typeof props\.useSessions === 'function' \? props\.useSessions : noSessionCwdHook/);
  assert.match(triggerSource, /typeof props\.useWorkspaces === 'function' \? props\.useWorkspaces : noSessionCwdHook/);
  assert.match(triggerSource, /useProjection\('workingDirectory'\)/);
  assert.match(triggerSource, /snapshot\.byId\[sessionId\]\.cwd/);
  assert.match(triggerSource, /sessionIds\.includes\(sessionId\)/);
  pass('trigger resolves session cwd from DSH standard session hooks');

  // props.session.header.cwd 只能作为最后的兼容回退，不能再是唯一来源。
  assert.match(triggerSource, /const legacyCwd = props\.sessionCwd \|\| \(props\.session && props\.session\.header \? props\.session\.header\.cwd : ''\)/);
  assert.doesNotMatch(
    triggerSource,
    /sessionCwd:\s*props\.session && props\.session\.header \? \(props\.session\.header\.cwd \|\| ''\) : ''/,
  );
  assert.match(triggerSource, /const sessionCwd = pickSessionCwd\(\{ workingDirectory, createdIn, workspacePath, legacyCwd \}\)/);
  assert.match(triggerSource, /sessionCwd,\n\s*\}\), document\.body\)/);
  pass('trigger passes resolved cwd to the panel and keeps props.session only as fallback');

  // 实际执行解析函数，验证优先级与空值处理。
  const { pickSessionCwd, noSessionCwdHook } = new Function(
    `${extractFunction(source, 'noSessionCwdHook')}\n${extractFunction(source, 'pickSessionCwd')}\nreturn { pickSessionCwd, noSessionCwdHook };`,
  )();

  assert.equal(
    pickSessionCwd({
      workingDirectory: 'D:\\project\\current',
      createdIn: 'D:\\project\\created',
      workspacePath: 'D:\\project\\workspace',
      legacyCwd: 'D:\\legacy',
    }),
    'D:\\project\\current',
    'current workingDirectory projection must win',
  );
  assert.equal(
    pickSessionCwd({ workingDirectory: undefined, createdIn: '  D:\\project\\created  ', workspacePath: 'D:\\w', legacyCwd: 'D:\\l' }),
    'D:\\project\\created',
    'session cwd is used when projection is absent and is trimmed',
  );
  assert.equal(
    pickSessionCwd({ workingDirectory: '', createdIn: null, workspacePath: 'D:\\workspace', legacyCwd: 'D:\\l' }),
    'D:\\workspace',
    'workspace path is used before legacy override',
  );
  assert.equal(
    pickSessionCwd({ workingDirectory: undefined, createdIn: undefined, workspacePath: undefined, legacyCwd: 'C:\\old\\fake' }),
    'C:\\old\\fake',
    'legacy value remains a last-resort fallback',
  );
  assert.equal(pickSessionCwd({}), '', 'all-empty input resolves to empty cwd');
  pass('cwd priority is workingDirectory > session cwd > workspace > legacy, with trimming');

  // 无状态回退在缺少标准 hooks 的旧宿主/单测里不得抛错。
  assert.equal(noSessionCwdHook('workingDirectory'), undefined);
  assert.equal(
    noSessionCwdHook((snapshot) => { assert.equal(snapshot, undefined); return 'from-selector'; }),
    'from-selector',
  );
  pass('stateless hook fallback tolerates string keys and calls selectors with an absent snapshot');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}

if (process.exitCode) process.exit(process.exitCode);
console.log(`SESSION_CWD_TESTS_PASSED ${passed}`);
