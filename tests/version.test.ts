import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION } from '../src/version.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));

test('version and manifest rules match the Even Hub review checklist', () => {
  const pkg = read('package.json');
  const app = read('app.json');
  assert.equal(pkg.version, VERSION);
  assert.equal(app.version, VERSION);
  assert.match(app.version, /^\d+\.\d+\.\d+$/);
  assert.equal(app.package_id, 'com.eugene8080.workoutglass');
  assert.match(app.package_id, /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/);
  assert.equal(app.edition, '202601');
  assert.ok(app.name.length <= 20 && !/even/i.test(app.name));
  assert.deepEqual(app.permissions, [], 'no permissions: no network, no sensors');
  assert.equal(app.min_sdk_version, pkg.dependencies['@evenrealities/even_hub_sdk']);
  assert.equal(app.entrypoint, 'index.html');
});
