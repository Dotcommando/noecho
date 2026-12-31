import assert from 'node:assert/strict';
import test from 'node:test';

import { codes, preferred, translate } from '../web/i18n.js';
import words from '../web/locales.json' with { type: 'json' };

test('all seven languages have every translation', () => {
  assert.equal(codes.length, 7);

  for (const code of codes) {
    for (const key of Object.keys(words)) {
      assert.ok(translate(code, key));
    }
  }
  assert.equal(preferred(['fr', 'ru-RU']), 'ru');
  assert.equal(preferred(['zh-CN']), 'zh-Hans');
  assert.equal(preferred(['de']), 'en');
});
