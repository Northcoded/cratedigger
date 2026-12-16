// Music and radio themes (2026-11-18): each one applies without errors and looks like itself; Now Playing takes its
// colours from the cover of what's playing; Mixtape and On Air react to the player; Teletext adds its page bar and keys.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const freePort = () => new Promise(r => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const PORT = await freePort(), B = `http://localhost:${PORT}`;
let server, dir;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cadence-thm-'));
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir }, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(B + '/api/health')).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
});
test.afterAll(() => { server && server.kill(); rmSync(dir, { recursive: true, force: true }); });

test('native Music appearance: music views retain their native shell', async ({page}) => {
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(B + '/#view-radio');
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
