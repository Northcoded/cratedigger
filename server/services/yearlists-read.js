'use strict';
/* Reading a best-of list out of a web page (from yearlists.js, split out 2026-12-25): the page's title and text, and the
   numbered lines in tables, stacked blocks, numbered headings and script strings, turned into { rank, artist, title }
   entries. Plain functions on the HTML: no network, no database. */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const unent = s => String(s || '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
const strip = s => unent(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const noScripts = html => String(html).replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ');
function titleOf(html) {
  const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i.exec(html) || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title/i.exec(html);
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html), t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return strip((og && og[1]) || (h1 && h1[1]) || (t && t[1]) || '').slice(0, 200);
}
// the page's visible text, one block per line (for the AI and for "is it on the page")
function textOf(html) {
  return unent(noScripts(html).replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr|\/blockquote)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' '))
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
// the lines a list entry is usually written in: headings, list items, bold lines
function blocks(html) {
  const out = [], re = /<(h[2-5]|li|strong|b|dt)\b[^>]*>([\s\S]*?)<\/\1>/gi; let m;
  const body = noScripts(html);
  while ((m = re.exec(body))) { const t = strip(m[2]); if (t && t.length < 300) out.push(t); }
  return out;
}
// tables (KEXP's lists: rank | artist | album | label), one line per row in the same shape as a heading
function tableLines(html) {
  const out = [], re = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi; let m;
  while ((m = re.exec(noScripts(html)))) {
    if (/<th\b/i.test(m[1]) && !/<td\b/i.test(m[1])) continue;
    const cells = [...m[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => strip(c[1]));
    if (cells.length < 2 || /^(rank|#|artist)$/i.test(cells[0])) continue;
    const num = /^\d{1,3}\.?$/.test(cells[0]), [pos, artist, title, extra] = num ? [parseInt(cells[0], 10), cells[1], cells[2], cells[3]] : [null, cells[0], cells[1], cells[2]];
    if (artist && title) out.push(`${pos != null ? pos + '. ' : ''}${artist} – ${title}${extra ? ` (${extra})` : ''}`);
  }
  return out;
}
// "stacked" entries (2026-12-09): one short block split by line breaks, an optional number, the artist, then the title
// in italics. Bandcamp Daily: <h3>Artist<br><a><em>Album</em></a></h3>; NPR: <p><strong>1.</strong><br><strong>Artist</strong><br><em>Album</em></p>.
// NPR's songs: the title in quotes. Only blocks whose last part is in italics or quotes, so ordinary paragraphs with a line break aren't read as picks.
function stackedLines(html) {
  const out = [], re = /<(p|h[2-5]|li|div)\b[^>]*>((?:(?!<\/?\1\b)[\s\S]){1,600}?)<\/\1>/gi; let m;
  while ((m = re.exec(noScripts(html)))) {
    const parts = m[2].split(/<br\s*\/?>/i).map(x => x.trim()).filter(x => strip(x));
    if (parts.length < 2 || parts.length > 3) continue;
    const last = parts[parts.length - 1]; if (!/<(em|i)\b/i.test(last) && !/^["“][^"“”]{1,140}["”]$/.test(strip(last))) continue;   // an album in italics, a song in quotes
    const txt = parts.map(strip); if (txt.some(t => t.length > 140)) continue;
    let pos = null; if (txt.length === 3) { const n = /^#?(\d{1,3})\.?$/.exec(txt[0]); if (!n) continue; pos = +n[1]; txt.shift(); }
    if (/^\d+\.?$/.test(txt[0])) continue;
    out.push(`${pos != null ? pos + '. ' : ''}${txt[0]} – ${txt[1]}`);
  }
  return out;
}
// the number on its own line just before each heading (2026-12-10, Stereogum's genre lists: "10" then
// <h2>Artist - Album (Label)</h2>), so the places come with the picks instead of the page order
function numberedHeadings(html) {
  const out = [], re = /<(p|div|span|strong)\b[^>]*>\s*(?:<[^>]+>\s*)*#?(\d{1,3})\.?\s*(?:<\/[^>]+>\s*)*<\/\1>\s*(?:<[^h][^>]*>\s*)*<(h[2-4])\b[^>]*>([\s\S]{1,400}?)<\/\3>/gi; let m;
  const body = noScripts(html);
  while ((m = re.exec(body))) { const t = strip(m[4]); if (t && t.length < 300 && !/^\d+\.?\s/.test(t)) out.push(`${m[2]}. ${t}`); }
  return out.length >= 5 ? out : [];
}
// the strings a page built by script carries for itself (JSON-LD, __NEXT_DATA__ and the like)
function scriptStrings(html) {
  const out = [], re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi; let m;
  const walk = (v, d = 0) => { if (d > 40 || out.length > 20000) return; if (typeof v === 'string') { if (v.length < 2000) out.push(...strip(v).split(/\n/)); } else if (Array.isArray(v)) v.forEach(x => walk(x, d + 1)); else if (v && typeof v === 'object') Object.values(v).forEach(x => walk(x, d + 1)); };
  while ((m = re.exec(html))) {
    const s = m[1].trim(); if (!s || s.length > 3e6) continue;
    const j = s[0] === '{' || s[0] === '[' ? s : (/=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(s) || [])[1];
    if (!j) continue; try { walk(JSON.parse(j)); } catch {}
  }
  return out.map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && x.length < 300);
}

// ---- one line → an entry: "10. Artist – Album (Label)", "#3 Artist — “Song”", "Artist - Album" ----
const HEADER = /\b(best|top\s?\d+|favou?rite|greatest)\b[^–—]*\b(albums?|songs?|records?|tracks?|20\d\d)\b/i;
const NAV = /^(read more|related( stories| posts)?|comments?|share|subscribe|newsletter|listen|playlist|honou?rable mentions?|sign up|log in|advertisement|menu|search|previous|next)$/i;
const unq = s => String(s || '').trim().replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim();
function lineEntry(line) {
  let s = String(line || '').replace(/\s+/g, ' ').trim(); if (!s || s.length > 200 || HEADER.test(s)) return null;
  let pos = null; const r = /^#?\s*(\d{1,3})\s*[.):\-–—]?\s+(?=\S)/.exec(s);
  if (r && +r[1] >= 1 && +r[1] <= 500) { pos = +r[1]; s = s.slice(r[0].length); }
  const parts = s.split(/\s+[–—-]\s+|\s*[–—]\s*/); if (parts.length < 2) return null;
  const artist = unq(parts[0]); let title = unq(parts.slice(1).join(' – ')), extra = null;
  const lab = /\s*[([]([^()[\]]{2,60})[)\]]\s*$/.exec(title); if (lab) { extra = lab[1].trim(); title = unq(title.slice(0, lab.index)); }
  if (!artist || !title || artist.length > 100 || title.length > 140) return null;
  if (NAV.test(artist) || NAV.test(title) || /^\d+$/.test(artist) || /^(by|via|from|and)$/i.test(artist)) return null;
  if (/https?:|www\.|@/.test(artist + title)) return null;
  if (!/\p{L}/u.test(artist)) return null;   // prices and counts ("$50 – $25") are page furniture, not an artist (2026-12-09)
  return { pos, artist, title, extra };
}
function fromLines(lines) {
  const seen = new Set(), out = [];
  for (const l of lines) { const e = lineEntry(l); if (!e) continue; const k = (e.artist + '|' + e.title).toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(e); }
  // numbered lists: the numbered rows, when most of them are
  const numbered = out.filter(e => e.pos != null);
  return numbered.length >= 5 && numbered.length >= out.length * 0.6 ? numbered : out;
}
const kindOf = (title, url) => { const s = (title + ' ' + url).toLowerCase(); return /\b(songs?|tracks?|singles?)\b/.test(s) ? 'songs' : /\b(albums?|records?|lps?|eps?|releases?)\b/.test(s) ? 'albums' : 'mixed'; };

// ---- the AI, last: rows kept only where the words are on the page ----

module.exports = { ENT, unent, strip, noScripts, titleOf, textOf, blocks, tableLines, stackedLines, numberedHeadings, scriptStrings, HEADER, NAV, unq, lineEntry, fromLines, kindOf };
