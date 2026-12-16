// The live and season themes, and the Themes screen's compact grid and try-it-on preview (user, 2026-11-18).
import { test, expect } from '@playwright/test';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const freePort = () => new Promise(r => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let server, dir, B;
test.beforeAll(async () => {
  const PORT = await freePort(); dir = mkdtempSync(join(tmpdir(), 'cadence-tl-')); B = `http://localhost:${PORT}`;
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, DISCOGS_TOKEN: '' }, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(B + '/api/health')).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
});
test.afterAll(() => { server && server.kill(); rmSync(dir, { recursive: true, force: true }); });
const open = async page => { await page.goto(B + '/'); await expect(page.locator('#sync')).toBeVisible({ timeout: 10000 }); };

test('native Music appearance: navigation remains available in both modes', async ({page}) => {
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(B + '/#view-want');
  await expect(page.locator('.music-destinations')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.locator('[data-act=theme]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('.music-destinations')).toBeVisible();
  expect(await page.evaluate(()=>typeof window.CadenceThemes)).toBe('undefined');
  expect(errors).toEqual([]);
});
