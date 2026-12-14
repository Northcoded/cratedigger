// Redraws keep what's on screen (user, 2026-11-17: no framework, and every redraw replaced everything): loaded pictures
// are moved into the new page instead of loading again, and on the same page focus, cursor, unsaved typing and the
// scroll of inner strips stay put. Pages still draw with innerHTML; the core does this around every redraw.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const freePort = () => new Promise(r => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const PORT = await freePort(), B = `http://localhost:${PORT}`;
let server, dir;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cadence-keep-'));
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TLS_DIR: join(dir, 'x'), KEXP_LOG: '0', RADIO_WARM: '0' }, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(B + '/api/health')).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
});
// wait for the server to exit before removing its folder (it can still be writing, and rmdir then fails with ENOTEMPTY)
test.afterAll(async () => {
  if (server && server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; }
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
const redraw = page => page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));

test('a redraw keeps focus, typing, cursor, loaded pictures and station logos', async ({ page }) => {
  await page.route(/\/api\/(favicon|logo)\?/, r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.goto(B + '/#view-radio');
  const q = page.locator('#rd-q');
  await q.click(); await q.pressSequentially('shoegaz');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');   // cursor in the middle
  // a loaded station logo, marked so we can tell it's the very same picture afterwards
  const logo = page.locator('.rd-st .cx-logo').first();
  await expect.poll(() => logo.evaluate(i => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  await logo.evaluate(i => { i.__same = 1; });
  await redraw(page);
  await expect(page.locator('#rd-q')).toBeFocused();
  await expect(page.locator('#rd-q')).toHaveValue('shoegaz');
  expect(await page.locator('#rd-q').evaluate(i => [i.selectionStart, i.selectionEnd])).toEqual([5, 5]);
  expect(await page.locator('.rd-st .cx-logo').first().evaluate(i => i.__same)).toBe(1);   // not loaded again
  await page.keyboard.type('e');
  await expect(page.locator('#rd-q')).toHaveValue('shoegeaz');                                // typing carries on where the cursor was

  // another page: nothing carried over except pictures
  await page.evaluate(() => { location.hash = 'view-radar'; });
  await expect(page.locator('#rd-q')).toHaveCount(0);
});

test('shop keeps price, individual grades and filtered cards on a mobile redraw', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  const item = {artist:'Test', title:'Album', format:'vinyl', url:'https://www.somethingelserecords.ca/example.html'};
  await page.route('**/api/radar/local-shop', r => r.fulfill({json:{items:[
    {...item, want:true, price:'C$14.99', grades:[{grade:'VG+'},{grade:'VG',note:'corner wear'}]}, {...item,title:'Second'}
  ]}}));
  await page.goto(B+'/#view-local-shop');
  await expect(page.locator('.ls-card')).toHaveCount(2);
  await page.locator('[data-ls-filter=want]').click();
  const card = page.locator('.ls-card:visible');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.ls-grades span')).toHaveText(['Record VG+', 'Sleeve VG']);
  await expect(card.locator('footer strong')).toHaveText('C$14.99');
  const before = await card.elementHandle();
  await redraw(page);
  await expect(card.locator('.ls-jacket')).toHaveAttribute('data-peek','album');
  expect(await before.evaluate(n => n.isConnected && n.getBoundingClientRect().right <= innerWidth)).toBe(true);
});
