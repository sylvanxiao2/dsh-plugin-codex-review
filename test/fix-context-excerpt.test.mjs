import test from 'node:test';
import assert from 'node:assert/strict';
import { excerptFileForFix, findingSnippetVerified } from '../review-service.js';

test('excerptFileForFix keeps the target line in large files without redacting source', () => {
  const filler = Array.from({ length: 700 }, (_, i) => `  const line_${i + 1} = '填充内容用于撑大文件 ${i + 1}';`).join('\r\n');
  const target = "  assert.match(panel, /'本轮修复超时，尚未提交或推送'/);";
  const tail = Array.from({ length: 30 }, (_, i) => `  const tail_${i + 1} = ${i + 1};`).join('\r\n');
  const raw = `${filler}\r\n${target}\r\n${tail}\r\n`;
  assert.ok(raw.length > 24000, 'fixture must exceed the context budget');
  assert.equal(raw.includes('�'), false);

  const excerpt = excerptFileForFix(raw, [701], 24000);
  assert.ok(excerpt.length <= 24000, `excerpt too long: ${excerpt.length}`);
  assert.match(excerpt, /填充内容用于撑大文件 1/);
  assert.ok(excerpt.includes(target), 'target line must be visible to the fix model');
  assert.ok(excerpt.includes('本轮修复超时，尚未提交或推送'), 'Chinese source must not be redacted');
  assert.match(excerpt, /\/\* \.\.\. omitted \.\.\. \*\//);
  assert.equal(findingSnippetVerified(raw, `断言 \`${target}\` 含乱码`), true);
  assert.equal(findingSnippetVerified(raw, '断言 `  return a�� b;` 含乱码'), false);
});

test('excerptFileForFix returns short files unchanged', () => {
  const raw = "const ok = '中文正常';\n";
  assert.equal(excerptFileForFix(raw, [1], 24000), raw);
});
