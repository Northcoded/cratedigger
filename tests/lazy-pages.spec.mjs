// Pages loaded when they're first opened (2026-12-21, "make it feel fast"): plugins that only add a page of their own
// stay out of the first load; the sidebar still lists them, opening one (or arriving on it by a link) fetches its code,
// and once the app is idle their files are fetched quietly so opening one later is instant.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const freePort = () => new Promise(r => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let B, srv, dir;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cadence-lazy-')); const PORT = await freePort(); B = `http://localhost:${PORT}`;
  srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TLS_DIR: join(dir, 'x'), KEXP_LOG: '0', RADIO_WARM: '0' }, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
});
test.afterAll(() => { srv && srv.kill(); rmSync(dir, { recursive: true, force: true }); });

test('every page on the list is read from its source, and offers nothing other code relies on', () => {
  const { PAGES, pagesOf } = require('../server/lib/bundle.js');
  for (const f of PAGES) {
    const code = readFileSync(join('public', f), 'utf8'), pages = pagesOf(code);
    expect(pages.length, f).toBeGreaterThan(0);
    for (const v of pages) expect(v.title, `${f} ${v.id}`).toBeTruthy();
    expect(code, f).not.toMatch(/window\.Cadence[A-Za-z]+\s*=|api\.search\.(add|recent)\(/);
  }
});

test('the first load leaves the pages out; the sidebar lists them; opening one or a link to one shows the real page', async ({ page }) => {
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  const asked = []; page.on('request', r => { if (r.url().includes('bundle.js')) asked.push(decodeURIComponent(r.url())); });
  await page.goto(B + '/'); await expect(page.locator('#sync')).toBeVisible({ timeout: 10000 });
  const first = asked.find(u => !u.includes('only='));
  expect(first).toContain('plugins/leftout.js'); expect(first).toContain('plugins/yearlists.js');   // left out of the first load
  expect(await page.evaluate(() => !!document.querySelector('script[data-src="plugins/leftout.js"]'))).toBe(false);
  // opened from the app
  await page.evaluate(() => { location.hash = 'view-leftout'; });
  await expect(page.locator('.lo h3').first()).toHaveText('Artists');
  expect(asked.some(u => u.includes('only=plugins/leftout.js'))).toBe(true);
  // arriving straight on one by a link
  await page.goto(B + '/#view-yearlists'); await expect(page.locator('#sync')).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('tab', { name: 'Most listed' })).toBeVisible();
  // the rest fetched quietly once the app is idle (not run until opened)
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('link[rel=prefetch][data-page]').length), { timeout: 15000 }).toBeGreaterThan(5);
  expect(await page.evaluate(() => !!document.querySelector('script[data-src="plugins/records.js"]'))).toBe(false);
  expect(errs).toEqual([]);
});

// Phone width pass (2026-12-21): the Menu button had wrapped below the screen (six buttons in a five-column bar),
// so on a phone there was no way to the other pages.
test('at phone width every tab bar button is on screen, and Menu opens the page list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(B + '/'); await expect(page.locator('#tabbar')).toBeVisible();
  const off = await page.locator('#tabbar button').evaluateAll(bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.width < 44; }).map(b => b.dataset.tb));
  expect(off).toEqual([]);
  await page.locator('#tabbar [data-tb="menu"]').click();
  await expect(page.locator('body')).toHaveClass(/nav-open/);
});
