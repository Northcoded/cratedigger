/* Today, the front door (user, 2026-12-10: "rock it"): what's new, what's cheap, what KEXP played of yours, what's
   out, and this week in years past, from services/today.js. Saved data only; a part with nothing to say is left out. */
(() => {
  const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const T = { d: null, at: 0, loading: false };
  const row = (a, t, k, from) => window.CadenceRow ? window.CadenceRow(a, t, k, from) : '';
  const money = (n, c) => { try { return Number(n).toLocaleString(undefined, { style: 'currency', currency: c || 'CAD' }); } catch { return `${n} ${c || ''}`; } };
  const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const artistA = a => `<a href="#" data-artist="${E(a)}">${E(a)}</a>`;
  const first = a => String(a || '').split(/\s+(?:feat\.?|featuring|ft\.?|with|x|&)\s+/i)[0];

  Cadence.registerPlugin({
    id: 'today', name: 'Today', version: '1.0.0', category: 'Media', spaces: ['life'],
    tagline: "Today's story from everything Stereo keeps.",
    setup(api) {
      const ic = n => api.ui.icon(n);
      const load = () => {
        if (T.loading) return; T.loading = true;
        fetch('api/radio/today').then(r => r.ok ? r.json() : { error: true }).catch(() => ({ error: true }))
          .then(d => { T.d = d; T.at = Date.now(); T.loading = false; if (api.ui.currentRoute() === 'view-home') api.ui.refresh(); });
      };
      // covers (2026-12-10, "this could be presented better"): the record's own, else the Cover Art Archive through
      // Radar's lookup (one a second in the background; asked again a little later for the ones not known yet)
      // asked again a few times for the ones not known yet, without redrawing the page unless a cover came back (2026-12-10:
      // "a weird refresh happening on pages": it used to redraw every 15 s while any cover was missing)
      const art = new Map(), asked = new Set(), tries = new Map();
      const askArt = items => {
        const want = items.filter(x => x.artist && x.title && !art.has(x.artist + '|' + x.title) && !asked.has(x.artist + '|' + x.title) && (tries.get(x.artist + '|' + x.title) || 0) < 4); if (!want.length) return;
        want.forEach(x => { const k = x.artist + '|' + x.title; asked.add(k); tries.set(k, (tries.get(k) || 0) + 1); });
        fetch('api/radar/art', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: want.map(x => ({ artist: x.artist, title: x.title })) }) }).then(r => r.ok ? r.json() : {}).catch(() => ({}))
          .then(v => { let n = 0; for (const [k, a] of Object.entries(v || {})) { if (!art.has(k)) { art.set(k, a.img); n++; } } if (n && api.ui.currentRoute() === 'view-home') api.ui.refresh();
            const left = want.filter(x => !art.has(x.artist + '|' + x.title));
            if (left.length) setTimeout(() => { left.forEach(x => asked.delete(x.artist + '|' + x.title)); if (api.ui.currentRoute() === 'view-home') askArt(left); }, 20000); });
      };
      // Sample artwork locally, never block rendering or redraw the edition for a palette.
      const palettes=new Map();
      const colour=(img,box,retry=true)=>{
        const src=img.currentSrc||img.src;
        if(!src||!box.isConnected)return;
        let rgb=palettes.get(src);
        if(!rgb){try{
          const c=document.createElement('canvas');c.width=c.height=24;
          const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,24,24);
          const data=ctx.getImageData(0,0,24,24).data,bins=new Map();
          for(let i=0;i<data.length;i+=4){const a=[data[i],data[i+1],data[i+2]],hi=Math.max(...a),lo=Math.min(...a);if(data[i+3]<200||hi<45||lo>220)continue;
            const key=a.map(v=>Math.floor(v/48)).join(','),weight=1+(hi-lo)/90;
            const b=bins.get(key)||{n:0,r:0,g:0,b:0};b.n+=weight;b.r+=a[0]*weight;b.g+=a[1]*weight;b.b+=a[2]*weight;bins.set(key,b);}
          const b=[...bins.values()].sort((a,b)=>b.n-a.n)[0];if(!b)return;
          rgb=[b.r,b.g,b.b].map(v=>Math.round(v/b.n));if(palettes.size>=150)palettes.delete(palettes.keys().next().value);palettes.set(src,rgb);
        }catch{
          if(retry&&/^https?:/.test(src)){
            const probe=new Image();probe.crossOrigin='anonymous';probe.referrerPolicy='no-referrer';
            probe.onload=()=>{if(box.isConnected&&(img.currentSrc||img.src)===src)colour(probe,box,false);};
            probe.src=src;
          }
          return;
        }}
        box.style.setProperty('--cover-ink','rgb('+rgb.join(',')+')');box.classList.add('dig-coloured');
      };
      const tint=root=>{for(const box of root.querySelectorAll('.dig-feature,.dig-next button,.td-card,.dig-release-strip a,[data-local-today] .td-i')){
        const img=box.querySelector('img');if(!img)continue;
        if(img.complete&&img.naturalWidth)colour(img,box);else img.addEventListener('load',()=>colour(img,box),{once:true});
      }};
      const coverOf = x => x.cover || art.get(x.artist + '|' + x.title) || null;
      const sleeve = (x, cls = 'td-sl') => { const c = coverOf(x); return `<span class="${cls}">${c ? `<img src="${E(c)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ic('disc-3')}</span>`; };
      // one record: sleeve, title, artist, a quiet line; the shared buttons show on hover or focus (always on touch)
      const item = (x, kind, from, sub) => `<li class="td-i rw-hover">${sleeve(x)}<div class="td-t"><b tabindex="0" data-peek="${E(kind)}" data-a="${E(x.artist)}" data-t="${E(x.title)}">${E(x.title)}</b><span>${artistA(x.artist)}</span>${sub ? `<small>${sub}</small>` : ''}</div>${row(x.artist, x.title, kind, from)}</li>`;
      const sec = (icon, h, body, foot = '', cls = '') => `<section class="td-c ${cls}"><h3>${ic(icon)}${h}</h3>${body}${foot ? `<p class="td-f">${foot}</p>` : ''}</section>`;
      api.views.add({ id: 'home', group: 'music', order: 1, title: 'The Daily Dig', icon: '🌅', subtitle: '', wide: true, render: el => {
        if (!T.d || Date.now() - T.at > 10 * 60e3) load();
        if (!T.d) { el.innerHTML = api.ui.skeleton(5, 'Putting today together'); return; }
        const d = T.d;
        if (d.error) { el.innerHTML = '<p class="muted">Couldn\'t put today together just now. It tries again in a moment.</p>'; return; }
        const R = d.radar || {}, picks = R.picks || [], past = d.past || [];
        askArt([...picks, ...(d.wantlist || []), ...(d.released || []), ...past.flatMap(p => p.charts.filter(c => c.kind === 'album').map(c => ({ artist: first(c.artist), title: c.title })))]);
        const lead = picks[0] || (d.released || [])[0];
        const secondary = picks.filter(x=>x!==lead).slice(0,3);
        const remaining=picks.filter(x=>x!==lead&&!secondary.includes(x));
        const top = [`<header class="dig-mast"><div><small>Music / Your daily edition</small><h2>THE DAILY DIG.</h2></div><div class="dig-date">${E(day(d.day))}<br>Discover / Collect / Listen</div></header>
        <div class="dig-front"><section class="dig-feature">${lead ? `${sleeve(lead,'dig-cover')}<div><small>Today's featured discovery</small>${lead.why?`<p class="dig-reason">${E(lead.why)}</p>`:''}<h3>${artistA(lead.artist)}</h3><b tabindex="0" data-peek="${E(lead.type||'album')}" data-a="${E(lead.artist)}" data-t="${E(lead.title)}">${E(lead.title)}</b><div class="dig-lead-actions"><button class="dig-play" data-dig-play>▶ LISTEN</button><button class="dig-info" data-peek="${E(lead.type||'album')}" data-a="${E(lead.artist)}" data-t="${E(lead.title)}">EXPLORE RECORD ↗</button></div><div class="dig-extra-actions">${row(lead.artist,lead.title,lead.type||'album','Daily Dig')}</div></div>` : '<div><small>Explore your music world</small><h3>Something worth hearing.</h3><a href="#view-radar">Discover music →</a></div>'}</section><section class="dig-next"><header><strong>KEEP DIGGING.</strong><a href="#view-radar">ALL DISCOVERIES →</a></header><div>${secondary.map(x=>`<button data-peek="${E(x.type||'album')}" data-a="${E(x.artist)}" data-t="${E(x.title)}">${sleeve(x,'td-big')}<b>${E(x.artist)}</b><small>${E(x.title)}</small></button>`).join('')}</div></section>
        <div class="dig-side"><div class="dig-release-strip">${(d.released||[]).length?`<strong>NEW RELEASES / THIS WEEK</strong><div>${d.released.slice(0,3).map(x=>`<a href="#" data-peek="${E(x.type||"album")}" data-a="${E(x.artist)}" data-t="${E(x.title)}">${sleeve(x,"td-big")}<b>${E(x.title)}</b><small>${E(x.artist)}</small></a>`).join("")}</div>`:""}</div><section class="td-c" data-local-today><h3>Something Else Records</h3><a href="#view-local-shop">Browse local vinyl →</a></section><section class="dig-air"><small>Broadcast / Seattle</small><h3>KEXP</h3><a href="#view-radio">Listen live →</a> · <a href="#view-kexp-history">Archive</a></section><section class="dig-live"><h3>Go hear it.</h3><a href="#view-shows">Explore local concerts →</a></section></div></div>`];
        fetch('api/radar/local-shop').then(r=>r.json()).then(shop=>{const n=el.querySelector('[data-local-today]');if(!n)return;const vinyl=(shop.items||[]).filter(x=>x.format==='vinyl');const matches=vinyl.filter(x=>x.want);const chosen=[...vinyl].sort((a,b)=>Number(b.want)-Number(a.want)||Number(b.familiar&&!b.own)-Number(a.familiar&&!a.own)||Number(b.lastSeen||0)-Number(a.lastSeen||0)).slice(0,3);if(chosen.length)n.insertAdjacentHTML('beforeend','<p>'+ (matches.length?'On your vinyl wantlist':'Fresh vinyl arrivals')+'</p><ul class="td-l">'+chosen.map(x=>item(x,'album','Local shop',(x.want?'On your wantlist · ':x.familiar?'Familiar artist · ':'')+'<a href="'+E(x.url)+'" target="_blank" rel="noopener">'+E(x.price||'Check shop availability')+'</a>')).join('')+'</ul>');tint(n);}).catch(()=>{});
        if (d.friday) top.push(`<a class="td-fri" href="#view-mix">${ic('disc-3')}<span><b>Your Friday mix is ready.</b> <span class="muted">New picks for you, and new music from people you follow.</span></span></a>`);
        // the shelf: new on Radar, covers first
        if (remaining.length) top.push(`<section class="td-c td-new"><h3>${ic('radar')}New on Radar <button class="btn sm ghost td-flip" data-crate="radar">${ic('gallery-horizontal')} Flip through</button></h3>
          <ul class="td-shelf">${remaining.map(p => `<li class="td-card rw-hover">${sleeve(p, 'td-big')}<div class="td-t"><b tabindex="0" data-peek="${E(p.type)}" data-a="${E(p.artist)}" data-t="${E(p.title)}">${E(p.title)}</b><span>${artistA(p.artist)}</span><small>${p.subs.length} source${p.subs.length === 1 ? '' : 's'}: ${p.subs.map(E).join(', ')}</small></div>${row(p.artist, p.title, p.type, 'Today')}</li>`).join('')}</ul>
          ${(R.risers || []).length ? `<p class="td-rise">${ic('trending-up')}<span class="muted">Climbing this week</span>${R.risers.map(r => `<a href="#" data-artist="${E(r.artist)}" class="td-chip" title="${E(r.sources.join(', '))}">${E(r.artist)}</a>`).join('')}<a href="#view-radar" class="td-more">All of Music Radar</a></p>` : ''}</section>`);
        const lists = [];
        if ((d.kexp || []).length) lists.push(sec('radio', 'KEXP played yours', `<ul class="td-l">${d.kexp.map(k => item(k, 'song', 'KEXP', `${E(clock(k.at))} · ${E(k.where)}`)).join('')}</ul>`, 'In the last day, against your library, Downloads and your shelf.'));
        if ((d.wantlist || []).length) lists.push(sec('tag', 'Under your top price', `<ul class="td-l">${d.wantlist.map(w => item(w, 'album', 'wantlist', `<a href="https://www.discogs.com/sell/release/${+w.rid}" target="_blank" rel="noopener">From ${E(money(w.lowest, w.curr))}</a> · your top ${E(money(w.top, w.curr))}`)).join('')}</ul>`, 'Discogs prices, checked every few hours. <a href="#view-records">Your wantlist</a>'));
        if ((d.released || []).length) lists.push(sec('calendar-days', 'Out this week', `<ul class="td-l">${d.released.map(x => item(x, x.type === 'album' ? 'album' : 'song', 'out this week', `${E(new Date(x.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' }))}${x.why ? ' · ' + E(x.why) : ''}`)).join('')}</ul>`));
        if (lists.length) top.push(`<div class="td-row">${lists.join('')}</div>`);
        // this week in years past: a card per year
        if (past.length) top.push(`<section class="td-c td-pastc"><h3>${ic('history')}This week in years past</h3><div class="td-years">${past.map(p => `<div class="td-y"><div class="td-yh"><b>${p.year}</b><span>${p.back} years ago</span></div><ul class="td-l">
            ${p.charts.map(c => item({ artist: first(c.artist), title: c.title }, c.kind === 'album' ? 'album' : 'song', c.chart, `#1 on the ${E(c.chart.replace(/^Billboard /, 'Billboard '))}`)).join('')}
            ${p.kexp ? item(p.kexp, 'song', 'KEXP', `KEXP's most played (${p.kexp.plays} plays)`) : ''}</ul></div>`).join('')}</div>
          <p class="td-f">From the charts Stereo keeps and KEXP's playlist. <a href="#view-timemachine">Time machine</a> goes to any day.</p></section>`);
        el.innerHTML = `<div class="td"><p class="td-day">${E(day(d.day))}</p>${top.length ? top.join('') : '<p class="muted">Nothing new yet today. Radar, the charts and KEXP fill this in as they come in.</p>'}</div>
          <style>.td{display:flex;flex-direction:column;gap:22px}.td-day{font-size:15px;color:var(--muted);margin:0 0 -8px}
          .td-c{border:1px solid var(--line);border-radius:var(--r-m,10px);padding:16px 18px;min-width:0}.td-c h3{display:flex;gap:8px;align-items:center;margin:0 0 14px;font-size:16px}.td-c h3>svg{width:18px;height:18px;color:var(--accent)}.td-flip{margin-left:auto}
          .td-shelf{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:18px}
          .td-card{position:relative;display:flex;flex-direction:column;gap:8px;min-width:0}.td-big{display:flex;align-items:center;justify-content:center;aspect-ratio:1;border-radius:6px;overflow:hidden;background:var(--accent-soft);color:var(--accent)}.td-big img{width:100%;height:100%;object-fit:cover}.td-big svg{width:42px;height:42px;opacity:.7}
          .td-t{display:flex;flex-direction:column;gap:1px;min-width:0;font-size:14px;line-height:1.35}.td-t b{overflow:hidden;text-overflow:ellipsis}.td-t span a{color:var(--muted)}.td-t small{font-size:12px;color:var(--faint,var(--muted))}
          .td-card .rw-acts{position:absolute;top:6px;left:6px;right:6px;background:rgba(0,0,0,.62);border-radius:6px;padding:3px;justify-content:center}.td-card .rw-acts .pv-b{color:#fff}
          .td-l{list-style:none;margin:0;padding:0;display:grid;gap:10px}.td-i{position:relative;display:flex;gap:10px;align-items:center;min-width:0}.td-i .td-t{flex:1}
          @media (hover:hover){.td-i .rw-acts{position:absolute;right:0;top:50%;transform:translateY(-50%);background:var(--panel,var(--bg));border:1px solid var(--line);border-radius:6px;padding:2px;box-shadow:0 4px 14px rgba(0,0,0,.25)}}
          .td-sl{flex:none;width:44px;height:44px;border-radius:4px;overflow:hidden;display:flex;align-items:center;justify-content:center;background:var(--accent-soft);color:var(--accent)}.td-sl img{width:100%;height:100%;object-fit:cover}.td-sl svg{width:20px;height:20px;opacity:.7}
          .rw-hover .rw-acts{opacity:0;transition:opacity .15s}.rw-hover:hover .rw-acts,.rw-hover:focus-within .rw-acts{opacity:1}@media (hover:none){.rw-hover .rw-acts{opacity:1}}
          .td-rise{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:16px 0 0;font-size:13.5px}.td-rise>svg{width:16px;height:16px;color:var(--accent)}.td-chip{padding:3px 10px;border:1px solid var(--line);border-radius:999px;color:inherit;text-decoration:none}.td-chip:hover{border-color:var(--accent)}.td-more{margin-left:auto;font-size:13px}
          .td-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:22px;align-items:start}
          .td-years{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:22px}.td-yh{display:flex;gap:8px;align-items:baseline;margin:0 0 10px;padding-bottom:6px;border-bottom:1px solid var(--line)}.td-yh b{font-size:20px}.td-yh span{font-size:13px;color:var(--muted)}
          .td-f{font-size:12.5px;color:var(--muted);margin:14px 0 0}
          .td-fri{display:flex;gap:10px;align-items:center;padding:12px 14px;border-radius:var(--r-m,10px);background:var(--accent-soft);color:inherit;text-decoration:none}.td-fri svg{color:var(--accent)}.dig-mast{display:flex;align-items:end;justify-content:space-between;gap:16px;border-bottom:3px solid var(--text);padding-bottom:12px}.dig-mast h2{font:italic 900 clamp(38px,6vw,90px)/.95 Impact,'Arial Narrow',sans-serif;letter-spacing:-.04em;margin:8px 0;background:var(--music-mustard,#c5a044);color:#191919;padding:8px 18px;transform:skewX(-5deg)}.dig-mast small,.dig-date,.dig-feature small,.dig-air small{text-transform:uppercase;font-size:11px;letter-spacing:.12em;font-weight:800}.dig-front{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(0,1fr);gap:18px}.dig-feature{display:flex;align-items:center;gap:24px;padding:24px;background:var(--panel);border:1px solid var(--line);position:relative;overflow:hidden}.dig-cover{display:grid;place-items:center;flex:0 0 46%;aspect-ratio:1;background:var(--accent-soft);box-shadow:6px 6px 0 var(--music-mustard,#c5a044);transform:rotate(-2deg);overflow:hidden}.dig-cover img{width:100%;height:100%;object-fit:cover}.dig-cover svg{width:40%;height:40%}.dig-feature h3{font:italic 900 clamp(25px,4vw,54px)/1 Impact,'Arial Narrow',sans-serif;text-transform:uppercase;margin:12px 0}.dig-feature b{display:block;margin-bottom:12px}.dig-side{display:grid;gap:10px}.dig-air,.dig-live{padding:14px;background:#191919;color:#e9e3d5}.dig-air a,.dig-live a{color:#e4c369!important}.dig-air h3,.dig-live h3{font:italic 900 28px Impact,sans-serif;margin:6px 0}.td-c{border-radius:0}.td-c h3{font-weight:850;text-transform:uppercase;border-bottom:2px solid var(--line);padding-bottom:8px}.td-big{border-radius:0}.td-day{display:none}@media(max-width:850px){.dig-front{grid-template-columns:1fr}.dig-mast{align-items:start;flex-direction:column}.dig-feature{padding:16px;gap:14px}.dig-date{font-size:10px}}@media(max-width:420px){.dig-feature{flex-direction:column;align-items:stretch}.dig-cover{width:80%;flex:auto}} .td{min-width:0;max-width:100%;gap:16px}.dig-mast{align-items:center;flex-wrap:wrap}.dig-mast h2{font-size:clamp(32px,4.5vw,66px);max-width:100%;padding:8px 12px}.dig-date{flex-shrink:1}.dig-front{grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);align-items:start;gap:14px}.dig-feature{min-width:0;align-items:center;padding:20px;gap:18px;background:#e9e3d5;color:#191919;isolation:isolate;border:0}.dig-feature:before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(circle,#191919 0.6px,transparent 0.8px) 0 0/5px 5px;opacity:.09;pointer-events:none}.dig-feature>div{min-width:0;flex:1}.dig-feature a{color:#191919}.dig-feature h3{font-size:clamp(22px,3vw,43px);overflow-wrap:anywhere}.dig-cover{flex:0 0 43%;max-width:280px;min-width:0}.dig-side{min-width:0;grid-template-columns:repeat(2,minmax(0,1fr))}.dig-side>.td-c,.dig-release-strip{grid-column:1/-1}.dig-release-strip:empty{display:none}.dig-release-strip{background:#e9e3d5;color:#191919;padding:12px}.dig-release-strip>div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:8px}.dig-release-strip a{min-width:0;color:#191919;display:grid;gap:3px;text-decoration:none}.dig-release-strip b,.dig-release-strip small{overflow-wrap:anywhere;font-size:12px}.dig-air,.dig-live{border-top:3px solid #c5a044}.td-row{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}.td-years{grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))}.td-shelf{grid-template-columns:repeat(auto-fill,minmax(min(100%,145px),1fr))}@media(max-width:1100px){.dig-front{grid-template-columns:minmax(0,1fr)}.dig-side{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:480px){.dig-feature{flex-direction:column;align-items:stretch}.dig-cover{width:80%;flex:auto}.dig-mast h2{font-size:32px}} 
/* Front-page composition: lead story and discovery strip share a column. */
.dig-front{grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);grid-template-areas:"lead side" "next side";align-items:stretch;grid-template-rows:auto 1fr}
.dig-feature{grid-area:lead;--accent:#685019;--muted:#554c3c;--faint:#665b49;--text:#191919;min-height:300px;padding:24px;gap:24px}
.dig-feature h3 a{color:#191919!important}.dig-feature .pv-b{color:#554c3c!important}.dig-feature h3{font-size:clamp(28px,3.2vw,52px);line-height:.96}
.dig-lead-actions{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 10px}.dig-lead-actions button{border:0;padding:11px 14px;font-weight:900;font-size:12px;cursor:pointer}.dig-play{background:#191919;color:#e9e3d5;box-shadow:3px 3px 0 #c5a044}.dig-info{background:#c5a044;color:#191919}
.dig-next{grid-area:next;background:#25241f;border-top:4px solid #c5a044;padding:12px 16px;min-width:0;color:#e9e3d5}.dig-next header{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px}.dig-next header strong{font:italic 900 24px Impact,sans-serif}.dig-next header a{font-size:10px;font-weight:900;color:#e4c369}.dig-next>div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.dig-next button{display:flex;flex-direction:column;text-align:left;gap:5px;min-width:0;background:none;border:0;color:inherit;padding:0;cursor:pointer}.dig-next .td-big{width:100%;max-width:140px;box-shadow:3px 3px 0 #c5a044}.dig-next b,.dig-next small{overflow-wrap:anywhere}.dig-next small{color:#b9b09f}
.dig-side{grid-area:side;align-content:start}.dig-side>[data-local-today]{background:#e9e3d5;color:#191919;--text:#191919;--muted:#554c3c;--faint:#665b49;--accent:#685019;--line:#b8ae99;border:0;padding:20px}.dig-side>[data-local-today] h3{font:italic 900 28px/1 Impact,sans-serif}.dig-side>[data-local-today] a{color:#685019!important}.dig-side>[data-local-today] .td-sl{width:62px;height:62px}.dig-side>[data-local-today] .td-i{border-bottom:1px solid #b8ae99;padding:8px 0}.dig-air,.dig-live{background:#25241f;min-height:100px}
.td-new .td-shelf{grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))}.td-new .td-big{max-width:220px}
@media(max-width:1100px){.dig-front{grid-template-columns:minmax(0,1fr);grid-template-areas:"lead" "next" "side";grid-template-rows:auto}}@media(max-width:480px){.dig-feature{padding:16px;min-height:0}.dig-next>div{gap:8px}}
/* Local artwork palettes: paper stays readable, accents stay specific to each record. */
.dig-feature.dig-coloured{background:color-mix(in srgb,var(--cover-ink) 13%,#f4eddf);border-bottom:5px solid var(--cover-ink)}
.dig-feature.dig-coloured .dig-cover,.dig-feature.dig-coloured .dig-play{box-shadow:5px 5px 0 var(--cover-ink)}
.dig-feature.dig-coloured .dig-info{background:color-mix(in srgb,var(--cover-ink) 35%,#f6e5bc)}
.dig-next button.dig-coloured,.td-card.dig-coloured,.dig-release-strip a.dig-coloured{background:linear-gradient(145deg,color-mix(in srgb,var(--cover-ink) 24%,transparent),transparent 80%);padding:8px;border-top:3px solid var(--cover-ink)}
.dig-next button.dig-coloured .td-big{box-shadow:3px 3px 0 var(--cover-ink)}
[data-local-today] .td-i.dig-coloured{border-left:3px solid var(--cover-ink);padding-left:8px;background:linear-gradient(90deg,color-mix(in srgb,var(--cover-ink) 9%,transparent),transparent)}
.dig-reason{font-size:12px;line-height:1.4;color:#554c3c;margin:6px 0}
</style>`;
        tint(el);
        const play=el.querySelector('[data-dig-play]');if(play&&lead)play.onclick=()=>{const b=el.querySelector('.dig-extra-actions [data-pv]');if(b)b.click();else if(window.CadencePreview)window.CadencePreview.play(lead.artist,lead.title);};
      } });
    },
  });
})();
