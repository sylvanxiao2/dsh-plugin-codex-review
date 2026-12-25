// 把 3 个交互原型合并为单一入口 docs/原型.html。
// 浏览模式：顶部按钮切换 iframe（srcdoc），一次只渲染一个原型，互不污染。
// 测试模式：?proto=<key> 时在 <head> 里 document.write 对应原型完整文档，
//           在 body 解析前完成替换，原型拿到干净的 body（无壳样式污染），
//           原有 CDP 测试针对 #scenario-select / #ciCard 等断言继续成立。
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = path.dirname(fileURLToPath(import.meta.url));
const protos = [
  { key: 'rounds', file: '审查轮次与日志原型.html', name: '轮次与日志', desc: '每轮问题/解决状态 + 可读日志（用户确认方案）' },
  { key: 'main', file: 'prototype.html', name: '主原型（三分区）', desc: '会话内嵌三分区 + 模型/回退场景' },
  // ci 不作为顶部 tab：它是「轮次与日志」下的二级视图，但仍保留 ?proto=ci 直达给回归测试。
  { key: 'ci', file: 'PR审查面板双Tab原型.html', name: '检查失败自动修复', desc: '原生检查失败 → 分析/修复/推送/复审', tab: false },
];

let templates = '';
for (const p of protos) {
  const html = readFileSync(path.join(docs, p.file), 'utf8');
  if (/<\/template/i.test(html)) throw new Error(`${p.file} contains </template>, cannot embed safely`);
  templates += `<template id="proto-${p.key}">\n${html}\n</template>\n`;
}

const tabs = protos.filter((p) => p.tab !== false).map((p, i) =>
  `  <button class="ut-tab${i === 0 ? ' on' : ''}" type="button" data-proto="${p.key}"><b>${p.name}</b><small>${p.desc}</small></button>`
).join('\n');
const keys = protos.map((p) => `"${p.key}"`).join(', ');

const shell = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>代码审查插件 · 统一交互原型（3 合 1）</title>
${templates}
<script>
// 测试模式：在 <head> 阶段用 document.write 替换为纯原型文档，保留其余 query 参数，避免壳样式污染。
// 不能用 Blob URL 跳转：file:// 页面创建的 blob:null URL 在 Chromium 中被禁止作为顶层导航目标。
(function(){
  var VALID = [${keys}];
  var params = new URLSearchParams(location.search);
  var forced = params.get('proto');
  if (forced) {
    // 未知值回退到默认原型，避免 head 不替换而 body 又提前 return，导致舞台空白。
    if (VALID.indexOf(forced) === -1) forced = VALID[0];
    var tpl = document.getElementById('proto-' + forced);
    var html = tpl.innerHTML;
    document.open('text/html', 'replace');
    // 吞掉壳文档在脚本之后的剩余标记（样式、tab 栏、iframe），避免污染原型布局。
    document.write(html + '<!--');
    document.close();
  }
})();
</script>
<style>
  :root{--ubg:#eef1f6;--ufg:#1b1f27;--line:#dde2ea;--on:#2f6bff}
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;height:100%}
  body{background:var(--ubg);color:var(--ufg);font:13px "Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif;display:flex;flex-direction:column}
  .ut-bar{display:flex;gap:6px;padding:10px 12px;background:#fff;border-bottom:1px solid var(--line);flex-wrap:wrap}
  .ut-tab{display:flex;flex-direction:column;text-align:left;gap:2px;padding:7px 12px;border:1px solid var(--line);border-radius:8px;background:#f8fafc;cursor:pointer;color:var(--ufg)}
  .ut-tab:hover{border-color:#b9c7e8}
  .ut-tab.on{border-color:var(--on);background:#eef3ff;box-shadow:inset 0 0 0 1px var(--on)}
  .ut-tab b{font-size:13px}
  .ut-tab small{font-size:11px;color:#6b7280}
  .ut-subbar{display:none;width:100%;gap:6px;padding-top:2px}
  .ut-subbar.on{display:flex}
  .ut-sub{padding:4px 10px;border:1px solid var(--line);border-radius:6px;background:#fff;cursor:pointer;color:var(--ufg);font-size:11px}
  .ut-sub.on{border-color:var(--on);background:#eef3ff;color:var(--on)}
  .ut-hint{padding:6px 12px;color:#6b7280;font-size:12px;background:#fafbfc;border-bottom:1px solid var(--line)}
  #protoStage{flex:1;border:0;width:100%;height:100%;background:#fff}
</style>
</head>
<body>
<div class="ut-bar" id="utBar">
${tabs}
<div class="ut-subbar" id="subBar">
  <button class="ut-sub on" type="button" data-proto="rounds">轮次与日志</button>
  <button class="ut-sub" type="button" data-proto="ci">检查失败自动修复</button>
</div>
</div>
<div class="ut-hint">单一原型文件：3 个原型已合并于此。「检查失败自动修复」在「轮次与日志」下切换；开发/测试可用 <code>?proto=rounds|main|ci</code> 直接进入对应原型（等价于打开原文件）。</div>
<iframe id="protoStage" title="交互原型"></iframe>
<script>
(function(){
  var VALID = [${keys}];
  var KEY = 'codex-review-proto';
  var stage = document.getElementById('protoStage');
  var bar = document.getElementById('utBar');
  var subBar = document.getElementById('subBar');
  var params = new URLSearchParams(location.search);
  if (params.get('proto')) return; // 测试模式：head 已用 document.write 替换纯原型，body 脚本不执行。
  function activate(key, remember){
    if (VALID.indexOf(key) === -1) key = VALID[0];
    var parent = key === 'ci' ? 'rounds' : key;
    var tpl = document.getElementById('proto-' + key);
    stage.srcdoc = tpl.innerHTML;
    Array.prototype.forEach.call(bar.querySelectorAll('.ut-tab'), function(b){
      b.classList.toggle('on', b.dataset.proto === parent);
    });
    subBar.classList.toggle('on', parent === 'rounds');
    Array.prototype.forEach.call(subBar.querySelectorAll('.ut-sub'), function(b){
      b.classList.toggle('on', b.dataset.proto === key);
    });
    if (remember) { try { localStorage.setItem(KEY, key); } catch(e){} }
    if (remember && location.hash.slice(1) !== key) { try { history.replaceState(null, '', '#' + key); } catch (e) {} }
  }
  bar.addEventListener('click', function(e){
    var s = e.target.closest('.ut-sub');
    if (s) { activate(s.dataset.proto, true); return; }
    var b = e.target.closest('.ut-tab');
    if (b) activate(b.dataset.proto, true);
  });
  var initial = location.hash.slice(1);
  if (VALID.indexOf(initial) === -1) { try { initial = localStorage.getItem(KEY) || VALID[0]; } catch(e){ initial = VALID[0]; } }
  activate(initial, false);
})();
</script>
</body>
</html>
`;

// ?proto= 模式用未闭合的 `<!--` 吞掉壳文档尾部；尾部一旦出现 `-->` 会提前闭合注释，导致壳标记泄漏。
const templatesEnd = shell.indexOf(templates) + templates.length;
const closeCall = shell.indexOf('document.close();', templatesEnd);
const headScriptEnd = closeCall === -1 ? -1 : shell.indexOf('</script>', closeCall);
if (headScriptEnd === -1 || shell.slice(headScriptEnd + '</script>'.length).includes('-->')) {
  throw new Error('shell markup after head script must not contain "-->", which would break the ?proto= sentinel comment');
}

writeFileSync(path.join(docs, '原型.html'), shell, 'utf8');
console.log('UNIFIED_PROTOTYPE_WRITTEN', Buffer.byteLength(shell), 'bytes,', protos.length, 'prototypes');
