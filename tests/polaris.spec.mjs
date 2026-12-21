import { test, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const card = (n, artist = 'Artist ' + n, title = 'Record ' + n) => `<div class="nominee">
  <div class="nominee-cover"><a href="https://polarismusicprize.ca/album/record-${n}/"></a></div>
  <div class="nominee-details"><div class="nominee-winner"><h2>WINNER</h2></div>
  <div class="nominee-name">${artist}</div><div class="nominee-title">${title}</div></div>
</div>`;
const section = (tier, cards) => `<div id="nominees-${tier}" class="nominees">${cards.join('')}</div><!-- /nominees-${tier} -->`;
function yearPage(year) {
  const shortlist = [card(0, 'Émile &amp; Jo', 'First Record'), ...Array.from({ length: 9 }, (_, i) => card(i + 1))];
  return `<h1>${year} Nominees</h1>` + section('winner', shortlist.slice(0, 1)) + section('shortlist', shortlist)
    + (year < 2008 ? '' : section('longlist', [...shortlist, ...Array.from({ length: year === 2014 ? 31 : 30 }, (_, i) => card(i + 10))]));
}
const albumId = '75878c0a-b9ba-478d-b6fd-7c80b74d1f62';
const archive = [2026, 2014, 2007, 2006].map(y => `<a href="/${y}-nominees/">${y}</a>`).join('')
  + '<a href="https://evil.invalid/2025-nominees/">No</a><a href="/2027-nominees/">Future</a>';
let dir, base, proc;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'polaris-test-'));
  const music = join(dir, 'music');
  const folder = join(music, 'Émile & Jo', 'First Record Vinyl Edit');
  mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, '01 First Song.flac'), '');
  writeFileSync(join(dir, 'no-country.json'), JSON.stringify({ artists: ['artist 2'] }));
  const seed = `
    const assert = require('node:assert/strict');
    const P = require('./server/services/polaris');
    const yearPages = ${JSON.stringify(Object.fromEntries([2026, 2014, 2007, 2006].map(y => [y, yearPage(y)])))};
    const index = ${JSON.stringify(archive)};
    const now = Date.UTC(2026, 11, 21);
    assert.deepEqual(P.parseIndex(index, 2026).map(y => y.year), [2026, 2014, 2007, 2006]);
    assert.deepEqual(P.parseYear(yearPages[2014], 2014).counts, {winner:1,shortlist:10,longlist:41});
    assert.throws(() => P.parseYear(yearPages[2026].slice(0, -1200), 2026));
    const fetch = async url => url === P.INDEX ? index : yearPages[+url.match(/(20[0-9]{2})-nominees/)[1]];
    (async () => {
      await P.step({fetch,now,maxYear:2026});
      assert.equal(P.view().at,null);
      await P.step({fetch,now,maxYear:2026});
      await P.step({fetch,now,maxYear:2026});
      await P.step({fetch,now,maxYear:2026});
      await P.step({fetch,now,maxYear:2026});
      assert.deepEqual(P.view(2006).rows[0].tiers, ['winner','shortlist']);
      const y = P.view(2026);
      assert.equal(y.rows.length,40);
      assert.deepEqual(y.rows[0].tiers,['winner','shortlist','longlist']);
      assert.equal(y.rows[0].artist, 'Émile & Jo');
      assert(!('pos' in y.rows[0]));
      P.open().prepare('UPDATE polaris_year SET next = 0 WHERE year = 2026').run();
      await P.step({fetch:async () => {throw new Error('outage');},now,maxYear:2026});
      assert.equal(P.view(2026).retrying,true);
      assert.equal(P.view(2026).rows.length,40);
      await P.step({fetch,now:now+3600e3,maxYear:2026});
      assert.equal(P.view(2026).retrying,false);
      const identity = await import('./server/services/radar/lib/album-id.mjs');
      identity.rememberAlbumId('Émile & Jo', 'First Record', '${albumId}');
      identity.rememberAlbumId('Émile & Jo', 'First Record Vinyl Edit', '${albumId}');
      const K = require('./server/services/kexp-log').open();
      const add = K.prepare('INSERT INTO kexp_plays (airdate,artist,album,song) VALUES (?,?,?,?)');
      add.run(1600000000,'Émile & Jo','First Record (Deluxe Edition)','Single');
      add.run(1600000001,'Artist 1','Record 1','Song');
      add.run(1600000002,'Artist 3','Record 30','Record 3');
    })().catch(e => { console.error(e); process.exitCode = 1; });
  `;
  const env = {
    ...process.env, CI: '1', DATA_DIR: dir, MUSIC_DIR: music, YL: '0', POLARIS: '0', KEXP_LOG: '0', RADIO_HISTORY: '0',
    STATIONS: '0', CHARTS: '0', PITCHFORK: '0', NAVIDROME_URL: '', DISCOGS_TOKEN: '',
  };
  execFileSync(process.execPath, ['-e', seed], { env, timeout: 14000 });
  const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  base = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath,['server.js'],{env: {...env,PORT:String(port)},stdio:'ignore'});
  await expect.poll(async () => !!(await fetch(base + '/api/health').catch(() => null))?.ok).toBe(true);
});
test.afterAll(() => { proc?.kill(); if (dir) rmSync(dir, { recursive: true, force: true }); });
test('archive endpoint preserves tiers, hides excluded artists and returns album-specific matches', async () => {
  const d = await fetch(base + '/api/radio/year-lists/polaris?year=2026').then(r => r.json());
  expect(d.year).toBe(2026);
  expect(d.rows).toHaveLength(39);
  expect(d.rows[0]).toMatchObject({artist:'Émile & Jo',title:'First Record',tiers:['winner','shortlist','longlist'],releaseGroupMbid:albumId});
  expect(d.rows.some(x => x.artist === 'Artist 2')).toBe(false);
  const data = await fetch(base + '/api/radio/year-lists/polaris?year=2026&matches=1').then(r => r.json());
  expect(data.matches['emile and jo|first record']).toEqual({owned:true,kexpPlays:1});
  expect(data.matches['artist 1|record 1']).toEqual({owned:false,kexpPlays:1});
  expect(data.matches['artist 3|record 3']).toEqual({owned:false,kexpPlays:0});
  expect(data.matches['artist 2|record 2']).toBeUndefined();
});
test('Polaris filters and switches historical years in Year-end', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/#view-yearlists');
  await page.getByRole('tab', { name: 'Polaris', exact: true }).click();
  const shelf = page.getByRole('region', { name: 'Polaris Prize' });
  await expect(shelf.getByText('First Record', { exact: true })).toBeVisible();
  await expect(shelf.getByText('Long List only', { exact: true })).toBeVisible();
  await expect(shelf.getByText('In your collection', { exact: true })).toBeVisible();
  await shelf.getByLabel('Not found in my collection').check();
  await expect(shelf.getByText('First Record', { exact: true })).toHaveCount(0);
  await shelf.getByLabel('Played on KEXP').check();
  await expect(shelf.getByText('KEXP played it 1 time')).toHaveCount(1);
  await expect(shelf.getByText('Record 1', { exact: true })).toBeVisible();
  await shelf.getByLabel('Prize year').selectOption('2006');
  await expect(shelf.getByLabel('Prize year')).toHaveValue('2006');
  await expect(shelf.getByText('Long List only', { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
