'use strict';
// The official Polaris album archive. Tiers are memberships (not rankings), and a record
// can be in all three. A prize year is not necessarily the album's original release year.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const SK = require('../lib/songkey');
const DAY = 86400e3;
const ORIGIN = 'https://polarismusicprize.ca';
const INDEX = ORIGIN + '/past-album-prize-winners-and-nominees/';
const FILE = path.join(process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data'), 'polaris.db');
const JOB = 'polaris-archive';
const MAX_YEAR = () => new Date().getUTCFullYear();
const TIERS = ['winner', 'shortlist', 'longlist'];
const ATTR = /([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const attrs = tag => Object.fromEntries([...tag.matchAll(ATTR)].map(m => [m[1].toLowerCase(), m[2] ?? m[3]]));
const ENT = { amp: '&', apos: "'", quot: '"', nbsp: ' ', lt: '<', gt: '>', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', eacute: 'é', Eacute: 'É', egrave: 'è', agrave: 'à', ouml: 'ö', ocirc: 'ô', ccedil: 'ç' };
const txt = s => String(s || '').replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] || ENT[e.toLowerCase()] || m;
  const cp = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : m;
}).replace(/\s+/g, ' ').trim();
function official(href, pattern) {
  try {
    const u = new URL(href, ORIGIN);
    if (u.origin === ORIGIN && !u.username && !u.password && pattern.test(u.pathname)) return ORIGIN + u.pathname.replace(/\/?$/, '/');
  } catch {}
  return null;
}
function parseIndex(html, maxYear = MAX_YEAR()) {
  const found = new Map();
  for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
    const url = official(attrs(m[0]).href, /^\/20\d{2}-nominees\/?$/);
    if (!url) continue;
    const year = Number(url.slice(ORIGIN.length + 1, ORIGIN.length + 5));
    if (year >= 2006 && year <= maxYear) found.set(year, url);
  }
  return [...found].sort((a, b) => b[0] - a[0]).map(([year, url]) => ({ year, url }));
}
const divs = html => [...html.matchAll(/<div\b[^>]*>/gi)].map(m => ({ at: m.index, end: m.index + m[0].length, ...attrs(m[0]) }));
const hasClass = (el, cls) => (el.class || '').split(/\s+/).includes(cls);
function field(html, nodes, cls) {
  const node = nodes.find(x => hasClass(x, cls));
  if (!node) return '';
  return txt(html.slice(node.end).split(/<\/div\s*>/i, 1)[0]);
}
function parseYear(html, year) {
  const heading = txt((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]);
  if (!new RegExp('^' + year + '\\s+(?:Album Prize\\s+)?Nominees$', 'i').test(heading)) throw new Error('Polaris nominees heading not found for ' + year);
  const groups = divs(html).filter(d => TIERS.some(t => d.id === 'nominees-' + t));
  const counts = { winner: 0, shortlist: 0, longlist: 0 }, rows = new Map();
  for (const [i, group] of groups.entries()) {
    const tier = group.id.slice('nominees-'.length);
    const end = groups[i + 1]?.at || html.length;
    const body = html.slice(group.end, end).split(new RegExp('<!--\\s*/nominees-' + tier + '\\s*-->', 'i'), 1)[0];
    const cards = divs(body).filter(d => hasClass(d, 'nominee'));
    const seen = new Set();
    for (const [j, card] of cards.entries()) {
      const chunk = body.slice(card.end, cards[j + 1]?.at || body.length), fields = divs(chunk);
      const artist = field(chunk, fields, 'nominee-name'), title = field(chunk, fields, 'nominee-title');
      if (!artist || !title || artist.length > 300 || title.length > 300) throw new Error('Incomplete Polaris ' + tier + ' entry');
      const key = SK.songKey(artist, title);
      let albumUrl = null;
      for (const m of chunk.matchAll(/<a\b[^>]*>/gi)) {
        albumUrl = official(attrs(m[0]).href, /^\/album\/[\w%.-]+\/?$/);
        if (albumUrl) break;
      }
      const row = rows.get(key) || { artist, title, albumUrl, tiers: [] };
      if (!row.albumUrl && albumUrl) row.albumUrl = albumUrl;
      if (!seen.has(key)) { seen.add(key); row.tiers.push(tier); }
      rows.set(key, row);
    }
    counts[tier] = seen.size;
  }
  // Do not let clipped HTML replace a good archive. 2006/07 predate the published longlist.
  // Polaris currently lists 41 distinct cards for 2014: retain all of them as printed.
  if (counts.winner !== 1 || counts.shortlist !== 10 || (year >= 2008 && counts.longlist !== (year === 2014 ? 41 : 40))) {
    throw new Error('Unexpected Polaris tier counts: ' + TIERS.map(t => counts[t] + ' ' + t).join(', '));
  }
  return { counts, rows: [...rows.values()].map(r => ({ ...r, tiers: TIERS.filter(t => r.tiers.includes(t)) })) };
}
let db;
function open() {
  if (db) return db;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  db = new DatabaseSync(FILE);
  db.exec(`PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS polaris_year (year INTEGER PRIMARY KEY, url TEXT NOT NULL, at INTEGER, next INTEGER NOT NULL DEFAULT 0, error TEXT, data TEXT);
    CREATE TABLE IF NOT EXISTS polaris_index (id INTEGER PRIMARY KEY CHECK(id = 1), next INTEGER NOT NULL DEFAULT 0, error TEXT);
    INSERT OR IGNORE INTO polaris_index (id) VALUES (1);`);
  return db;
}
async function fetchPage(url) {
  const { buf, url: received } = await require('../lib/net').safeFetch(url,
    { headers: { Accept: 'text/html', 'User-Agent': 'Stereo/1 (self-hosted music app)' }, timeout: 15000 }, 2 * 1024 * 1024);
  if (new URL(received).origin !== ORIGIN) throw new Error('Unexpected Polaris source address');
  return buf.toString('utf8');
}
async function step({ fetch = fetchPage, now = Date.now(), maxYear = MAX_YEAR() } = {}) {
  const d = open(), index = d.prepare('SELECT next FROM polaris_index WHERE id = 1').get();
  if (index.next <= now) {
    try {
      const years = parseIndex(await fetch(INDEX), maxYear);
      if (!years.some(x => x.year === 2006)) throw new Error('Polaris archive index missing its first year');
      const add = d.prepare('INSERT OR IGNORE INTO polaris_year (year, url) VALUES (?, ?)');
      for (const { year, url } of years) add.run(year, url);
      d.prepare('UPDATE polaris_index SET next = ?, error = NULL WHERE id = 1').run(now + 7 * DAY);
      return { again: 20e3, note: 'Polaris: found ' + years.length + ' published prize years' };
    } catch (e) {
      d.prepare('UPDATE polaris_index SET next = ?, error = ? WHERE id = 1').run(now + 3600e3, e.message.slice(0, 180));
      return { again: 20e3, note: 'Polaris archive index will retry' };
    }
  }
  const row = d.prepare('SELECT year, url FROM polaris_year WHERE next <= ? ORDER BY (at IS NULL) DESC, year DESC LIMIT 1').get(now);
  if (!row) {
    const next = d.prepare('SELECT MIN(next) AS n FROM polaris_year').get().n ?? index.next;
    return { again: Math.max(20e3, Math.min(DAY, Math.min(index.next, next) - now)), note: 'Polaris archive is up to date' };
  }
  const { year, url } = row;
  try {
    const data = parseYear(await fetch(url), year);
    d.prepare('UPDATE polaris_year SET at = ?, next = ?, error = NULL, data = ? WHERE year = ?')
      .run(now, now + (year >= maxYear - 1 ? 7 : 365) * DAY, JSON.stringify(data), year);
    return { again: 20e3, note: 'Polaris ' + year + ': ' + data.rows.length + ' distinct nominees' };
  } catch (e) {
    d.prepare('UPDATE polaris_year SET next = ?, error = ? WHERE year = ?').run(now + 3600e3, e.message.slice(0, 180), year);
    return { again: 20e3, note: 'Polaris ' + year + ' will retry' };
  }
}
function view(year) {
  const d = open();
  const years = d.prepare('SELECT year, at FROM polaris_year ORDER BY year DESC').all();
  const selected = years.some(x => x.year === year) ? year : years[0]?.year || null;
  const { url, at, error, data } = selected ? d.prepare('SELECT url, at, error, data FROM polaris_year WHERE year = ?').get(selected) : {};
  return {
    year: selected, years, url: url || INDEX, at: at || null, retrying: !!(error || (!selected && d.prepare('SELECT error FROM polaris_index WHERE id = 1').get().error)),
    ...(data ? JSON.parse(data) : { rows: [], counts: null }),
  };
}

// Match exact normalized album names (never an artist-only play or the title of a track).
const radioCache = new Map();
async function airplay(artist, title, query) {
  const k = SK.songKey(artist, title), entry = radioCache.get(k);
  if (!query && entry && Date.now() - entry.at < 3600e3) return entry.n;
  const r = await (query || require('./kexp-log').query)('SELECT album, COUNT(*) AS n FROM kexp_plays WHERE artist = ? COLLATE NOCASE AND album IS NOT NULL GROUP BY album', [artist]);
  const titleKey = SK.titleKey(title);
  const n = titleKey ? r.reduce((sum, x) => sum + (SK.titleKey(x.album) === titleKey ? x.n : 0), 0) : 0;
  if (!query) {
    if (radioCache.size > 2000) radioCache.clear();
    radioCache.set(k, { at: Date.now(), n });
  }
  return n;
}
const folderKey = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
async function matches(rows) {
  const ND = require('./navidrome'), GM = require('./getmusic'), MUSIC = process.env.MUSIC_DIR || '/music';
  let navidrome = false, folder = {}, folderAvailable = false, discogs = null;
  await Promise.all([
    (async () => { try { if (await ND.ready() && !ND._lib.error) navidrome = true; } catch {} })(),
    (async () => { try { await fs.promises.access(MUSIC, fs.constants.R_OK); folder = await GM.ownedAlbums(rows); folderAvailable = true; } catch {} })(),
    (async () => { try {
      const D = await import('./radar/lib/discogs.mjs'), status = D.discogsSummary();
      if (status.on && !status.pending) discogs = D.discogsIndex().own;
    } catch {} })(),
  ]);
  const libraries = [navidrome && 'Navidrome', folderAvailable && 'music folders', discogs && 'Discogs'].filter(Boolean);
  const data = {};
  await Promise.all(rows.map(async ({ artist, title }) => {
    const key = SK.songKey(artist, title);
    const has = !!((navidrome && ND.albumPlays(artist, title)) || discogs?.has(key) || folder[folderKey(artist) + '|' + folderKey(title)]);
    const plays = await airplay(artist, title).catch(() => null);
    data[key] = { owned: libraries.length ? has : null, kexpPlays: plays };
  }));
  return { libraries, matches: data };
}
if (process.env.POLARIS !== '0' && (process.env.POLARIS === '1' || (!process.env.CI && process.env.YL !== '0'))) {
  require('../lib/scheduler').add(JOB, step, { label: 'Polaris: backfill the Canadian album prize archive', quiet: true, every: DAY, first: 30 * 60e3, retry: 3600e3 });
}
module.exports = { INDEX, FILE, JOB, parseIndex, parseYear, open, step, view, matches, airplay };
