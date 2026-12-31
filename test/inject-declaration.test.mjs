import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as plugin from '../index.js';

// Regression guard for the "全部修复" click returning 405 allow: GET, HEAD.
// DSH 0.4.0-rc.2 Cordis `Inject.resolve()` treats object keys as service names.
// `export const inject = { required: [...], optional: [...] }` therefore made the
// fiber wait for two non-existent services named `required` and `optional`, so the
// plugin host never activated, the /codex-review/* routes were never registered,
// and POSTs fell through to the static fallback route (405 allow: GET, HEAD).
//
// Cordis 0.4 has no optional-inject form: every listed name is required, and
// `ctx.forge.status` / `.actions` / `.code` / `.review` / `.discussion` resolve to
// the associated services `forge:status` etc., which must be listed in `inject`
// (otherwise ReflectService's get trap throws `cannot get property "forge:status"
// without inject` at apply time and the plugin still never activates).
const EXPECTED_SERVICES = [
  'tools',
  'commands',
  'llm',
  'forge',
  'forge:status',
  'forge:actions',
  'forge:code',
  'forge:review',
  'forge:discussion',
];

// Mirrors how Cordis turns an inject declaration into required service names:
// arrays contribute their entries directly; plain objects contribute their keys.
function requiredServiceNames(inject) {
  if (Array.isArray(inject)) return inject.filter((item) => typeof item === 'string');
  if (inject && typeof inject === 'object') return Object.keys(inject);
  return [];
}

test('index.js inject is a Cordis string array, not a { required, optional } object', () => {
  const inject = plugin.inject;
  assert.ok(Array.isArray(inject), 'inject must be an array of service names (Cordis treats object keys as service names)');
  assert.ok(inject.every((name) => typeof name === 'string'), 'every inject entry must be a service name string');
  assert.equal(Object.prototype.hasOwnProperty.call(inject, 'required'), false, 'inject must not expose a `required` service key');
  assert.equal(Object.prototype.hasOwnProperty.call(inject, 'optional'), false, 'inject must not expose an `optional` service key');

  // The old object shape would resolve to the bogus service names required/optional.
  const legacyObject = { required: EXPECTED_SERVICES, optional: ['forge:status'] };
  assert.deepEqual(requiredServiceNames(legacyObject), ['required', 'optional'], 'object-form keys are read as service names by Cordis');
  const missingLegacy = requiredServiceNames(legacyObject).filter((name) => !EXPECTED_SERVICES.includes(name));
  assert.deepEqual(missingLegacy, ['required', 'optional'], 'object form would wait forever on missing services required/optional');
});

test('index.js inject declares the services actually used by the plugin (core + forge domain services)', () => {
  const names = requiredServiceNames(plugin.inject);
  assert.deepEqual(names, EXPECTED_SERVICES, 'inject must list tools, commands, llm, forge and the five forge:* subservices read by forge-compat');
  const source = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
  assert.match(
    source,
    /export const inject = \['tools', 'commands', 'llm', 'forge', 'forge:status', 'forge:actions', 'forge:code', 'forge:review', 'forge:discussion'\];/,
  );
  assert.doesNotMatch(source, /export const inject = \{\s*required:/, 'inject must not regress to the { required, optional } object form');
});
