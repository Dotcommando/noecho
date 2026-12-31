import assert from 'node:assert/strict';
import test from 'node:test';

import { messages } from '../src/app/use-cases/messages.ts';

test('only hashes reach storage and failures propagate', () => {
  const api = messages({
    length: () => 24,
    reserve: (data) => {
      assert.equal(data.hash, 'digest');
      assert.equal(data.expires, 300010);
      assert.ok(!('id' in data));

      return 'collision';
    },
    access: () => ({ status: 'expired' }),
    expire: () => {
      throw Error('offline');
    },
  }, () => 10, () => 'digest');

  assert.equal(api.create({
    id: 'c'.repeat(64),
    version: 1,
    length: 24,
    ttl: 300,
    iv: 'a'.repeat(24),
    payload: 'ab'.repeat(17),
  }), 'collision');
  assert.deepEqual(api.inspect('x', false), { status: 'expired' });
  assert.throws(api.sweep, /offline/);
});
