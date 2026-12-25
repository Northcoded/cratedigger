// Is this the newest version? (2026-12-25): the box stayed on 0.13.119 for a week while the image build was broken and
// nothing said so. A background job reads GitHub's releases; a newer one out for more than a day shows on Problems
// (calm, with what to check) and as one notice. A release a few hours old is just on its way and says nothing.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createServer as netServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const freePort = () => new Promise(r => { const s = netServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const mine = JSON.parse(readFileSync('public/version.json', 'utf8')).version;
const bump = (v, n) => { const p = v.split('.').map(Number); p[2] += n; return p.join('.'); };
const H = 3600e3, rel = (v, ago) => ({ tag_name: 'v' + v, published_at: new Date(Date.now() - ago).toISOString(), draft: false, prerelease: false });

test('releases compared with this copy: waiting more than a day is behind, a few hours is on its way', () => {
  const U = require('../server/services/updates.js');
  expect(U.newer('0.13.127', '0.13.119')).toBe(true); expect(U.newer('0.14.0', '0.13.200')).toBe(true); expect(U.newer('0.13.9', '0.13.10')).toBe(false);
  const now = Date.now();
  expect(U.compare('0.13.119', [rel('0.13.127', 2 * H), rel('0.13.124', 80 * H), rel('0.13.119', 200 * H)], now)).toMatchObject({ behind: true, newest: '0.13.127', count: 2 });
  expect(U.compare('0.13.126', [rel('0.13.127', 2 * H), rel('0.13.126', 30 * H)], now)).toMatchObject({ behind: false, count: 1 });       // on its way
  expect(U.compare('0.13.127', [rel('0.13.127', 2 * H), { ...rel('0.13.130', 90 * H), draft: true }], now)).toMatchObject({ behind: false, count: 0, newest: '0.13.127' });
});

let B, srv, fake, dir, list;
test.beforeAll(async () => {
  fake = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(req.url.startsWith('/repos/Northcoded/cratedigger/releases') ? list : [])); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  dir = mkdtempSync(join(tmpdir(), 'cadence-up-')); const PORT = await freePort(); B = `http://localhost:${PORT}`;
  srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TLS_DIR: join(dir, 'x'), KEXP_LOG: '0', RADIO_WARM: '0',
    UPDATES_API: `http://127.0.0.1:${fake.address().port}` }, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
});
test.afterAll(() => { srv && srv.kill(); fake && fake.close(); rmSync(dir, { recursive: true, force: true }); });
const runJob = () => fetch(B + '/api/radar/jobs/updates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'run' }) });

test('a version waiting for days shows on Problems and as one notice; the newest says nothing', async ({ page }) => {
  list = [rel(mine, 300 * H)];
  await runJob();
  await expect.poll(async () => (await (await fetch(B + '/api/updates')).json()).checked, { timeout: 15000 }).toBeTruthy();
  expect(await (await fetch(B + '/api/updates')).json()).toMatchObject({ current: mine, behind: false, count: 0 });

  list = [rel(bump(mine, 3), 5 * H), rel(bump(mine, 1), 50 * H), rel(mine, 300 * H)];
  // asked again until it has run with the new list (a run asked for while the last one is finishing is skipped)
  await expect.poll(async () => { const v = await (await fetch(B + '/api/updates')).json(); if (!v.behind) await runJob(); return v.behind; }, { timeout: 20000, intervals: [500, 1000] }).toBe(true);
  await page.addInitScript(() => { window.CADENCE_UPDATES_WAIT = 300; });
  await page.goto(B + '/#view-problems'); await expect(page.locator('#sync')).toBeVisible({ timeout: 10000 });
  const note = page.locator('.pr-update');
  await expect(note).toContainText(`This copy is on ${mine}; ${bump(mine, 3)} came out`);
  await expect(note).toContainText('with 1 other version before it');
  await expect(note).toContainText('ghcr.io/northcoded/cratedigger:stable');
  const told = () => page.evaluate(() => (window.__notify.list() || []).filter(n => /is waiting/.test(n.title || '')).length);
  await expect.poll(told).toBe(1);
  await page.reload(); await expect(page.locator('#sync')).toBeVisible({ timeout: 10000 }); await page.waitForTimeout(800);
  expect(await told()).toBe(1);   // once per waiting version, not on every visit
});
