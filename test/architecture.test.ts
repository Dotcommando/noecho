import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';

test('dependencies point toward domain and ports', () => {
  const boundaries = new Map([
    ['domain', ['domain']],
    ['ports/inbound', ['domain', 'ports/inbound']],
    ['ports/outbound', ['domain', 'ports/outbound']],
    ['app', ['domain', 'ports', 'app']],
    ['adapters/inbound', ['domain', 'ports/inbound', 'adapters/inbound']],
    ['adapters/outbound', ['domain', 'ports/outbound', 'adapters/outbound']],
  ]);

  for (const [layer, allowed] of boundaries) {
    for (const path of globSync('src/' + layer + '/**/*.ts')) {
      const source = readFileSync(path, 'utf8');

      for (const [,spec] of source.matchAll(/(?:from\s+|import\s*\(?)['"]([^'"]+)['"]/g)) {
        if (!spec) {
          continue;
        }
        if (layer.startsWith('adapters/') && spec.startsWith('node:')) {
          continue;
        }

        const target = join(dirname(path), spec);

        assert.ok(allowed.some(prefix => target.startsWith('src/' + prefix + '/')), path + ' imports ' + spec);
      }
    }
  }
});
