import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The embedded panel is shipped as a single module-loader bundle, so guard the
// terminal-state stepper contract at the source level: only successful
// terminal states may paint all four steps green; failed/stopped/paused states
// must keep the finish step unfinished and use warning/danger colors.
const here = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.join(here, '..', 'client.js'), 'utf8');
const stepper = source.slice(source.indexOf("const stepNames = ['等待', '检查中', '修复中', '完成'];"), source.indexOf('const issueItems = [];'));
assert.ok(stepper.length > 500, 'stepper logic block should be present');
assert.match(stepper, /if \(doneStatus\) return 'done';/);
assert.match(stepper, /if \(badStatus\) \{/);
assert.match(stepper, /if \(index === 2\) return snapshot\.autoFix === false \? 'warn' : 'failed';/);
assert.match(stepper, /if \(stoppedStatus\) \{/);
assert.match(stepper, /if \(index === 2\) return fixRounds\.length > 0 \? 'paused' : 'idle';/);
// Neither failed nor stopped branches may return 'done' for the finish step.
const badBranch = stepper.slice(stepper.indexOf('if (badStatus) {'), stepper.indexOf('if (stoppedStatus) {'));
assert.match(badBranch, /return 'idle';/);
assert.doesNotMatch(badBranch, /return 'done';/);
const stoppedBranch = stepper.slice(stepper.indexOf('if (stoppedStatus) {'));
assert.doesNotMatch(stoppedBranch, /return 'done';/);
// Rendering maps warning/error states to visible non-green bars and text.
assert.match(source, /state === 'paused' \|\| state === 'warn' \? DOCK_C\.amber/);
assert.match(source, /state === 'failed' \? DOCK_C\.red : DOCK_C\.lineSoft/);
assert.match(source, /state === 'paused' \|\| state === 'warn' \? DOCK_C\.amberText/);
assert.match(source, /state === 'failed' \? DOCK_C\.redText : DOCK_C\.dim/);
console.log('PASS review stepper: only successful terminal states mark all steps done; failed/warn/stopped keep completion unfinished');
console.log('REVIEW_STEPPER_TESTS_PASSED 1');
