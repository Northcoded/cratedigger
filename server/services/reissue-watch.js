'use strict';
// A shelf of label-documented vinyl reissues, deliberately outside Radar's voting and ranking.
const fs = require('node:fs');
const path = require('node:path');
const { safeFetch } = require('../lib/net');
const NC = require('../lib/no-country');
const { decode } = require('../lib/feedparse');

const LABELS = [
  { id: 'numero', name: 'Numero Group', origin: 'https://numerogroup.com', collections: ['pre-orders', 'grail-reissues-lost-to-time-hard-to-find'] },
  { id: 'lita', name: 'Light in the Attic', origin: 'https://lightintheattic.net', collections: ['just-added', 'light-in-the-attic'] },
];
const COLLECTION_LIMIT = 45, DETAIL_LIMIT = 12;
const DATE = '(20\\d{2})-(\\d{2})-(\\d{2})';
const YEAR = '(19[0-9]{2}|20[0-9]{2})';
const REISSUE = /\b(?:reiss(?:ue|ued|ues|uing)|re[- ]releas(?:e|ed|es|ing)|re[- ]press(?:ed|es|ing)?|\d+(?:st|nd|rd|th) anniversary (?:[a-z-]+ ){0,3}(?:edition|remaster)|(?:return(?:s|ing)?|back) (?:to|on) (?:vinyl|print)|on vinyl for the first time since)\b/i;
const PRODUCT = /^[a-z0-9](?:[a-z0-9-]{0,178}[a-z0-9])?$/;
const plain = text => decode(decode(String(text || '').replace(/<[^>]*>/g, ' '))).replace(/\s+/g, ' ').trim();
const editionsOf = (tags, body) => {
  const dateTags = tags.map(t => t.match(/^(?:release(?:d| date)?|street date)\s*:?\s*(\d{1,2})\/(\d{1,2})\/(20\d{2})$/i))
    .filter(Boolean).map(m => validDay(m[3], m[1], m[2]));
  const iso = new RegExp('^(?:released|release date|street date)\\s*:?\\s*' + DATE + '$', 'i');
  for (const tag of tags) { const m = tag.match(iso); if (m) dateTags.push(validDay(m[1], m[2], m[3])); }
  for (const m of body.matchAll(new RegExp('(?:^|[.!?]\\s+)\\s*(?:reissue release date|reissue date|release date|street date)\\s*:\\s*' + DATE + '\\b', 'gi')))
    dateTags.push(validDay(m[1], m[2], m[3]));
  const days = [...new Set(dateTags.filter(Boolean))];
  const years = [...new Set([...body.matchAll(new RegExp('\\b(?:new\\s+)?' + YEAR + '\\s+(?:(?:vinyl|LP)\\s+edition|reissue|repress)\\b', 'gi'))].map(m => +m[1]))];
  const dayYear = days.length === 1 ? +days[0].slice(0, 4) : null;
  if (days.length === 1 && (!years.length || years.length === 1 && years[0] === dayYear)) return { editionDate: days[0], editionYear: dayYear };
  if (!days.length && years.length === 1) return { editionDate: null, editionYear: years[0] };
  return { editionDate: null, editionYear: null };
};
function validDay(y, m, d) {
  const str = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const dt = new Date(str + 'T00:00:00.000Z');
  return Number.isFinite(+dt) && dt.toISOString().slice(0, 10) === str ? str : null;
}
function originalOf(body) {
  // Dates for recording, founding a band, a different LP, or Shopify publishing/stock aren't original issue dates.
  const patterns = [
    '\\boriginally (?:issued|released|published|pressed)\\b[^.!?]{0,42}?\\bin\\s+' + YEAR + '\\b',
    '\\boriginally (?:issued|released|published|pressed)\\s+' + YEAR + '\\b',
    '\\bin ' + YEAR + ',[^.!?]{15,155}?(?:self-titled debut|self-titled album)\\b',
    '\\breleased on [^.!?]{2,45} in ' + YEAR + '\\b',
    '\\bfirst (?:issued|released|pressed)\\s+in\\s+' + YEAR + '\\b',
    '\\b(?:first|definitive|official|vinyl)\\s+(?:ever\\s+)?(?:vinyl\\s+)?(?:reissue|re-release)\\s+of\\s+(?:the\\s+)?(?:classic\\s+)?' + YEAR + '\\s+(?:album|LP|single)\\b',
  ];
  const hits = [...new Set(patterns.flatMap(re => [...body.matchAll(new RegExp(re, 'gi'))].map(m => +m[1])))];
  return hits.length === 1 ? hits[0] : null;
}
function getArtist(label, product, page = '') {
  // Shop vendors on LITA are labels, not artists. Don't assume the brand is a performer on either shop.
  if (label.id === 'lita') return (plain(String(product.body_html || '').match(/\[\[Artist\]\]\s*(?:<[^>]+>\s*)*([^<\[]+)/i)?.[1]) || plain(page.match(/<p\b[^>]*class=["'][^"']*\bartist_name\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1])).slice(0, 200) || null;
  const detail = plain(page.match(/<h1\b[^>]*class=["'][^"']*\bproduct-title\b[^"']*["'][^>]*>\s*<span\b[^>]*>([\s\S]*?)<\/span>\s*<span\b/i)?.[1]);
  const vendor = plain(product.vendor);
  return (detail || vendor && !/^numero(?: group)?$/i.test(vendor) && vendor || '').slice(0, 200) || null;
}
function candidate(label, p) {
  if (!p || !PRODUCT.test(p.handle || '') || !Number.isSafeInteger(p.id) || p.id <= 0) return null;
  const title = plain(p.title).slice(0, 250), text = plain(p.body_html).slice(0, 20000);
  const tags = Array.isArray(p.tags) ? p.tags.filter(t => typeof t === 'string') : [];
  if (label.id === 'lita' && !/^light in the attic(?: records)?$/i.test(plain(p.vendor))) return null;
  if (!/^(?:music|album|EP|single)$/i.test(p.product_type || '') || !title || tags.some(NC.isCountryGenre) || NC.isCountryArtist(getArtist(label, p))) return null;
  if (!tags.some(t => /^(?:format:)?(?:vinyl|\d*LP|(?:7|12)["”]?|45)$/i.test(t)) &&
    !((Array.isArray(p.variants) ? p.variants : []).some(v => /\b(?:vinyl|[1-4]?LP|45)\b/i.test(String(v?.title || ''))))) return null;
  // Edition title OR publisher's release description, not "new in stock", remastering alone, or the collection name.
  // Exclude incidental mentions about another record; an item listed in Numero's own named Grail Reissues
  // collection can be classified by that direct label annotation once it also has explicit reissue evidence.
  const intro = text.split(/(?<=[.!?]) +/).slice(0, 4).join(' ');
  const beginning = text.slice(0, 1000);
  const y = originalOf(intro);
  const sameTitle = title.replace(/\s*[-–—]\s*(?:deluxe|anniversary|expanded|standard|vinyl).*$/i, '').toLowerCase();
  const introSentences = intro.split(/(?<=[.!?]) +/);
  const hasGrailHistory = label.id === 'numero' && tags.some(t => /^grail$/i.test(t)) && /\breleased on [^.!?]{2,45} in (?:19|20)\d{2}\b/i.test(intro);
  const evidence = REISSUE.test(title) || hasGrailHistory ||
    (y != null && /\bexpanded vinyl edition\b/i.test(text)) ||
    /\b(?:this (?:numbered |expanded )?\d+(?:st|nd|rd|th) anniversary (?:[a-z-]+ ){0,3}(?:edition|remaster)|back in print (?:a |after |for ))\b/i.test(beginning) ||
    /(?:^|[.!?]\s+)(?:first ever (?:LP|vinyl) reissue|reissued for the first time)\b/i.test(text) ||
    introSentences.some(s => REISSUE.test(s) && s.toLowerCase().includes(sameTitle)) ||
    /^(?:first(?:-ever| ever)? |official |limited |vinyl )?(?:reissue|repress)\b/i.test(text) ||
    /\b(?:this reissue|this (?:vinyl )?re-release|this (?:album|record) (?:is|was) reissued|this \d+(?:st|nd|rd|th) anniversary edition|now on vinyl for the first time since)\b/i.test(beginning) ||
    tags.some(t => /^reissue(?:s|d)?$/i.test(t));
  if (!evidence) return null;
  const { editionDate, editionYear } = editionsOf(tags, text);
  const originalYear = y && (!editionYear || y < editionYear) ? y : null;
  return {
    releaseId: label.id + ':' + p.id, source: label.id, artist: getArtist(label, p),
    title, sourceUrl: label.origin + '/products/' + p.handle, originalYear, editionDate, editionYear,
  };
}
const out = () => path.join(process.env.DATA_DIR || '/data', 'reissue-watch.json');
function read() { try { return JSON.parse(fs.readFileSync(out(), 'utf8')); } catch { return {}; } }
function write(next) {
  const dest = out(), temp = dest + '.' + process.pid + '.tmp';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(temp, JSON.stringify(next));
  fs.renameSync(temp, dest);
}
async function fetchFromLabel(label, url, get) {
  const r = await get(url, { timeout: 7000, headers: { Accept: url.includes('.json?') ? 'application/json' : 'text/html' } }, 2 * 1024 * 1024);
  if (new URL(r.url).origin !== label.origin) throw new Error('Unexpected source address');
  return r.buf.toString('utf8');
}
async function scanLabel(label, get = safeFetch) {
  const pages = await Promise.all(label.collections.map(id => fetchFromLabel(label,
    label.origin + '/collections/' + id + '/products.json?limit=' + COLLECTION_LIMIT, get).then(raw => {
    const v = JSON.parse(raw);
    if (!Array.isArray(v?.products)) throw Error('Unexpected catalog format');
    return v.products.slice(0, COLLECTION_LIMIT);
  })));
  const products = new Map();
  for (const product of pages.flat()) if (product && !products.has(product.id)) products.set(product.id, product);
  const rows = [];
  for (const product of products.values()) { const row = candidate(label, product); if (row) rows.push(row); }
  // Most LITA artists are on the product page only. Keep the request budget bounded; don't invent missing credits.
  const detail = rows.filter(r => !r.artist).slice(0, DETAIL_LIMIT);
  let failedDetails = 0;
  for (let i = 0; i < detail.length; i += 3) await Promise.all(detail.slice(i, i + 3).map(async row => {
    try { row.artist = getArtist(label, {}, await fetchFromLabel(label, row.sourceUrl, get)); }
    catch { failedDetails++; }
  }));
  return { rows: rows.filter(r => !NC.isCountryArtist(r.artist)), failedDetails };
}
function view(snapshot = read()) {
  return {
    labels: LABELS.map(l => ({ id: l.id, name: l.name, catalog: l.origin + '/collections/' + l.collections[0], checkedAt: snapshot[l.id]?.checkedAt || null,
      lastSuccess: snapshot[l.id]?.lastSuccess || null, failed: !!snapshot[l.id]?.failed, failedDetails: snapshot[l.id]?.failedDetails || 0 })),
    rows: LABELS.flatMap(l => snapshot[l.id]?.rows || []).filter(r => !NC.isCountryArtist(r.artist))
      .sort((a, b) => (b.editionDate || (b.editionYear ? String(b.editionYear) : '')).localeCompare(a.editionDate || (a.editionYear ? String(a.editionYear) : '')) || a.title.localeCompare(b.title)),
  };
}
async function refresh({ get = safeFetch, load = read, save = write, now = Date.now } = {}) {
  const prior = load(), checkedAt = now();
  const next = Object.fromEntries(await Promise.all(LABELS.map(async l => {
    try {
      const result = await scanLabel(l, get);
      const knownArtists = new Map((prior[l.id]?.rows || []).map(r => [r.releaseId, r.artist]));
      for (const row of result.rows) if (!row.artist) row.artist = knownArtists.get(row.releaseId) || null;
      return [l.id, { ...result, checkedAt, lastSuccess: now(), failed: false }];
    } catch { return [l.id, { ...prior[l.id], checkedAt, failed: true }]; }
  })));
  save(next);
  return { note: 'Reissue Watch: ' + LABELS.map(l => next[l.id].failed ? l.name + ' could not be checked' :
    next[l.id].rows.length + ' from ' + l.name).join(' · ') };
}
function register(scheduler) {
  if (process.env.REISSUE_WATCH === '0' || process.env.CI && process.env.REISSUE_WATCH !== '1') return;
  scheduler.add('reissue-watch', () => refresh(), {
    label: 'Reissue Watch: Numero Group and Light in the Attic',
    first: 20 * 60e3, every: 24 * 3600e3, retry: 60 * 60e3,
  });
}
module.exports = { register, LABELS, candidate, editionsOf, getArtist, originalOf, scanLabel, view, refresh };
