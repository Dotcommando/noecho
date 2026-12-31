import assert from 'node:assert/strict';
import test from 'node:test';

test('Node.js 26 runtime', () => {
  assert.match(process.versions.node, /^26\./);
});
