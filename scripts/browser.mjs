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
  const theme = p.locator('[data-theme]');
  const icon = p.locator('[data-theme-icon]');
  const themes = p.locator('#themes');

  await p.setViewportSize({ width: 320, height: 480 });
  assert.equal(await icon.getAttribute('href'), '#icon-sun-moon');
  await theme.press('Enter');
  await p.keyboard.press('End');
  await p.keyboard.press('Enter');
  assert.ok(await themes.isHidden());
  assert.equal(await icon.getAttribute('href'), '#icon-moon');
  await p.reload();
  assert.equal(await p.getAttribute('html', 'data-mode'), 'dark');
  assert.ok(await p.isHidden('.notice'));
  assert.equal(await icon.getAttribute('href'), '#icon-moon');
  await theme.click();
  const bounds = await themes.boundingBox();

  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320);
  await themes.locator('[data-choice=light]').click();
  assert.equal(await icon.getAttribute('href'), '#icon-sun');
  await p.emulateMedia({ colorScheme: 'dark' });
  assert.equal(await p.getAttribute('html', 'data-mode'), 'light');
  await theme.click();
  await themes.locator('[data-choice=auto]').click();
  await p.waitForSelector('html[data-mode=dark]');
  assert.equal(await icon.getAttribute('href'), '#icon-sun-moon');
  await p.emulateMedia({ colorScheme: 'light' });
  await p.waitForSelector('html[data-mode=light]');

  const picker = p.locator('[data-language]');
  const menu = p.locator('#languages');
  const flag = p.locator('[data-flag]');

  assert.equal(await flag.getAttribute('href'), '#flag-icons-ru');
  await theme.click();
  await picker.click();
  assert.ok(await themes.isHidden());
  await theme.click();
  assert.ok(await menu.isHidden());
  await p.keyboard.press('Escape');
  assert.ok(await themes.isHidden());
  await picker.press('Enter');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  assert.equal(await flag.getAttribute('href'), '#flag-icons-gb');
  await p.reload();
  assert.equal(await p.getAttribute('html', 'lang'), 'en');
  await picker.click();
  await p.keyboard.press('Escape');
  assert.ok(await menu.isHidden());
  assert.ok(await picker.evaluate(node => node === globalThis.document.activeElement));
  await picker.click();
  await p.mouse.click(10, 10);
  assert.ok(await menu.isHidden());

  for (const code of codes) {
    await p.setViewportSize({ width: 320, height: 480 });
    await picker.click();
    const box = await menu.boundingBox();

    assert.ok(box.x >= 0 && box.x + box.width <= 320 && box.y + box.height <= 480);
    await p.click('[data-choice="' + code + '"]');
    assert.ok(await menu.isHidden());
    assert.equal(await p.getAttribute('html', 'lang'), code);

    for (const width of [320, 375, 575, 576, 767, 768, 991, 992, 1199, 1200, 1440]) {
      await p.setViewportSize({ width, height: 800 });
      const fits = await p.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth);

      assert.ok(fits, code + ' ' + width);
    }
  }
  await picker.click();
  await menu.locator('[data-choice=auto]').click();
  assert.equal(await p.getAttribute('html', 'lang'), 'ru');
  await ctx.clearCookies({ name: 'cookie_notice' });
  await p.clock.install();
  await p.reload();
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
  const copyLink = p.getByRole('button', { name: 'Скопировать ссылку' });
  const toast = p.locator('[data-toast]');
  const notice = p.locator('.notice');

  for (const width of [320, 796, 1440]) {
    await p.setViewportSize({ width, height: 800 });
    const field = await p.locator('[data-field]').boundingBox();
    const button = await copyLink.boundingBox();

    assert.equal(button.width, button.height);
    assert.equal(button.y - field.y, field.y + field.height - button.y - button.height);
    assert.equal(button.y - field.y, field.x + field.width - button.x - button.width);
  }
  await copyLink.press('Enter');
  await toast.waitFor();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), link);
  const upper = await toast.boundingBox();
  const lower = await notice.boundingBox();

  assert.ok(upper.y + upper.height < lower.y);
  await p.click('.dismiss');
  const moved = await toast.boundingBox();

  assert.equal(moved.y + moved.height, lower.y + lower.height);
  await p.clock.fastForward(2100);
  await copyLink.click();
  await p.waitForTimeout(100);
  await p.clock.fastForward(2000);
  assert.ok(await toast.isVisible());
  await p.clock.fastForward(1000);
  assert.ok(await toast.isHidden());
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
  const copyMessage = viewer.getByRole('button', { name: 'Скопировать сообщение' });

  assert.ok(await viewer.isHidden('[data-intro]'));
  await viewer.clock.fastForward(24 * 60 * 60 * 1000);
  assert.equal(await viewer.textContent('pre'), sample);
  await viewer.bringToFront();
  await copyMessage.click();
  await viewer.waitForSelector('[data-t=copied]');
  assert.equal(await viewer.evaluate(() => navigator.clipboard.readText()), sample);
  await viewer.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: null }));
  await copyMessage.click();
  await viewer.waitForSelector('[data-t=manual]');
  await viewer.reload();
  await viewer.waitForSelector('textarea:visible');
  assert.equal(await viewer.textContent('pre'), '');
  assert.ok(await viewer.isHidden('[data-copy]'));
  await viewer.goto(link);
  await viewer.waitForSelector('[data-t=consumed]');

  for (const width of [320, 576, 768, 856, 1440]) {
    await viewer.setViewportSize({ width, height: 760 });
    const panel = await viewer.locator('.panel').boundingBox();
    const again = await viewer.locator('.again').boundingBox();
    const heading = await viewer.locator('h1').boundingBox();
    const note = await viewer.locator('.note').boundingBox();

    assert.ok(Math.abs(again.y + again.height / 2 - panel.y - panel.height / 2) < 0.5);
    assert.ok(Math.abs(again.x + again.width / 2 - panel.x - panel.width / 2) < 0.5);
    assert.equal(panel.y - heading.y - heading.height, note.y - panel.y - panel.height);
  }
  assert.ok(await viewer.isHidden('pre'));
  const multiline = (sample + '\n').repeat(100);
  const incoming = await encrypt(multiline, 24, 300);

  api.create(incoming.data);
  await p.goto(base + '#' + incoming.secret);
  await p.waitForSelector('[data-t=reveal]');
  await p.click('[data-action]');
  await p.waitForSelector('pre:visible');
  assert.equal(await p.textContent('pre'), multiline);
  await p.bringToFront();
  const output = p.locator('[data-secret]');
  const button = p.locator('[data-copy]');

  for (const width of [320, 794, 1440]) {
    await p.setViewportSize({ width, height: 740 });
    await output.evaluate(node => node.scrollTop = 0);
    const before = await button.boundingBox();
    const field = await p.locator('[data-field]').boundingBox();
    const area = await output.boundingBox();

    assert.equal(before.width, 44);
    assert.equal(before.height, 44);
    assert.equal(before.y - field.y, 8);
    assert.equal(field.x + field.width - before.x - before.width, 8);
    assert.ok(area.x + area.width <= before.x);
    assert.ok(await output.evaluate(node => {
      node.scrollTop = node.scrollHeight;

      return node.scrollTop > 0;
    }));
    assert.deepEqual(await button.boundingBox(), before);
  }
  await button.press('Enter');
  await p.waitForSelector('[data-t=copied]');
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), multiline);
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
  console.log('Chromium passed: layouts, settings, copy, expiry, races, reload, XSS and v1 interoperability');
} finally {
  await browser.close();
  server.close();
  db.close();
}
