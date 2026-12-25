import { test, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import watch from '../server/services/reissue-watch.js';

const [numero, lita] = watch.LABELS;
const albumId = '75878c0a-b9ba-478d-b6fd-7c80b74d1f62';
const product = (more = {}) => ({
  id: 10, title: 'Dusty Rooms', handle: 'dusty-rooms', vendor: 'The Comets', product_type: 'Music',
  tags: ['Vinyl', 'Rock', 'Released 2/5/2027'], body_html: '<p>Originally released in 1973, Dusty Rooms now gets its first official vinyl reissue.</p>',
  variants: [], created_at: '2026-12-01', updated_at: '2026-12-04', published_at: '2026-12-03', ...more,
});
const literal = (...products) => JSON.stringify({ products });
const respond = (url, text) => ({ url, buf: Buffer.from(text) });

test('label evidence is required; pressing metadata is not derived from the storefront timestamps', () => {
  expect(watch.candidate(numero, product())).toEqual({
    releaseId: 'numero:10', source: 'numero', title: 'Dusty Rooms', artist: 'The Comets',
    sourceUrl: 'https://numerogroup.com/products/dusty-rooms',
    originalYear: 1973, editionYear: 2027, editionDate: '2027-02-05',
  });
  expect(watch.candidate(numero, product({ title: 'Dusty Rooms (Reissue)', tags: ['Vinyl'],
    body_html: '<p>These tracks were recorded in 1971. Back in stock today!</p>' })))
    .toMatchObject({ originalYear: null, editionYear: null, editionDate: null });
  expect(watch.candidate(numero, product({ body_html: '<p>New in stock, from an act whose previous album received a reissue.</p>' }))).toBeNull();
  expect(watch.candidate(numero, product({ body_html: '<p>Dusty Rooms is newly remastered.</p>' }))).toBeNull();
  expect(watch.candidate(numero, product({ body_html: '<p>This reissue is available digitally.</p>', tags: ['Digital'] }))).toBeNull();
  expect(watch.candidate(numero, product({ tags: ['Vinyl', 'Rock', 'Country | Folk | Americana'] }))).toBeNull();
  expect(watch.candidate(numero, product({ handle: '../danger' }))).toBeNull();
  expect(watch.candidate(lita, product({ product_type: 'Album', vendor: 'Random Distributor' }))).toBeNull();
  expect(watch.candidate(lita, product({ product_type: 'Album', vendor: 'Light in the Attic' })).artist).toBeNull();
  expect(watch.candidate(lita, product({ product_type: 'Album', vendor: 'Light in the Attic', body_html:
    '<p>Originally released in 1974, Dusty Rooms now has a vinyl reissue.</p><p>[[Artist]]The Comets &amp; Friends</p>' })).artist).toBe('The Comets & Friends');
  expect(watch.candidate(numero, product({ tags: ['Vinyl', 'Released 2/30/2027'] })).editionDate).toBeNull();
  expect(watch.candidate(numero, product({ tags: ['Vinyl', 'Released 2/5/2027', 'Released 2/15/2027'] })).editionDate).toBeNull();
});
test('bounded official collections dedupe products without combining different label editions', async () => {
  const calls = [], first = product({ id: 12, title: 'Dusty Rooms (Reissue)' });
  const get = async u => {
    calls.push(u);
    if (u.endsWith('/products/dusty-rooms')) return respond(u, '<p class="artist_name"><a>The Comets</a></p>');
    return respond(u, literal(u.startsWith(lita.origin) ? { ...first, vendor: 'Light in the Attic' } : first,
      product({ id: 13, handle: 'merch-only', product_type: 'Shirt' })));
  };
  let next, at = 2040000;
  await watch.refresh({ get, load: () => ({}), save: x => { next = x; }, now: () => at++ });
  const snapshot = watch.view(next);
  expect(snapshot.rows).toHaveLength(2);
  expect(snapshot.rows.map(x => [x.releaseId, x.artist]).sort()).toEqual([['lita:12', 'The Comets'], ['numero:12', 'The Comets']]);
  expect(calls).toHaveLength(5);
  const old = next;
  await watch.refresh({ get: async u => {
    if (u.startsWith(lita.origin)) throw Error('upstream 500');
    return respond(u, literal(first));
  }, load: () => old, save: x => { next = x; }, now: () => at++ });
  expect(watch.view(next).rows).toHaveLength(2);
  expect(watch.view(next).labels.find(l => l.id === 'lita')).toMatchObject({ failed: true, lastSuccess: old.lita.lastSuccess });
  await expect(watch.scanLabel(numero, async () => respond('https://example.org/products.json', literal(first)))).rejects.toThrow('Unexpected source');
});

let server, dir, base;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'crate-reissue-watch-test-'));
  const sock = createServer();
  await new Promise(r => sock.listen(0, '127.0.0.1', r));
  const port = sock.address().port;
  await new Promise(r => sock.close(r));
  const row = watch.candidate(numero, product());
  writeFileSync(join(dir, 'reissue-watch.json'), JSON.stringify({
    numero: { checkedAt: Date.now(), lastSuccess: Date.now(), rows: [row] },
    lita: { checkedAt: Date.now(), lastSuccess: Date.now() - 3600e3, failed: true, rows: [{ ...row, originalYear: null, editionDate: null, editionYear: null,
      releaseId: 'lita:99', source: 'lita', title: 'Quiet City', sourceUrl: 'https://lightintheattic.net/products/quiet-city' }] },
  }));
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { rememberAlbumId } from './server/services/radar/lib/album-id.mjs';
    rememberAlbumId('The Comets', 'Dusty Rooms', '${albumId}');
  `], { env: { ...process.env, DATA_DIR: dir }, timeout: 12000 });
  base = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, MUSIC_PROCESS: '0',
    REISSUE_WATCH: '0', KEXP_LOG: '0', CHARTS: '0', RPM: '0', PITCHFORK: '0', STATIONS: '0', APP_PASSWORD: '' }, stdio: 'ignore' });
  await expect.poll(async () => (await fetch(base + '/api/health').catch(() => null))?.status, { timeout: 12000 }).toBe(200);
});
test.afterAll(() => { server?.kill(); if (dir) rmSync(dir, { force: true, recursive: true }); });

test('Reissue Watch is a separate shelf in The Dig; filter labels and keep release links', async ({ page }) => {
  const r = await fetch(base + '/api/radar/reissues');
  expect(r.status).toBe(200);
  const { rows } = await r.json();
  expect(rows).toHaveLength(2);
  expect(rows.find(x => x.source === 'numero')).toMatchObject({ releaseId: 'numero:10', releaseGroupMbid: albumId });
  expect(rows.find(x => x.source === 'lita')).toMatchObject({ releaseId: 'lita:99', releaseGroupMbid: null });
  await page.goto(base + '/#view-reissue-watch');
  await expect(page.getByRole('heading', { name: 'Reissue Watch' })).toBeVisible();
  await expect(page.getByText('Original: 1973')).toBeVisible();
  await expect(page.getByText('Reissue: date not confirmed')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View at Numero Group' })).toHaveAttribute('href', 'https://numerogroup.com/products/dusty-rooms');
  await expect(page.getByText('Check failed. Showing picks from', { exact: false })).toBeVisible();
  await page.getByLabel('Label', { exact: true }).selectOption('lita');
  await expect(page.getByText('Quiet City')).toBeVisible();
  await expect(page.getByText('Dusty Rooms')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
