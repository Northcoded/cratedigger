// The missing shows (2026-12-25, user: "3 would be awesome"): plays whose show (program and DJ) wasn't saved are named
// a month at a time from KEXP's show list, the few left over one by one, and the KEXP history page then says how much
// of the history has its show and DJ, and which years are still thin.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// two months of shows in 2005 and one in 2003; show 999 isn't in any list (only by its own address); 404 for 998
const SHOWS = [
  { id: 101, program_name: 'Variety Mix', host_names: ['Rachel'], start_time: '2005-06-01T01:00:00-07:00' },
  { id: 102, program_name: 'The Morning Show', host_names: ['John Richards'], start_time: '2005-06-01T06:00:00-07:00' },
  { id: 201, program_name: 'Street Sounds', host_names: [], start_time: '2005-07-31T21:00:00-07:00' },   // late on the 31st: plays on Aug 1 UTC
  { id: 301, program_name: 'Variety Mix', host_names: ['Greg J'], start_time: '2003-02-10T10:00:00-08:00' }];
const ONE = { id: 999, program_name: 'Pacific Notions', host_names: ['Kevin Cole'], start_time: '2004-03-07T06:00:00-08:00' };
const play = (id, at, show) => ({ id, airdate: at, show, play_type: 'trackplay', artist: 'Band ' + id, song: 'Song ' + id, album: 'Album', labels: [] });
const PLAYS = [play(1, '2005-06-01T02:00:00-07:00', 101), play(2, '2005-06-01T07:00:00-07:00', 102), play(3, '2005-06-01T07:30:00-07:00', 102),
  play(4, '2005-07-31T23:30:00-07:00', 201), play(5, '2003-02-10T11:00:00-08:00', 301), play(6, '2004-03-07T07:00:00-08:00', 999), play(7, '2004-03-08T07:00:00-08:00', 998)];

let fake, F, asked = [];
test.beforeAll(async () => {
  fake = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); asked.push(u.pathname + u.search);
    const json = v => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (u.pathname === '/v2/shows/') {
      const a = Date.parse(u.searchParams.get('start_time_after')), b = Date.parse(u.searchParams.get('start_time_before'));
      return json({ count: 0, next: null, results: SHOWS.filter(s => { const t = Date.parse(s.start_time); return t >= a && t < b; }) });
    }
    const m = /^\/v2\/shows\/(\d+)\/$/.exec(u.pathname);
    if (m && +m[1] === 999) return json(ONE);
    res.writeHead(404); res.end('{}');
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); F = `http://127.0.0.1:${fake.address().port}`;
});
test.afterAll(() => fake && fake.close());

test('months read whole, the rest one by one, then how much of the history has its show and DJ', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cadence-kshows-'));
  try {
    const out = await new Promise((ok, no) => { let o = ''; const c = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', `
      const K = require('./server/services/kexp-log.js');
      (async () => { K._save(${JSON.stringify(PLAYS)}); const notes = [];
        for (let i = 0; i < 8; i++) { const r = await K.showsStep(); notes.push(r.note); if (r.done) break; }
        const d = K.open(), shows = d.prepare('SELECT id, program, hosts FROM kexp_shows ORDER BY id').all();
        console.log(JSON.stringify({ notes, shows, status: await K.status() })); process.exit(0); })().catch(e => { console.error(e); process.exit(1); });`],
      { env: { ...process.env, DATA_DIR: dir, KEXP_API: F, KEXP_SHOWS_GAP: '0', KEXP_LOG: '1' } });
      c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); c.on('exit', code => code ? no(new Error(o)) : ok(JSON.parse(o.trim().split('\n').at(-1)))); });
    // four months read whole (2005-08 finds the show that started late on July 31), then 999 and 998 on their own
    expect(out.notes[0]).toMatch(/^KEXP shows: 4 named from 4 months; 0 months to go$/);
    expect(asked.filter(x => x.startsWith("/v2/shows/?")).length).toBe(4);
    expect(asked.filter(x => /^\/v2\/shows\/\d+\/$/.test(x.split('?')[0])).sort()).toEqual(['/v2/shows/998/?format=json', '/v2/shows/999/?format=json']);
    expect(out.notes.at(-1)).toBe("KEXP shows: every play's show is known");
    expect(out.shows).toEqual([{ id: 101, program: 'Variety Mix', hosts: 'Rachel' }, { id: 102, program: 'The Morning Show', hosts: 'John Richards' },
      { id: 201, program: 'Street Sounds', hosts: null }, { id: 301, program: 'Variety Mix', hosts: 'Greg J' },
      { id: 998, program: null, hosts: null }, { id: 999, program: 'Pacific Notions', hosts: 'Kevin Cole' }]);
    // the page's line: shows for 6 of 7 plays, DJs for 5 of 7, year by year
    const cov = out.status.coverage;
    expect(cov.years).toEqual([{ y: 2003, plays: 1, shows: 1, djs: 1 }, { y: 2004, plays: 2, shows: 1, djs: 1 }, { y: 2005, plays: 4, shows: 4, djs: 3 }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the KEXP history page says how much has its show and DJ, and the thin years', async ({ page }) => {
  const { createServer: netServer } = await import('node:net');
  const port = await new Promise(r => { const s = netServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  const dir = mkdtempSync(join(tmpdir(), 'cadence-kshows-page-')), B = `http://localhost:${port}`;
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, TLS_DIR: join(dir, 'x'), KEXP_LOG: '0', RADIO_WARM: '0' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 150; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const years = [{ y: 2001, plays: 90000, shows: 90000, djs: 60000 }, { y: 2002, plays: 100000, shows: 100000, djs: 98000 }, { y: 2025, plays: 120000, shows: 120000, djs: 120000 }];
    await page.route('**/api/radio/kexp-history', r => r.fulfill({ json: { on: true, plays: 310000, since: '2001-01-01T08:00:00Z', latest: '2025-12-24T08:00:00Z', backfill: 'done', shows: 30000, coverage: { at: Date.now(), years } } }));
    await page.goto(B + '/#view-kexp-history'); await expect(page.locator('#sync')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.kx-cov')).toHaveText('Show known for 100% of plays, DJ for 89.6%. Fewer DJs logged in 2001 (66%).');
  } finally { srv.kill(); rmSync(dir, { recursive: true, force: true }); }
});
