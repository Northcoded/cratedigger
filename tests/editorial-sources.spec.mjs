import { test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import editorial from '../server/services/editorial-sources.js';
// this file changes process.env for its own checks: put it back afterwards, so later files in the same worker
// (and the processes they start) don't inherit it (2026-12-25: For you read another file's database this way)
const ENV_BEFORE = { ...process.env };
test.afterAll(() => { for (const k of Object.keys(process.env)) if (!(k in ENV_BEFORE)) delete process.env[k]; Object.assign(process.env, ENV_BEFORE); });
const dir = mkdtempSync(join(tmpdir(), 'editorial-sources-test-'));
const prior = { DATA_DIR: process.env.DATA_DIR, RADAR_DATA: process.env.RADAR_DATA };
process.env.DATA_DIR = dir;
process.env.RADAR_DATA = join(dir, 'radar');
test.afterAll(() => {
  for (const [key, value] of Object.entries(prior)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  rmSync(dir, { recursive: true, force: true });
});
const { blogList, DEFAULT_BLOGS, DEFAULT_CFG, SOURCES } = await import('../server/services/radar/lib/sources.mjs');

const { RANGE_2026, PRESS_URL, wxpnHostRows, wxpnEditorialRows, wxpnGraphicRows, confidentOcrLines, wxpnPressRows,
  readSpecific, read2026HostGraphics, rangePages, editorialBlogItem, editorialHeadline, EDITORIAL_BLOGS } = editorial;

test('editorial RSS sources migrate untouched defaults without replacing customised feeds', () => {
  const old = DEFAULT_BLOGS.slice(0, -3);
  const configured = blogList({ blogs: old });
  for (const source of EDITORIAL_BLOGS) assert.equal(configured.filter(x => x.url === source.url).length, 1);
  const custom = [{ name: 'Custom', url: 'https://music.example.org/feed' }];
  assert.deepEqual(blogList({ blogs: custom }).map(b => b.url), [custom[0].url]);
  assert.ok(DEFAULT_BLOGS.length <= 64 && DEFAULT_CFG.on.wxpn && SOURCES.wxpn.site === PRESS_URL);
  assert.equal(DEFAULT_BLOGS.filter(x => x.name === 'Aquarium Drunkard').length, 1);
});
test('new blog filters skip nonmusic, publication lists and left-out genres; reissues are not new albums', () => {
  const [raven, range, flames] = EDITORIAL_BLOGS;
  assert.equal(editorialBlogItem(range, { title: 'A new movie', categories: ['Movie Reviews'] }), false);
  assert.equal(editorialBlogItem(range, { title: 'Best Albums', categories: ['Lists', 'Music'] }), false);
  assert.equal(editorialBlogItem(range, { title: 'A/B – Dream', categories: ['Music'] }), true);
  assert.equal(editorialBlogItem(flames, { title: 'Post', categories: ['New Music'] }), true);
  assert.equal(editorialBlogItem(raven, { title: 'A review', categories: ['Country'] }), false);
  assert.deepEqual(editorialHeadline({ feed: raven.name, title: 'The Comets – Early Tapes', categories: ['Reissues'] }),
    { artist: 'The Comets', title: 'Early Tapes', type: 'reissue' });
});
test('RANGE follows publisher pagination as one list, keeping printed rank', async () => {
  const row = n => `<h3 class="elementor-post__title"><a>${n} | Artist ${n} &#8211; Record ${n}</a></h3>`;
  const page2 = RANGE_2026 + '2/';
  const top = `<title>Top 4 Albums</title>${row(4)}${row(3)}
    <a class="page-numbers" href="${page2}">2</a><a class="page-numbers" href="https://other.example/2/">Fake</a>`;
  assert.deepEqual(rangePages(top, RANGE_2026), [page2]);
  const fetch = async u => ({ html: u === RANGE_2026 ? top : row(2) + row(1) });
  const list = await readSpecific(RANGE_2026, fetch, { titleOf: () => 'Top 4 Albums' });
  assert.deepEqual(list.list.map(x => [x.pos, x.artist, x.title]), [1, 2, 3, 4].map(n => [n, 'Artist ' + n, 'Record ' + n]));
  await assert.rejects(readSpecific(RANGE_2026, async () => ({ html: top }), { titleOf: () => 'Top 4 Albums' }), /complete ranked/);
});
test('WXPN host ballots keep curator/rank; editorial does not make a second publisher', async () => {
  const hosts = `<h3>A. Presenter</h3><p>About the DJ</p><ol><li>Record A — Band A</li>
    <li>Record B — Band B</li><li>Record C — Band C</li></ol><h3>Related</h3><p>General story.</p>`;
  assert.deepEqual(wxpnHostRows(hosts).map(x => [x.pos, x.curator, x.artist]), [1, 2, 3].map((n, i) => [n, 'A. Presenter', 'Band ' + 'ABC'[i]]));
  assert.deepEqual(wxpnEditorialRows('<h2><img src="safe"> 7. Example Group <em>Space Album</em><a>Watch</a></h2>'),
    [{ artist: 'Example Group', title: 'Space Album', pos: 7, lane: 'Editorial' }]);
  const xpn = editorial.YEAR_END_SOURCES.filter(s => s.id === 'xpn.org');
  assert.equal(xpn.length, 1); assert.equal(xpn[0].dated[2026].length, 2);
});
test('WXPN graphic OCR skips unreadable ranks rather than guessing and names its source', async () => {
  const good = ['1. One - Band A', '2. Two - Band B', '4. Four - Band D', '5. Five - Band E', '6. Six - Band F'].join('\n');
  assert.deepEqual(wxpnGraphicRows(good, 'DJ').map(x => x.pos), [1, 2, 4, 5, 6]);
  const words = [['1.','95'], ['Record','87'], ['–','55'], ['Artist','90'], ['2.','41'], ['Guess','90']];
  const tsv = words.map(([w, c], i) => ['5', '1', '1', '1', i < 4 ? '1' : '2', ''+i, '0', '0', '0', '0', c, w].join('\t')).join('\n');
  assert.equal(confidentOcrLines(tsv), '1. Record – Artist');
  const wrapped = [[['3.',95],['Long',95],['Record',95]], [['—',60],['Other',95],['Artist',95]]]
    .flatMap((line, i) => line.map(([w, c], j) => ['5', '1', '1', '1', i+1, j, '0', '0', '0', '0', c, w].join('\t'))).join('\n');
  assert.equal(confidentOcrLines(wrapped), '3. Long Record — Other Artist');
  const list = await read2026HostGraphics(async id => id === 5 ? good : '');
  assert.equal(list.list[0].curator, 'Jim McGuinn'); assert.match(list.how, /OCR/); assert.equal(list.dropped, 115);
});
test('WXPN Press Play reads release cards only, with deterministic IDs and a source date', () => {
  const fixture = `<meta property="article:published_time" content="2026-12-03T08:00:00Z"><p><a>Distraction</a></p>
    <h2>PRESS PLAY on these new releases</h2><a><strong>Example Artist – A Real Album</strong><em>CHECK OUT: a song</em></a>
    <a>Example Artist – A Real Album CHECK OUT: another song</a><h2>Back Catalog</h2><a>Noise – Another Name CHECK OUT: no</a>`;
  const rows = wxpnPressRows(fixture);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { artist: 'Example Artist', title: 'A Real Album', type: 'album', feed: 'Press Play', date: '2026-12-03',
    url: PRESS_URL, uid: 'press-play:example-artist|a-real-album' });
});
test('Aquarium Drunkard subscriber-only years are not parsed, guessed or duplicated', async () => {
  const url = 'https://aquariumdrunkard.com/2026/12/14/aquarium-drunkard-2026-year-in-review/';
  await assert.rejects(readSpecific(url, async () => ({html:'<article class="rcp-no-access">A teaser</article>'}),
    { readGeneric: () => assert.fail('subscriber page parsed') }), /for subscribers/);
});
