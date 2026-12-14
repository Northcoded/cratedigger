'use strict';
const HOST = 'https://www.somethingelserecords.ca/';
const FEED = HOST + 'index.rss';
const CDN = 'https://cdn.shoplightspeed.com/';
const decode = s => String(s || '').replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/&(?:amp|lt|gt|quot|apos|#0?39);/g, x =>
  ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'", '&#039;': "'" })[x]);

// The shop publishes CAD amounts and larger jackets in its collection, not in RSS.
// Only join exact listing URLs. Two pressings with the same title can cost different amounts.
function catalogue(html) {
  const listings = new Map();
  for (const block of html.split(/<div\b[^>]*class=["']product(?:\s[^"']*)?["'][^>]*>/i).slice(1)) {
    const url = decode(block.match(/<a\b[^>]*\bhref=["']([^"']+)/i)?.[1]);
    if (!url.startsWith(HOST)) continue;
    const image = block.match(/data-original=["']([^"']+)/i)?.[1];
    const money = block.match(/<span\b[^>]*class=["']money["'][^>]*>\s*C\$\s*([\d,]+\.\d{2})\s*<\/span>/i);
    const extra = {};
    if (image?.startsWith(CDN)) extra.cover = decode(image);
    if (money && Number.isFinite(Number(money[1].replaceAll(',', '')))) extra.price = 'C$' + money[1];
    listings.set(url, extra);
  }
  return listings;
}

function details(title) {
  const tags = [], grades = [];
  let pressingYear, country, condition;
  const clean = title.replace(/\s*\(([^()]*)\)/g, (original, inside) => {
    const value = inside.trim();
    const pair = value.split(/\s*\/\s*(?=(?:NM|VG|EX|G|M|F|P)[+-]*(?:\s|,|$))/i);
    const parsed = pair.map(part => part.match(/^(NM|VG|EX|G|M|F|P)([+-]*)(?:[, ]+(.+))?$/i));
    if (parsed.length <= 2 && parsed.every(Boolean) && (pair.length === 2 || !parsed[0][3] || value.includes(','))) {
      condition = original.trim();
      for (const [, grade, suffix, note] of parsed) grades.push({ grade: grade.toUpperCase() + suffix, note: note || '' });
      return '';
    }
    const pressing = value.match(/^['’]?(\d{4}|\d{2})[, ]+([A-Z]{2,3})\b(.*)$/);
    if (pressing) {
      pressingYear = pressing[1]; country = pressing[2];
      const rest = pressing[3].replace(/^[, ]+/, '');
      if (rest) tags.push(rest);
      return '';
    }
    if (/\b(?:vinyl|picture disc|reissue|remaster(?:ed)?|anniversary|ann\.|price reduced|(?:\d+\s*)?LP\b|box set|gatefold|pressing|new 12")/i.test(value)) {
      tags.push(value);
      return '';
    }
    return original;
  }).trim();
  return { title: (clean.includes('(') ? clean : clean.replace(/\)$/, '').trim()) || title, grades, tags, condition, pressingYear, country };
}

function parse(xml, listings = new Map()) {
  const out = [];
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const tag = n => decode(m[1].match(new RegExp('<' + n + '[^>]*>([\\s\\S]*?)</' + n + '>', 'i'))?.[1]?.trim());
    const raw = tag('title'), desc = tag('description'), url = tag('link'), parts = raw.split(/\s+[-–—]\s+/);
    if (parts.length < 2 || !url.startsWith(HOST)) continue;
    const detail = desc.replace(/<[^>]+>/g, ' ').trim(), title = parts.slice(1).join(' - ');
    const full = title + ' ' + detail;
    if (/\b(?:cassette|new cd|used cd|compact disc)\b/i.test(full)) continue;
    const info = details(title);
    const vinyl = /\b(?:vinyl|(?:\d+\s*)?LP|picture disc)\b|\b12"/i.test(full);
    const image = desc.match(/<img[^>]+src="([^"]+)"/i)?.[1];
    out.push({ artist: parts[0], raw, url, date: tag('pubDate'), reserve: /reserve/i.test(detail),
      format: vinyl ? 'vinyl' : info.condition || info.pressingYear ? 'likely vinyl' : 'unknown',
      cover: image?.startsWith(CDN) ? image : null, ...info, ...listings.get(url) });
  }
  return out;
}

async function readPage(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!r.ok) throw Error('HTTP ' + r.status);
  const text = await r.text();
  if (text.length > 2000000) throw Error('Page too large');
  return text;
}

async function refresh() {
  const xml = await readPage(FEED);
  if (!/<rss\b/i.test(xml)) throw Error('Invalid RSS');
  const items = parse(xml).filter(x => x.format === 'vinyl');
  // Respect the shop's two-second crawl delay. Never request individual products.
  const pause = () => new Promise(resolve => setTimeout(resolve, 2100));
  for (const path of ['collection/?sort=newest&limit=48', 'collection/page2.html?limit=48&sort=newest']) {
    if (!items.some(x => x.format !== 'unknown' && !x.price)) break;
    await pause();
    try {
      const listings = catalogue(await readPage(HOST + path));
      if (!listings.size) break;
      for (const item of items) if (!item.price) Object.assign(item, listings.get(item.url));
    } catch { break; } // Keep the feed usable if prices are unavailable.
  }
  cache = { at: Date.now(), items, version: 3 };
  (await store()).setKv('local-shop:latest', cache);
}
let cache=null, pending=null;
const store=()=>import('./radar/lib/store.mjs');
async function view(){
 const saved=(await store()).getKv('local-shop:latest',null);if(saved&&(!cache||saved.at>cache.at))cache=saved;
 if (!cache || cache.version !== 3 || Date.now() - cache.at > 900000) {
   if (!pending) pending = refresh().finally(() => { pending = null; });
   try { await pending; } catch (e) { if (!cache) return { items: [], error: e.message }; }
 }
 const SK=require('../lib/songkey'),D=await import('./radar/lib/discogs.mjs'),ix=D.discogsIndex();
 return {...cache,stale:Date.now()-cache.at>900000,items:cache.items.filter(x=>x.format==='vinyl').map(x=>({...x,want:ix.want.has(SK.songKey(x.artist,x.title)),own:ix.own.has(SK.songKey(x.artist,x.title)),familiar:ix.artists.has(SK.artistKey(x.artist))||ix.wantArtists.has(SK.artistKey(x.artist))}))};
}
async function check(){
 const d=await view();if(d.error||d.stale)throw Error(d.error||'Shop feed stale');
 const S=await store(), prior=S.getKv('local-shop:history',null), history=prior||{};
 const fresh=d.items.filter(x=>x.format==='vinyl'&&x.want&&!history[x.url]?.notified);
 for(const x of d.items)history[x.url]={...x,lastSeen:d.at,notified:history[x.url]?.notified||false};
 if(prior&&fresh.length){
 await require('./push').pushAll({title:'Vinyl on your wantlist at Something Else',body:fresh.slice(0,4).map(x=>x.artist+' – '+x.title).join('; '),tag:'local-shop-wants',url:'/#view-local-shop'});
 }
 for(const x of fresh)history[x.url].notified=true;
 await S.setKv('local-shop:history',Object.fromEntries(Object.entries(history).sort((a,b)=>b[1].lastSeen-a[1].lastSeen).slice(0,5000)));
 return {done:true,note:d.items.length+' shop listings; '+fresh.length+' new wantlist matches'};
}
module.exports = { parse, catalogue, view, check };
