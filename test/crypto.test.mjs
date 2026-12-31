import assert from 'node:assert/strict';
import { createCipheriv } from 'node:crypto';
import test from 'node:test';

import { decrypt, derive, encrypt } from '../web/crypto.js';
import { id, key, secret } from './protocol.test.ts';

test('Web Crypto v1, literal fragments, UTF-8 and authentication', async() => {
  const material = await derive(secret);

  assert.equal(material.id, id);
  const fixture = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), Buffer.alloc(12));
  const text = '\ufeff<script> привет ไทย </script>';
  const payload = Buffer.concat([fixture.update(text), fixture.final(), fixture.getAuthTag()]).toString('hex');

  assert.equal(await decrypt({ version: 1, iv: '00'.repeat(12), payload }, material.key), text);

  for (const length of [24, 25, 26]) {
    const result = await encrypt(text, length, 300);

    assert.equal(result.secret.length, length);
    const keys = await derive(result.secret);

    assert.equal(await decrypt(result.data, keys.key), text);
    await assert.rejects(decrypt({ ...result.data, payload: result.data.payload + '00' }, keys.key));
  }
  await assert.rejects(derive(secret.replace('+', ' ')));
});
