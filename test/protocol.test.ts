import assert from 'node:assert/strict';
import { hkdfSync } from 'node:crypto';
import test from 'node:test';

export const secret = '+0123456789abcdefghijkL-';

export const id = '013448b4a65c771e87a7daea0385b24ef3bd0795c9b01e0c34e0507232299a06';

export const key = 'c1ec7179b116103999e7b2bbfff21613a2abdd6a6a88fcd363e876f9e9a85324';

test('v1 derivation', () => {
  for (const [name, expected] of Object.entries({ identifier: id, encryption: key })) {
    const bytes = hkdfSync('sha256', secret, '', 'noecho:v1:' + name, 32);

    assert.equal(Buffer.from(bytes).toString('hex'), expected);
  }
});
