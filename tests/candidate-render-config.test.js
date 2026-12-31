const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, statSync } = require('node:fs');
const { resolve, sep } = require('node:path');

test('candidate render configuration resolves the normative source on this branch', () => {
  const root = resolve(__dirname, '..');
  const config = JSON.parse(readFileSync(resolve(root, 'specs-draft.json'), 'utf8'));
  assert.equal(config.specs.length, 1);
  const spec = config.specs[0];
  assert.equal(spec.spec_directory, './specification/v3');
  assert.equal(spec.output_path, './dist/candidate-v3');
  assert.deepEqual(spec.markdown_paths, ['TRQP-V3.md']);
  const source = resolve(root, spec.spec_directory, spec.markdown_paths[0]);
  assert.equal(source.startsWith(root + sep), true);
  assert.equal(statSync(source).isFile(), true);
  assert.match(readFileSync(source, 'utf8'), /^# Trust Registry Query Protocol — Candidate v3/m);
});
