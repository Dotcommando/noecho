import assert from 'node:assert/strict';
import { hkdfSync } from 'node:crypto';
import test from 'node:test';

import { id, key, secret } from './vector.ts';

test('v1 derivation', () => {
  for (const [name, expected] of Object.entries({ identifier: id, encryption: key })) {
    const bytes = hkdfSync('sha256', secret, '', 'noecho:v1:' + name, 32);

    assert.equal(Buffer.from(bytes).toString('hex'), expected);
  }
});
