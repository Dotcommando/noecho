import assert from 'node:assert/strict';
import test from 'node:test';

import { limit, nextLength, transition, valid } from '../src/domain/message.ts';

test('exact boundaries and terminal states', () => {
  for (const size of [24, 25]) {
    const boundary = (64n ** BigInt(size) + 99n) / 100n;

    assert.equal(nextLength(size, boundary - 1n), size);
    assert.equal(nextLength(size, boundary), size + 1);
  }
  assert.equal(transition('available', 10, 10, true), 'expired');
  assert.equal(transition('consumed', 10, 11, false), 'consumed');
  assert.equal(transition('expired', 10, 0, true), 'expired');
  const data = { id: 'a'.repeat(64), version: 1, length: 24, ttl: 300, iv: 'a'.repeat(24) };

  assert.ok(valid({ ...data, version: 1, payload: 'ab'.repeat(limit + 16) }));
  assert.ok(!valid({ ...data, version: 1, payload: 'ab'.repeat(limit + 17) }));
});
