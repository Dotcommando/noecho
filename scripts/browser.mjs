import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from 'playwright';

import { site } from '../src/adapters/inbound/site.ts';
import { digest, open } from '../src/adapters/outbound/sqlite.ts';
import { storage } from '../src/adapters/outbound/storage.ts';
import { messages } from '../src/app/use-cases/messages.ts';
import { decrypt, derive, encrypt } from '../web/crypto.js';
import { codes } from '../web/i18n.js';

const dir = mkdtempSync(join(tmpdir(), 'noecho-browser-'));

execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
  '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', 'key', '-out', 'cert'], { cwd: dir, stdio: 'ignore' });

const key = readFileSync(join(dir, 'key'));

const cert = readFileSync(join(dir, 'cert'));

rmSync(dir, { recursive: true });

const db = open(':memory:', true);

let now = Date.now();

const api = messages(storage(db), () => now, digest);

const server = createServer({ key, cert }, site(api, 'dist'));

const browser = await chromium.launch();

server.listen(0, '127.0.0.1');

await once(server, 'listening');

try {
  const base = 'https://127.0.0.1:' + server.address().port + '/';
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    locale: 'ru-RU',
    permissions: ['clipboard-read', 'clipboard-write'],
  });

  ctx.setDefaultTimeout(5000);
  const errors = [];
  const traffic = [];

  ctx.on('page', p => p.on('pageerror', err => errors.push(err.message)));
  ctx.on('request', req => traffic.push(req.url() + ' ' + (req.postData() ?? '')));
  const p = await ctx.newPage();

  await p.goto(base);
  assert.equal(await p.getAttribute('html', 'lang'), 'ru');
  await p.click('.dismiss');
  await p.selectOption('[data-theme]', 'dark');
  await p.reload();
  assert.equal(await p.getAttribute('html', 'data-mode'), 'dark');
  assert.ok(await p.isHidden('.notice'));
  await p.selectOption('[data-theme]', 'auto');
  await p.emulateMedia({ colorScheme: 'light' });
  await p.waitForSelector('html[data-mode=light]');

  for (const code of codes) {
    await p.selectOption('[data-language]', code);
    assert.equal(await p.getAttribute('html', 'lang'), code);

    for (const width of [320, 375, 575, 576, 767, 768, 991, 992, 1199, 1200, 1440]) {
      await p.setViewportSize({ width, height: 800 });
      const fits = await p.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth);

      assert.ok(fits, code + ' ' + width);
    }
  }
  await p.selectOption('[data-language]', 'ru');
  const sample = '<script>alert(1)</script>\n<img src="/probe" onerror="alert(1)">  &amp; <svg></svg> ไทย';

  await p.fill('textarea', 'я'.repeat(65536));
  assert.ok(await p.isEnabled('[data-submit]'));
  await p.fill('textarea', 'я'.repeat(65536) + '1');
  assert.ok(await p.isDisabled('[data-submit]'));
  await p.fill('textarea', sample);
  await p.click('[data-submit]');
  await p.waitForSelector('[data-link]:visible');
  const link = await p.inputValue('[data-link]');

  assert.match(link, /#[-+a-zA-Z0-9]{24}$/);
  const readers = [await ctx.newPage(), await ctx.newPage()];

  for (const reader of readers) {
    await reader.clock.install();
    await reader.goto(link);
    await reader.waitForSelector('[data-t=reveal]');
    assert.equal(reader.url(), base);
  }
  await Promise.all(readers.map(reader => reader.click('[data-action]')));
  await Promise.all(readers.map(reader => reader.waitForSelector('pre:visible,[data-t=consumed]')));
  const viewer = await readers[0].isVisible('pre') ? readers[0] : readers[1];
  const other = readers.find(page => page !== viewer);

  assert.equal(await other.textContent('h1'), 'Сообщение уже просмотрено');
  assert.equal(await viewer.textContent('pre'), sample);
  assert.equal(await viewer.locator('pre *').count(), 0);
  await viewer.bringToFront();
  await viewer.click('[data-action]');
  await viewer.waitForSelector('[data-t=copied]');
  assert.equal(await viewer.evaluate(() => navigator.clipboard.readText()), sample);
  await viewer.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: null }));
  await viewer.click('[data-action]');
  await viewer.waitForSelector('[data-t=manual]');
  await viewer.click('[data-extend]');
  await viewer.clock.fastForward(61000);
  assert.ok(await viewer.isVisible('pre'));
  await viewer.clock.fastForward(61000);
  assert.equal(await viewer.textContent('pre'), '');
  assert.ok(await viewer.isHidden('[data-action]'));
  const incoming = await encrypt(sample, 24, 300);

  api.create(incoming.data);
  await p.goto(base + '#' + incoming.secret);
  await p.waitForSelector('[data-t=reveal]');
  await p.click('[data-action]');
  await p.waitForSelector('pre:visible');
  assert.equal(await p.textContent('pre'), sample);
  const expired = await encrypt(sample, 24, 300);

  api.create(expired.data);
  now += 300000;
  await p.goto(base + '#' + expired.secret);
  await p.waitForSelector('[data-t=expired]');
  await p.goto(base);
  await p.fill('textarea', sample);
  await p.click('[data-submit]');
  await p.waitForSelector('[data-link]:visible');
  const outgoing = await derive((await p.inputValue('[data-link]')).split('#')[1]);

  assert.equal(await decrypt(api.inspect(outgoing.id, true), outgoing.key), sample);
  assert.deepEqual(errors, []);
  assert.ok(traffic.every(line => line.startsWith(base) && !line.includes('/probe') && !line.includes(sample)
 && !line.includes(link.split('#')[1])));
  console.log('Chromium passed: layouts, settings, copy, expiry, races, timer, XSS and v1 interoperability');
} finally {
  await browser.close();
  server.close();
  db.close();
}
