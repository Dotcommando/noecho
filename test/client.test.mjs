import assert from 'node:assert/strict';
import test from 'node:test';

import { create } from '../web/client.js';

test('retry confirmed collisions only, never send plaintext', async() => {
  const ids = new Set();
  const value = 'text秘密';

  await assert.rejects(create(value, 300, (path, data) => {
    if (path === 'length') {
      return { length: 24 };
    }
    assert.ok(!JSON.stringify(data).includes(value));
    ids.add(data.id);

    return { status: 'collision' };
  }));
  assert.equal(ids.size, 3);
  let writes = 0;

  await assert.rejects(create(value, 300, path => {
    if (path === 'length') {
      return { length: 24 };
    }
    writes += 1;
    throw Error();
  }));
  assert.equal(writes, 1);
});
