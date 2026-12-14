'use strict';
const FEED='https://www.somethingelserecords.ca/index.rss';
const decode=s=>String(s||'').replace(/^<!\[CDATA\[|\]\]>$/g,'').replace(/&(?:amp|lt|gt|quot|apos|#39);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'"})[x]);
function parse(xml){
 const out=[];for(const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
 const tag=n=>decode((m[1].match(new RegExp('<'+n+'[^>]*>([\\s\\S]*?)</'+n+'>','i'))||[])[1]?.trim());
 const raw=tag('title'),desc=tag('description'),url=tag('link'),parts=raw.split(/\s+[-–—]\s+/);
 if(parts.length<2||!url.startsWith('https://www.somethingelserecords.ca/'))continue;
 const detail=desc.replace(/<[^>]+>/g,' ').trim(), title=parts.slice(1).join(' - ');
 if(/\b(?:cassette|new cd|used cd|compact disc)\b/i.test(title+' '+detail))continue;
 const pressing=title.match(/\(\s*['’]?(\d{2}|\d{4})\s*[, ]+([A-Z]{2,3})\b([^)]*)\)/);
 const grade=title.match(/\((?:NM|M|VG|G|F|P)[+ -]*(?:[,/][^)]*)?\)\s*$/i);
 const vinyl=/\b(?:vinyl|LP|[2-9]LP)\b|new 12"/i.test(title+' '+detail);
 const clean=title.replace(/\(\s*['’]?(?:\d{2}|\d{4})\s*[, ]+[A-Z]{2,3}\b[^)]*\)/g,'').replace(/\s*\([^)]*(?:vinyl|picture disc|reissue|remaster|anniversary|ann\.|price reduced|\b[2-9]LP\b)[^)]*\)/gi,'').replace(/\s*\('\d{2}[^)]*\)/g,'').replace(/\s*\((?:NM|M|VG|G|F|P)[+ -]*(?:[,/][^)]*)?\)\s*$/i,'').trim();
 const cover=(desc.match(/<img[^>]+src="([^"]+)"/i)||[])[1];
 out.push({artist:parts[0],title:clean,raw,url,cover:cover?.startsWith('https://cdn.shoplightspeed.com/')?cover:null,date:tag('pubDate'),format:vinyl?'vinyl':grade||pressing?'likely vinyl':'unknown',reserve:/reserve/i.test(detail),condition:grade?.[0]||pressing?.[3]?.trim()||null,pressingYear:pressing?.[1]||null,country:pressing?.[2]||null});
 }return out;
}
let cache=null, pending=null;
const store=()=>import('./radar/lib/store.mjs');
async function view(){
 const saved=(await store()).getKv('local-shop:latest',null);if(saved&&(!cache||saved.at>cache.at))cache=saved;
 if(!cache||Date.now()-cache.at>900000){
 if(!pending)pending=(async()=>{try{const r=await fetch(FEED,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);const xml=await r.text();if(xml.length>2000000||!/<rss\b/i.test(xml))throw Error('Invalid RSS');cache={at:Date.now(),items:parse(xml)};await (await store()).setKv('local-shop:latest',cache);}finally{pending=null;}})();
 try{await pending}catch(e){if(!cache)return {items:[],error:e.message};}
 }
 const SK=require('../lib/songkey'),D=await import('./radar/lib/discogs.mjs'),ix=D.discogsIndex();
 return {...cache,stale:Date.now()-cache.at>900000,items:cache.items.map(x=>({...x,want:ix.want.has(SK.songKey(x.artist,x.title)),own:ix.own.has(SK.songKey(x.artist,x.title)),familiar:ix.artists.has(SK.artistKey(x.artist))||ix.wantArtists.has(SK.artistKey(x.artist))}))};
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
module.exports={parse,view,check};
