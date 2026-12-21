import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const a = '75878c0a-b9ba-478d-b6fd-7c80b74d1f62', b = 'fdec4321-0c9d-4d7f-9666-3ed8e031bfec';
const record = (id = a, artist = 'Crate Test', extra = {}) => ({ id, score: 100, title: 'Deep Cut', 'primary-type': 'Album', 'artist-credit': [{ name: artist }], ...extra });
let dir, AI;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'crate-album-'));
  Object.assign(process.env, { DATA_DIR: dir, GET_MUSIC_DIR: join(dir, 'music'), RADAR_DB: join(dir, 'cadence.db'), YL_BUILTIN: '0', YL_ALWAYS_FRESH: '1', RADAR_MB: '0' });
  AI = await import('../server/services/radar/lib/album-id.mjs');
});
test.afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('requires exact title and full credited artist, no ambiguity or pressing IDs', () => {
  const select = (rows, count = rows.length) => AI.exactReleaseGroup({ 'release-groups': rows, count }, 'Crate Test', 'Deep Cut');
  expect(select([record(a), record(b, 'Somebody else')])?.id).toBe(a);
  expect(select([record(a, 'Somebody else')])).toBeNull();
  expect(select([record(a, 'Crate Test', { title: 'Deep Cuts' })])).toBeNull();
  expect(select([record(a, 'Crate Test', { 'primary-type': 'Single' })])).toBeNull();
  expect(select([record(a, 'Crate Test', { 'artist-credit': [{ name: 'Crate Test', joinphrase: ' & ' }, { name: 'Collaborator' }] })])).toBeNull();
  expect(select([record(a), record(b)])).toBeNull();
  expect(select([record(a)], 11)).toBeNull();
  expect(AI.groupId('7103115')).toBeNull();
  expect(AI.providerGroup({ source: 'listenbrainz', type: 'album', url: 'https://musicbrainz.org/release/' + a })).toBeNull();
  expect(AI.providerGroup({ source: 'blogs', type: 'album', url: 'https://musicbrainz.org/release-group/' + a })).toBeNull();
});

test('shared cache deduplicates Radar while keeping conflicting authoritative group IDs distinct', async () => {
  const { allAlbums } = await import('../server/services/radar/lib/buzz.mjs');
  const { withArt } = await import('../server/services/radar/lib/coverart.mjs');
  const signal = (title, source, id) => ({ artist: 'Crate Test', title, source, type: 'album', url: id && 'https://musicbrainz.org/release-group/' + id, first_seen: 10000, last_seen: 10000 });
  const rows = [signal('Deep Cut', 'listenbrainz', a), signal('Deep Cut (Deluxe)', 'kexp', a)];
  expect(withArt(rows.slice()).map(r => r.releaseGroupMbid)).toEqual([a,a]);
  expect(AI.knownAlbumId('CRATE TEST', 'Deep Cut (Deluxe)')).toBe(a);
  const render = (sig) => allAlbums({ t: 10000, snaps: [], sig, weight: () => 1, communityWeight: 1, name: x => x });
  expect(render([...rows, signal('Deep Cut (Deluxe)', 'blogs')])).toEqual([expect.objectContaining({ releaseGroupMbid: a, subs: ['listenbrainz','kexp','blogs'] })]);
  const conflict = signal('Deep Cut', 'kexp', b);
  withArt([conflict]); expect(AI.knownAlbumId('Crate Test','Deep Cut')).toBeNull();
  expect(render([...rows, conflict]).map(x => x.releaseGroupMbid)).toEqual([a,b]);
});

test('Year-end summaries merge known album aliases and ownership follows the same album', async () => {
  const Y = require('../server/services/yearlists.js'), G = require('../server/services/getmusic.js');
  const title = 'Bright Eyes'; const alias = 'Bright Eyes Stereo';
  AI.rememberAlbumId('Some Artist', title, a);
  AI.rememberAlbumId('Some Artist', alias, a);
  const fillers = '\nOther Band - A Record\nExtra Band - Another Record\nFourth Band - More Record';
  expect(await Y.bring({ year: 2022, pub: 'First Magazine', title: '2022 Albums', kind: 'albums', text: 'Some Artist - ' + title + fillers })).toMatchObject({ ok: true });
  expect(await Y.bring({ year: 2022, pub: 'Second Magazine', title: '2022 Albums', kind: 'albums', html: '<h2>Some Artist - ' + alias + '</h2>' + fillers.trim().split('\n').map(x => '<h2>' + x + '</h2>').join('') })).toMatchObject({ ok: true });
  const view = await Y.view(2022);
  expect(view.all.filter(x => x.releaseGroupMbid === a)).toEqual([expect.objectContaining({ sites: 2 })]);
  // Feed the scanned library's relative paths as ownedAlbums would see them after scanning the filesystem.
  G._lib.at = Date.now(); G._lib.items = new Map([['some artist|different title', 'Some Artist/' + alias + '/song.flac']]);
  expect(await Y.owned([{ artist: 'Some Artist', title, kind: 'albums' }])).toEqual({ 'some artist|bright eyes': { album: true, releaseGroupMbid: a } });
  // Client-supplied IDs, lookalike titles and not-in-library folders do not leak into ownership.
  expect(await Y.owned([{ artist: 'Some Artist', title: 'Bright', kind: 'albums', releaseGroupMbid: a }])).toEqual({});
});
