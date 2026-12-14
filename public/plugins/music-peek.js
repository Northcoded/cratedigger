/* Music Peek: delegated, theme-aware music references. */
(() => {
  const E = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cache = new Map(), selector = '[data-peek],[data-song][data-song-artist],[data-artist]';
  const detailCache=new Map();
  function detail(url){const old=detailCache.get(url);if(old&&Date.now()-old.at<300000)return old.promise;const promise=fetch(url).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).catch(e=>{detailCache.delete(url);throw e});if(detailCache.size>=100)detailCache.delete(detailCache.keys().next().value);detailCache.set(url,{at:Date.now(),promise});return promise;}
  let panel, anchor, timer, closing, seq=0, pinned=false, current, history=[];
  const entity = el => el.dataset.peek ? {kind:el.dataset.peek,artist:el.dataset.a,title:el.dataset.t} : el.dataset.song ? {kind:'song',artist:el.dataset.songArtist,title:el.dataset.song} : {kind:'artist',artist:el.dataset.artist};
  const artist = name => {
    const key=name.trim().toLowerCase(), old=cache.get(key);
    if(old && Date.now()-old.at<300000) return old.promise;
    const promise=fetch('api/radar/artist?name='+encodeURIComponent(name)).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json()}).catch(e=>{cache.delete(key);throw e});
    if(cache.size>=80)cache.delete(cache.keys().next().value);
    cache.set(key,{at:Date.now(),promise});return promise;
  };
  const button=(label,action)=>'<button type="button" data-mp-action="'+action+'">'+E(label)+'</button>';
  const image=url=>url && /^(https?:\/\/|\/(?!\/)|api\/)/i.test(url)?'<img loading="lazy" alt="" src="'+E(url)+'">':'<span class="mp-placeholder">♫</span>';
  const actions=(a,t,k)=> '<span class="mp-get" data-a="'+E(a)+'" data-t="'+E(t)+'" data-kind="'+E(k)+'">'+(window.CadenceGet?.button(a,t,k)||'')+'</span>';
  async function sync(){
    if(!panel||panel.hidden||!window.CadenceGet)return;
    try{await window.CadenceGet.load();}catch{return;}
    if(panel.hidden)return;
    for(const n of panel.querySelectorAll('.mp-get')){
      if(n.contains(document.activeElement))continue;
      const html=window.CadenceGet.button(n.dataset.a,n.dataset.t,n.dataset.kind);
      if(n.innerHTML!==html)n.innerHTML=html;
    }
  }
  setInterval(sync,4000);
  function position(){
    if(!panel||panel.hidden||!anchor)return;
    if(panel.classList.contains('mp-record')){panel.style.left='50%';panel.style.top='50%';return;}
    const r=anchor.getBoundingClientRect(), w=panel.offsetWidth,h=panel.offsetHeight;
    panel.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';
    const below=innerHeight-r.bottom, above=r.top;
    panel.style.top=Math.max(8,Math.min(below<h+8&&above>below?r.top-h-8:r.bottom+8,innerHeight-h-8))+'px';
  }
  function close(){clearTimeout(timer);clearTimeout(closing);seq++;if(panel){panel.hidden=true;panel.classList.remove('mp-record');}pinned=false;history=[];current=null;}
  function later(){clearTimeout(closing);if(!pinned)closing=setTimeout(()=>{if(!panel?.contains(document.activeElement))close();},350);}
  function ensure(){
    if(panel)return;
    panel=document.createElement('aside');panel.id='music-peek';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Music Peek');document.body.append(panel);
    panel.addEventListener('pointerenter',()=>clearTimeout(closing));panel.addEventListener('pointerleave',later);
    panel.addEventListener('focusin',()=>clearTimeout(closing));
    panel.addEventListener('click',e=>{
      const b=e.target.closest('[data-mp-action]');if(!b)return;
      // Internal actions replace the clicked node synchronously; do not let the document outside-click handler mistake it for an external click.
      e.stopPropagation();
      const a=b.dataset.mpAction;
      if(a==='close')return close();
      if(a==='pin'){pinned=!pinned;b.textContent=pinned?'Unpin':'Pin';return;}
      if(a==='back'){const prev=history.pop();if(prev)show(prev);return;}
      if(a==='profile'){const name=current.artist;close();window.CadenceArtist?.open(name);return;}
      if(a==='flip'){panel.classList.toggle('mp-flipped');b.textContent=panel.classList.contains('mp-flipped')?'Show sleeve':'Flip to tracks';return;}
      if(a==='play'){window.CadencePreview?.play(current.artist,b.dataset.title||current.title||'');return;}
      if(a==='artist'||a==='album'||a==='song'){clearTimeout(closing);pinned=true;history.push(current);show({kind:a,artist:current.artist,title:b.dataset.title});}
    });
  }
  async function show(v){
    if(!v.artist)return;ensure();current=v;const token=++seq;
    panel.hidden=false;
    panel.classList.toggle('mp-record',!!v.physical);panel.classList.remove('mp-flipped');
    const head=()=>'<header><span>Music Peek</span>'+ (history.length?button('Back','back'):'')+button(pinned?'Unpin':'Pin','pin')+button('×','close')+'</header>';
    const base=()=>head()+'<div class="mp-body"><h3>'+E(v.title||v.artist)+'</h3>'+(v.title?'<button data-mp-action="artist">'+E(v.artist)+'</button>':'')+'<div class="mp-actions">'+button('Listen','play')+button('Artist profile','profile')+(v.physical?button('Flip to tracks','flip'):'')+(v.title?actions(v.artist,v.title,v.kind):'')+'</div>';
    panel.innerHTML=base()+'<p class="muted">Loading music details…</p></div>';position();
    try{
      const d=await artist(v.artist);if(token!==seq)return;
      const releases=Array.isArray(d.mb?.releases)?d.mb.releases:[];
      const albums=releases.filter(x=>String(x.type).toLowerCase()==='album'&&x.title).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
      const selected=releases.find(x=>String(x.title||'').toLowerCase()===String(v.title||'').toLowerCase());
      panel.innerHTML=head()+'<div class="mp-body"><div class="mp-hero">'+(v.physical?'<div class="mp-sleeve"><div class="mp-vinyl" aria-hidden="true"><i></i></div><div class="mp-jacket">'+image(selected?.cover||v.cover)+'</div></div>':image(v.kind==='album'?selected?.cover:d.art))+'<div><h3>'+E(v.title||d.name||v.artist)+'</h3><p>'+E(v.title?v.artist:[d.mb?.area,d.mb?.type].filter(x=>typeof x==='string').join(' · '))+'</p></div></div><div class="mp-actions">'+button('Listen','play')+button('Artist profile','profile')+(v.title?actions(v.artist,v.title,v.kind):'')+'</div>'+
      (v.kind==='artist'?'<h4>Discography</h4>'+(albums.length?albums.map(x=>'<div class="mp-release">'+image(x.cover)+'<button data-mp-action="album" data-title="'+E(x.title)+'"><b>'+E(x.title)+'</b><small>'+E(String(x.date||'').slice(0,4))+'</small></button>'+actions(v.artist,x.title,'album')+'</div>').join(''):'<p class="muted">No albums found.</p>'):v.kind==='album'?'<p class="muted">'+E(selected?.date||'')+'</p>':'')+'</div>';position();
      if(v.kind==='album'){
        const slot=document.createElement('section');slot.innerHTML='<h4>Tracklist</h4><p class="muted">Looking up tracks…</p>';panel.querySelector('.mp-body').append(slot);
        detail('api/radar/peek-tracks?artist='+encodeURIComponent(v.artist)+'&title='+encodeURIComponent(v.title)).then(d=>{
          if(token!==seq)return;
          slot.innerHTML='<h4>Tracklist</h4>'+((d.tracks||[]).map((t,i)=>'<div class="mp-release"><small>'+(i+1)+'</small><button data-mp-action="song" data-title="'+E(t)+'">'+E(t)+'</button><button data-mp-action="play" data-title="'+E(t)+'" aria-label="Play '+E(t)+'">▶</button>'+actions(v.artist,t,'song')+'</div>').join('')||'<p class="muted">No verified tracklist available.</p>');
        }).catch(()=>{if(token===seq)slot.textContent='Tracklist unavailable.';}).finally(()=>{if(token===seq)position();});
      }
      if(v.kind==='album')detail('api/radar/local-shop').then(shop=>{
        if(token!==seq)return;
        const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
        const matches=(shop.items||[]).filter(x=>x.format==='vinyl'&&norm(x.artist)===norm(v.artist)&&norm(x.title)===norm(v.title));
        if(matches.length)panel.querySelector('.mp-body').insertAdjacentHTML('beforeend','<h4>Something Else Records</h4>'+matches.map(x=>'<p><a target="_blank" rel="noopener" href="'+E(x.url)+'">'+E(x.raw)+'</a> · Check availability</p>').join(''));
      }).catch(()=>{});
    }catch{if(token===seq){panel.innerHTML=base()+'<p class="muted">Music details unavailable. Try again later.</p></div>';position();}}
  }
  function enter(el){clearTimeout(closing);clearTimeout(timer);if(pinned||el===anchor&&panel&&!panel.hidden)return;timer=setTimeout(()=>{anchor=el;history=[];show(entity(el));},400);}
  document.addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const el=e.target.closest(selector);if(el&&!panel?.contains(el)&&!el.contains(e.relatedTarget))enter(el);});
  document.addEventListener('pointerout',e=>{const el=e.target.closest(selector);if(el&&!el.contains(e.relatedTarget)){clearTimeout(timer);later();}});
  document.addEventListener('focusin',e=>{const el=e.target.closest(selector);if(el&&!panel?.contains(el))enter(el);});
  document.addEventListener('click',e=>{const trigger=e.target.closest('[data-peek]');if(trigger&&!panel?.contains(trigger)){e.preventDefault();clearTimeout(timer);clearTimeout(closing);anchor=trigger;history=[];pinned=true;const v=entity(trigger);if(v.kind==='album'&&trigger.closest('.ap-disc-record')){v.physical=true;v.cover=trigger.closest('.ap-disc-record').querySelector('img')?.src;pinned=true;}show(v);return;}if(panel&&!panel.hidden&&!panel.contains(e.target)&&!e.target.closest(selector))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel&&!panel.hidden){const a=anchor;close();if(a?.isConnected&&panel.contains(document.activeElement))a.focus();return;}if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-peek]:not(button):not(a)')){e.preventDefault();e.target.click();}});
  window.addEventListener('resize',position);window.addEventListener('hashchange',close);
  const style=document.createElement('style');style.textContent='#music-peek{position:fixed;z-index:10000;width:min(390px,calc(100vw - 16px));max-height:min(520px,calc(100dvh - 16px));overflow:auto;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:14px;box-shadow:0 16px 48px #0005;font-size:13px}#music-peek[hidden]{display:none}#music-peek header{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--panel);z-index:1}#music-peek header span{flex:1;color:var(--muted)}#music-peek button{cursor:pointer;color:inherit;background:transparent;border:0;padding:6px;border-radius:6px;text-align:left}#music-peek button:hover{background:var(--hover)}#music-peek .mp-body{padding:14px}#music-peek h3{margin:0;font-size:19px}#music-peek h4{margin:16px 0 8px}#music-peek .mp-hero,#music-peek .mp-release,#music-peek .mp-actions{display:flex;align-items:center;gap:10px}#music-peek .mp-hero img,#music-peek .mp-hero .mp-placeholder{width:76px;height:76px;object-fit:cover;border-radius:7px}#music-peek .mp-release{padding:5px 0;border-bottom:1px solid var(--line)}#music-peek .mp-release img,#music-peek .mp-release .mp-placeholder{width:46px;height:46px;object-fit:cover;border-radius:4px}#music-peek .mp-placeholder{display:grid;place-items:center;background:var(--hover)}#music-peek .mp-release button[data-mp-action]{flex:1;min-width:0}#music-peek small{display:block;color:var(--muted)}#music-peek .mp-actions{margin-top:12px;flex-wrap:wrap}';style.textContent+=`
#music-peek.mp-record{width:min(780px,calc(100vw - 24px));max-height:calc(100dvh - 24px);transform:translate(-50%,-50%);border-radius:0;border-top:6px solid #c5a044;box-shadow:10px 10px 0 #0008,0 0 0 100vmax #0009;background:#191919;color:#e9e3d5;--panel:#191919;--hover:#35312a;--line:#665b49;--muted:#bfb29b}
#music-peek.mp-record .mp-body{padding:24px}#music-peek.mp-record .mp-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:22px;padding:18px 0}
#music-peek.mp-record h3{font:italic 900 clamp(25px,4vw,48px)/1.02 system-ui;overflow-wrap:anywhere}
.mp-sleeve{position:relative;width:100%;aspect-ratio:1.35;perspective:900px}.mp-jacket{position:absolute;left:0;top:0;width:74%;aspect-ratio:1;box-shadow:5px 5px 0 #c5a044;transform:rotate(-3deg);z-index:2}
#music-peek .mp-jacket img,#music-peek .mp-jacket .mp-placeholder{width:100%;height:100%;border-radius:0;object-fit:cover}
.mp-vinyl{position:absolute;top:0;left:25%;width:74%;aspect-ratio:1;border-radius:50%;background:repeating-radial-gradient(circle,#151515 0 2px,#353535 3px,#151515 4px 6px);border:1px solid #777;display:grid;place-items:center}.mp-vinyl i{width:34%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,#151515 0 5%,#c5a044 6% 100%)}
#music-peek.mp-record .mp-actions{border-block:1px solid #665b49;padding:12px 0}#music-peek.mp-record .mp-actions>button{border:1px solid #665b49;border-radius:0;padding:10px}#music-peek.mp-record .mp-actions>button:first-child{background:#c5a044;color:#191919;font-weight:800}
#music-peek.mp-record.mp-flipped .mp-jacket{transform:rotateY(180deg);background:#e9e3d5}#music-peek.mp-record.mp-flipped .mp-jacket>*{visibility:hidden}#music-peek.mp-record.mp-flipped .mp-jacket:after{content:'TRACKLIST ↓';position:absolute;inset:0;display:grid;place-items:center;color:#191919;font-weight:900;transform:rotateY(180deg)}
@media(prefers-reduced-motion:no-preference){.mp-record .mp-vinyl{animation:recordSlide .65s cubic-bezier(.16,1,.3,1) both}.mp-record .mp-jacket{transition:transform .45s;animation:sleeveLift .35s ease-out both}@keyframes recordSlide{from{transform:translateX(-32%) rotate(-65deg)}to{transform:none}}@keyframes sleeveLift{from{opacity:.5;translate:0 12px}to{opacity:1;translate:0 0}}}
@media(max-width:520px){#music-peek.mp-record .mp-hero{grid-template-columns:1fr}#music-peek.mp-record .mp-body{padding:14px}.mp-sleeve{max-width:300px}}
`;style.textContent+=`#music-peek:not(.mp-record){width:min(430px,calc(100vw - 16px))}#music-peek .mp-actions>button{border:1px solid var(--line);padding:8px 12px}#music-peek .mp-actions>button:first-child{background:var(--accent);color:var(--bg);font-weight:700}#music-peek button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}[data-peek]:not(button):not(a){cursor:pointer}[data-peek]:not(button):not(a):hover{text-decoration:underline;text-underline-offset:3px}@media(max-width:520px){#music-peek:not(.mp-record){left:8px!important;top:auto!important;bottom:8px;width:calc(100vw - 16px);max-height:70dvh}}`;document.head.append(style);
})();