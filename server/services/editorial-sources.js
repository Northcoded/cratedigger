'use strict';

// Publisher-specific section readers. An unrecognised or gated page is not a list.
const { execFile } = require('node:child_process');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { safeFetch } = require('../lib/net');
const NC = require('../lib/no-country');
const exec = promisify(execFile);

const PRESS_URL = 'https://xpn.org/press-play/';
const HOSTS_2026 = 'https://xpn.org/our-hosts-10-favorite-albums-of-2026/';
const MEGA_2026 = 'https://xpn.org/wxpns-best-of-2026-mega-list-albums-of-the-year/';
const RANGE_2026 = 'https://readrange.com/top-50-albums-of-2026/';
const EDITORIAL_BLOGS = [
  { name: 'Raven Sings the Blues', url: 'https://ravensingstheblues.com/feed/', tier: 'small' },
  { name: 'RANGE', url: 'https://readrange.com/feed/', tier: 'small' },
  { name: 'Various Small Flames', url: 'https://varioussmallflames.co.uk/feed/', tier: 'small' },
];
const blogSource = name => EDITORIAL_BLOGS.some(b => b.name === name);
function editorialBlogItem(blog, item) {
  if (!EDITORIAL_BLOGS.some(b => b.url === blog.url)) return true;
  const title = String(item.title || ''), tags = (item.categories || []).map(c => c.trim());
  if (tags.some(NC.isCountryGenre) || tags.some(c => /^(?:best of(?: 20\d\d)?|lists|film|movies?|movie reviews|culture)$/i.test(c)) ||
      /^(?:(?:20\d\d )?(?:favo[u]?rite|best|top) (?:of|albums|reissues|records)|songs of the week)\b/i.test(title)) return false;
  if (blog.url === EDITORIAL_BLOGS[1].url) return tags.some(c => /^(?:music|album reviews|single reviews)$/i.test(c));
  if (blog.url === EDITORIAL_BLOGS[2].url) return tags.some(c => /^(?:new music|reviews|album reviews|previews|premieres)$/i.test(c));
  return true;
}
function editorialHeadline(item) {
  if (!blogSource(item.feed)) return null;
  const raw = String(item.title || ''), tags = (item.categories || []).map(c => c.toLowerCase().trim());
  const p = split(raw);
  if (!p || NC.isCountryArtist(p.artist)) return null;
  const type = tags.some(c => /^reissues?$/.test(c)) ? 'reissue' :
    tags.some(c => /^(?:new albums|album reviews)$/.test(c)) ? 'album' :
    tags.some(c => /^(?:tracks?|videos?|singles?)$/.test(c)) || /^[“"][^”"]+[”"]$/.test(p.title) ? 'track' :
    'article';
  return { artist: p.artist, title: p.title.replace(/^[“"]|[”"]$/g, ''), type };
}
const YEAR_END_SOURCES = [
  { id: 'xpn.org', name: 'WXPN', start: ['https://xpn.org/category/best-of-{year}/'],
    dated: { 2026: [`list:${HOSTS_2026}`, `list:${MEGA_2026}`] } },
  { id: 'readrange.com', name: 'RANGE', start: ['https://readrange.com/category/best-of/'],
    dated: { 2026: [`list:${RANGE_2026}`] } },
  { id: 'aquariumdrunkard.com', name: 'Aquarium Drunkard', start: ['https://aquariumdrunkard.com/category/{year}-year-in-review/', 'https://aquariumdrunkard.com/category/year-in-review/'] },
];

const text = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(
  /&#(x[\da-f]+|\d+);|&(amp|lt|gt|quot|apos|nbsp|ndash|mdash|lsquo|rsquo|ldquo|rdquo);/gi,
  (raw, num, named) => {
    if (!num) return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' })[named.toLowerCase()];
    const point = /^x/i.test(num) ? parseInt(num.slice(1), 16) : Number(num);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : raw;
  }).replace(/\s+/g, ' ').trim();
const slug = s => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
function pick(artist, title, pos = null, meta = {}) {
  if (!artist || !title || !/\p{L}/u.test(artist) || artist.length > 100 || title.length > 140 ||
      /https?:\/\/|www\./i.test(artist + title)) return null;
  return { artist, title, pos, ...meta };
}
function split(s, reverse = false, pos, meta) {
  const m = /^(.+?)\s+[–—-]\s+(.+)$/.exec(s);
  return m ? pick(m[reverse ? 2 : 1].trim(), m[reverse ? 1 : 2].trim(), pos, meta) : null;
}
const ranked = (s, sep) => new RegExp(`^#?(\\d{1,3})\\s*${sep}\\s*(.+)$`).exec(s);
const noNoise = html => String(html || '').replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
const result = (title, list, how = 'publisher rows', dropped = 0) => ({ title, kind: 'albums', list: list.filter(p => !NC.isCountryArtist(p.artist)), how, dropped });
const byRank = list => [...new Map(list.map(p => [p.pos, p])).values()].sort((a, b) => a.pos - b.pos);

function rangeRows(html) {
  const rows = [];
  for (const m of noNoise(html).matchAll(/<h3\b[^>]*class=["'][^"']*\belementor-post__title\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/gi)) {
    const r = ranked(text(m[1]), '\\|');
    const p = r && split(r[2], false, +r[1]); if (p) rows.push(p);
  }
  return byRank(rows);
}
function rangePages(html, base) {
  const urls = new Set(), canonical = new URL(base);
  if (!/^\/top-\d+-albums-of-20\d\d\/$/.test(canonical.pathname)) return [];
  for (const m of html.matchAll(/<a\b[^>]*class=["'][^"']*\bpage-numbers\b[^"']*["'][^>]*href=["']([^"']+)["']/gi)) {
    try {
      const u = new URL(m[1], canonical), rest = u.pathname.slice(canonical.pathname.length);
      if (u.origin === canonical.origin && u.pathname.startsWith(canonical.pathname) &&
          /^[2-9]\/$/.test(rest) && !u.search && !u.hash) urls.add(u.href);
    } catch {}
  }
  return [...urls].sort().slice(0, 8);
}
function wxpnEditorialRows(html) {
  const out = [];
  for (const m of noNoise(html).matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/gi)) {
    const body = m[1].replace(/<a\b[^>]*>\s*(?:Read and watch|Watch|Read)\s*<\/a>/gi, ' ');
    const r = ranked(text(body).replace(/\s+(?:Read and watch|Watch|Read)$/i, ''), '[.)]');
    if (!r) continue;
    let p = split(r[2], false, +r[1], { lane: 'Editorial' });
    if (!p) {
      // The album is often its own italic/subtitle span rather than separated by a dash.
      const pieces = body.split(/<br\b[^>]*>/i).map(text).filter(Boolean);
      const album = /<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/i.exec(body) ||
        /<span\b[^>]*class=["'][^"']*\b(?:album|subtitle)[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(body);
      if (pieces.length === 2) p = pick(pieces[0].replace(/^#?\d{1,3}\s*[.)]\s*/, ''), pieces[1], +r[1], { lane: 'Editorial' });
      else if (album && r[2].endsWith(text(album[1]))) p = pick(r[2].slice(0, -text(album[1]).length).trim(), text(album[1]), +r[1], { lane: 'Editorial' });
    }
    if (p) out.push(p);
  }
  return byRank(out);
}
function wxpnHostRows(html) {
  const out = [];
  for (const m of noNoise(html).matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h[23]\b|$)/gi)) {
    const curator = text(m[1]), ol = /<ol\b[^>]*>([\s\S]*?)<\/ol>/i.exec(m[2]);
    if (!ol || !curator || curator.length > 65) continue;
    const items = [...ol[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
    if (items.length < 3 || items.length > 15) continue;
    for (const [i, row] of items.entries()) {
      const r = ranked(text(row[1]), '[.)]');
      const p = split(r ? r[2] : text(row[1]), true, r ? +r[1] : i + 1, { curator, lane: 'Host ballots' }); if (p) out.push(p);
    }
  }
  return out;
}
// These are public album-list graphics linked by WXPN's 2026 article. Each asset is bound to that article's named host.
// The article itself is not scraped through gateways; the image is already a public publisher asset.
const WXPN_ASSETS = [
  [5, 'Jim McGuinn'], [1, 'Raina Douris'], [2, 'Dan Reed'], [3, 'Stephen Kallao'],
  [11, 'Kristen Kurtis'], [9, 'Mike Vasilikos'], [4, 'Bob Bumbera'], [12, 'Eric Schuman'],
  [10, 'Amber Miller'], [8, 'Bruce Warren'], [7, 'Jonny Meister'], [6, 'Wendy Rollins'],
];
function wxpnGraphicRows(ocr, curator) {
  const rows = [];
  for (const line of String(ocr).split(/\r?\n/)) {
    const r = ranked(line.trim(), '[.)]');
    if (!r || +r[1] < 1 || +r[1] > 10) continue;
    const p = split(r[2], true, +r[1], { curator, lane: 'Host ballots' });
    if (p) rows.push(p);
  }
  const clean = byRank(rows);
  return clean.length >= 5 ? clean : [];
}
function confidentOcrLines(tsv) {
  const lines = new Map();
  for (const row of String(tsv).split(/\r?\n/)) {
    const c = row.split('\t');
    if (c[0] !== '5' || c.length < 12 || !c[11].trim()) continue;
    const key = c.slice(1, 5).join(':'), line = lines.get(key) || [];
    line.push({ word: c.slice(11).join(' ').trim(), conf: Number(c[10]) }); lines.set(key, line);
  }
  const recognised = [];
  const rank = /^[1-9](?:0)?[.)]$/;
  const p = [...lines.values()];
  const lineText = line => line.map(w => w.word).join(' ');
  const reliablyRead = words => words.length > 1 &&
    words.every(w => Number.isFinite(w.conf) && w.conf >= 45) &&
    words.reduce((n, w) => n + w.conf, 0) / words.length >= 75;
  const verbal = line => line.filter(w => /[\p{L}\p{N}]/u.test(w.word));
  for (let i = 0; i < p.length; i++) {
    const words = verbal(p[i]);
    if (!words.length || !rank.test(words[0].word) || words[0].conf < 75 || !reliablyRead(words)) continue;
    let s = lineText(p[i]);
    if (!/\s+[–—-]\s+/.test(s) && p[i+1] && !rank.test(p[i+1][0].word)) {
      const next = lineText(p[i+1]);
      // A long title sometimes wraps before its printed artist separator. Join only the immediate, readable line
      // carrying that separator; never create a rank or repair any of the words OCR returned.
      if (/^(?:[–—-]\s+)|\s+[–—-]\s+/.test(next) && reliablyRead(verbal(p[i+1]))) s += ' ' + next;
    }
    recognised.push(s);
  }
  return recognised.join('\n');
}
async function readHostGraphic(id) {
  const url = `https://xpn.org/wp-content/uploads/2026/11/${id}-819x1024.png`;
  const { buf, type, url: final } = await safeFetch(url, { timeout: 10000 }, 3 * 1024 * 1024);
  if (host(final) !== 'xpn.org' || !/^image\/png\b/i.test(type) || buf.length < 24 ||
      buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      buf.readUInt32BE(16) > 2400 || buf.readUInt32BE(20) > 2400) throw new Error('WXPN did not return its ballot graphic');
  const tmp = await mkdtemp(join(tmpdir(), 'wxpn-ballot-'));
  try {
    const p = join(tmp, 'ballot.png'); await writeFile(p, buf);
    const response = await exec('tesseract', [p, 'stdout', '--psm', '6', 'tsv'], { timeout: 10000, maxBuffer: 64 * 1024, env: { ...process.env, OMP_THREAD_LIMIT: '1' } });
    return confidentOcrLines(response.stdout);
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
async function read2026HostGraphics(read = readHostGraphic) {
  const out = []; let dropped = 0, failures = 0;
  for (let i = 0; i < WXPN_ASSETS.length; i += 2) {
    const batch = await Promise.allSettled(WXPN_ASSETS.slice(i, i + 2).map(async ([id, curator]) => wxpnGraphicRows(await read(id), curator)));
    for (const rows of batch) {
      const list = rows.status === 'fulfilled' ? rows.value : [];
      if (!list.length) failures++;
      out.push(...list); dropped += 10 - list.length;
    }
  }
  if (!out.length) throw new Error('Could not read the public WXPN ballot graphics; OCR may be unavailable');
  return result('Our hosts’ 10 favorite albums of 2026', out, failures || dropped ? 'publisher graphics, OCR (unreadable ranks omitted; check names against source)' : 'publisher graphics, OCR (check names against source)', dropped);
}

function wxpnPressRows(html, url = PRESS_URL) {
  const raw = noNoise(html), part = /<h[2-4]\b[^>]*>\s*PRESS PLAY on these new releases\s*<\/h[2-4]>([\s\S]*?)(?=<h[2-4]\b|$)/i.exec(raw);
  if (!part) return [];
  const published = /<meta\b[^>]*property=["']article:published_time["'][^>]*content=["'](\d{4}-\d\d-\d\d)/i.exec(html) ||
    /<time\b[^>]*datetime=["'](\d{4}-\d\d-\d\d)/i.exec(html);
  const out = new Map();
  for (const a of part[1].matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
    const line = text(a[1]), m = /^(.+?)\s*CHECK OUT\s*:/i.exec(line);
    const p = m && split(m[1]); if (!p || NC.isCountryArtist(p.artist)) continue;
    const uid = `press-play:${slug(p.artist)}|${slug(p.title)}`;
    if (!out.has(uid)) out.set(uid, { uid, artist: p.artist, title: p.title, type: 'album', feed: 'Press Play', date: published?.[1] || null, url });
  }
  return [...out.values()];
}

function isYearList(site, url) {
  const h = host(url), p = new URL(url).pathname;
  if (h === 'readrange.com') return /^\/top-\d+-albums-of-20\d\d\/$/.test(p);
  if (h === 'xpn.org') return /(?:hosts?.*albums|mega-list.*albums-of-the-year)/i.test(p) && !/^\/category\//i.test(p);
  if (h === 'aquariumdrunkard.com') return /\/aquarium-drunkard-20\d\d-year-in-review\/$/.test(p);
  return true;
}
async function readSpecific(url, fetchHtml, { titleOf, readGeneric }) {
  const h = host(url), p = new URL(url).pathname;
  if (url === HOSTS_2026) return read2026HostGraphics();
  if (h === 'xpn.org') {
    const { html } = await fetchHtml(url), rows = /host/i.test(p) ? wxpnHostRows(html) : wxpnEditorialRows(html);
    if (rows.length < 3) throw new Error('WXPN did not publish a readable list at this address');
    return result(titleOf(html), rows);
  }
  if (h === 'readrange.com') {
    const { html } = await fetchHtml(url), title = titleOf(html), rows = rangeRows(html);
    for (const page of rangePages(html, url)) rows.push(...rangeRows((await fetchHtml(page)).html));
    const list = byRank(rows), n = Number(/\btop\s+(\d{1,3})\s+albums\b/i.exec(title)?.[1]);
    if (list.length < 3 || (n && (list.length !== n || list.some((x, i) => x.pos !== i + 1)))) throw new Error('RANGE did not publish a complete ranked album list at this address');
    return result(title, list);
  }
  if (h === 'aquariumdrunkard.com') {
    const { html } = await fetchHtml(url);
    if (/\brcp-no-access\b/.test(html)) throw new Error('Aquarium Drunkard keeps this list for subscribers');
    return readGeneric(html, url);
  }
  return null;
}
module.exports = { EDITORIAL_BLOGS, editorialBlogItem, editorialHeadline, PRESS_URL, HOSTS_2026, MEGA_2026, RANGE_2026, YEAR_END_SOURCES, isYearList, readSpecific,
  rangeRows, rangePages, wxpnEditorialRows, wxpnHostRows, wxpnGraphicRows, confidentOcrLines, wxpnPressRows, read2026HostGraphics };
