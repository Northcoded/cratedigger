'use strict';
/* Favicons: fetched once per domain and cached in data/favicons. */
const fs = require('fs');
const path = require('path');
const { ICON_DIR } = require('../config');

// ---- favicons: fetched once per domain, cached in data/favicons ----
const inflight = new Map();
const sniff = b => b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.slice(0, 4).toString() === 'GIF8' ? 'image/gif' : b.slice(0, 4).toString('hex') === '00000100' ? 'image/x-icon' : /<svg/i.test(b.slice(0, 300).toString()) ? 'image/svg+xml' : b.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
// the site's own icon first (2026-12-15: asking Google or DuckDuckGo first told them every site looked at); theirs only
// when the site has none at the usual places
async function own(domain) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return null;
  const { safeFetch } = require('../lib/net');
  for (const p of ['/favicon.ico', '/apple-touch-icon.png', '/favicon.png']) {
    try { const r = await safeFetch(`https://${domain}${p}`, { timeout: 6000, headers: { Accept: 'image/*' } }, 512 * 1024); if (r.buf && r.buf.length >= 100 && sniff(r.buf)) return r.buf; } catch { /* next */ }
  }
  return null;
}
async function fetchIcon(domain) {
  const mine = await own(domain); if (mine) return mine;
  if (process.env.FAVICONS_OUTSIDE === '0') return null;    // never ask Google or DuckDuckGo
  const sources = [
    `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`,
    `https://www.google.com/s2/favicons?sz=128&domain=${encodeURIComponent(domain)}`,
  ];
  for (const url of sources) {
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(6000) });
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 100 || !sniff(buf)) continue;   // empty / not an image
      return buf;
    } catch { /* try next */ }
  }
  return null;
}
async function getIcon(domain) {
  const file = path.join(ICON_DIR, domain + '.img'), none = path.join(ICON_DIR, domain + '.none');
  if (fs.existsSync(file)) return fs.readFileSync(file);
  if (fs.existsSync(none) && Date.now() - fs.statSync(none).mtimeMs < 864e5) return null;
  if (!inflight.has(domain)) inflight.set(domain, fetchIcon(domain).then(buf => {
    if (buf) fs.writeFileSync(file, buf); else fs.writeFileSync(none, '');
    inflight.delete(domain); return buf;
  }));
  return inflight.get(domain);
}

// A logo at a known address (a radio station's own logo, say), fetched by the NAS and kept, so the browser never asks
// the station's server directly. Public addresses only, images only, 4 MB at most (band banners and fan art); a miss is remembered for a day.
const crypto = require('crypto');
async function getImage(u) {
  if (!/^https?:\/\//i.test(u) || u.length > 1500) return null;
  const id = 'u-' + crypto.createHash('sha1').update(u).digest('hex').slice(0, 24), file = path.join(ICON_DIR, id + '.img'), none = path.join(ICON_DIR, id + '.none');
  if (fs.existsSync(file)) return fs.readFileSync(file);
  if (fs.existsSync(none) && Date.now() - fs.statSync(none).mtimeMs < 864e5) return null;
  if (!inflight.has(id)) inflight.set(id, (async () => {
    let buf = null;
    try { const { safeFetch } = require('../lib/net'); const r = await safeFetch(u, { headers: { Accept: 'image/*' }, timeout: 10000 }, 4 * 1024 * 1024); if (r.buf && r.buf.length >= 60 && sniff(r.buf)) buf = r.buf; } catch {}
    try { if (buf) fs.writeFileSync(file, buf); else fs.writeFileSync(none, ''); } catch {}
    inflight.delete(id); return buf;
  })());
  return inflight.get(id);
}

module.exports = { fetchIcon, getIcon, getImage, inflight, sniff };
