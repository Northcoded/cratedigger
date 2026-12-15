/* Chameleon-powered Artist Identity Studio: strictly bounded tokens. */
(()=>{
'use strict';
const key=n=>String(n||'').normalize('NFKC').trim().toLowerCase();
const store='music.artist.identities.v1';
const effects=['none','photocopy','analogue','chrome','holographic','film','print','psychedelic'];
const fonts=['system-ui','Georgia','monospace'];
const hex=(v,f)=>/^#[0-9a-f]{6}$/i.test(v||'')?v:f;
const clean=x=>({accent:hex(x?.accent,'#b59a52'),background:hex(x?.background,'#181818'),foreground:hex(x?.foreground,'#f4efdf'),font:fonts.includes(x?.font)?x.font:fonts[0],effect:effects.includes(x?.effect)?x.effect:'none'});
const read=()=>{try{return JSON.parse(localStorage.getItem(store)||'{}')||{}}catch{return {}}};
const write=data=>{try{localStorage.setItem(store,JSON.stringify(data))}catch{}};
const apply=(el,x)=>{x=clean(x);el.style.setProperty('--identity-accent',x.accent);el.style.setProperty('--identity-bg',x.background);el.style.setProperty('--identity-fg',x.foreground);el.style.setProperty('--identity-font',x.font);el.dataset.identityEffect=x.effect;el.dataset.identityDesign=({photocopy:'zine',print:'heritage',chrome:'metallic',holographic:'futurist',film:'cinematic',analogue:'broadcast',psychedelic:'psychedelic'})[x.effect]||(x.font==='Georgia'?'editorial':'cinematic');};
const apiFetch=async(path,options)=>{const resp=await fetch(path,{...options,headers:{'Content-Type':'application/json',...(options?.headers||{})}});const body=await resp.json();if(!resp.ok)throw Error(body?.error||'Request failed');return body};
const refresh=async()=>{const data=await apiFetch('api/radar/artist-identities');write(data.identities||{});window.dispatchEvent(new Event('music-identity-changed'));return data.identities||{}};
const update=async(name,action,identity)=>{const data=await apiFetch('api/radar/artist-identities',{method:'POST',body:JSON.stringify({name,action,identity})});write(data.identities||{});window.dispatchEvent(new Event('music-identity-changed'));};
const rgbHex=s=>{if(/^#[0-9a-f]{6}$/i.test(s||''))return s;const m=String(s||'').match(/^rgba?\(\s*(\d{1,3})[ ,]+(\d{1,3})[ ,]+(\d{1,3})/);if(!m)return null;return '#'+m.slice(1).map(x=>Math.min(255,Number(x)).toString(16).padStart(2,'0')).join('')};
window.MusicIdentity={get:name=>read()[key(name)]||null,apply,refresh};
Cadence.registerPlugin({id:'artist-identity',name:'Artist Identity Studio',category:'Music',setup(api){
void refresh().then(()=>api.ui.refresh?.()).catch(()=>{});
api.views.add({id:'artist-identity',group:'music',title:'Identity Studio',wide:true,render(el){
el.innerHTML='<section class="identity-studio"><h2>Artist Identity Studio</h2><p>Capture an official website, preview its design, then approve. Handcrafted pages always take priority.</p><label>Artist <input data-name placeholder="Artist name" autocomplete="off"></label><label>Official website URL <input data-website type="url" placeholder="https://artist.example/"></label><button class="btn" data-scan>Scan website with Chameleon</button><div class="identity-editor"><div class="identity-controls"><label>Accent <input type="color" data-token="accent"></label><label>Background <input type="color" data-token="background"></label><label>Text <input type="color" data-token="foreground"></label><label>Typography <select data-token="font">'+fonts.map(x=>'<option>'+x+'</option>').join('')+'</select></label><label>Effect <select data-token="effect">'+effects.map(x=>'<option>'+x+'</option>').join('')+'</select></label></div><button class="btn" data-live>Preview actual artist page</button></div><div class="identity-workbench"><div class="identity-preview"><small>DESIGN STUDY / MUSIC</small><h2>Artist preview</h2><p>Overview · Discography · Radio</p><div class="identity-mock-records"><i></i><i></i><i></i></div><small data-art-note>Loading real releases when available</small></div><div class="identity-extraction" hidden><p data-source></p><div class="identity-colours"></div><img data-shot alt="Website screenshot" loading="lazy" style="max-width:100%;border-radius:8px;display:block"><button class="btn" data-adopt>Use extracted colours</button><div class="identity-variants"><button class="btn" data-variant="faithful">Faithful</button><button class="btn" data-variant="expressive">Expressive</button><button class="btn" data-variant="experimental">Experimental</button></div><pre data-evidence></pre></div></div><div><button class="btn primary" data-save>Approve identity on NAS</button> <button class="btn" data-reset>Reset identity</button></div><p role="status" aria-live="polite"></p></section>';
const name=el.querySelector('[data-name]'),url=el.querySelector('[data-website]'),preview=el.querySelector('.identity-preview'),inputs=[...el.querySelectorAll('[data-token]')],status=el.querySelector('[role=status]'),source=el.querySelector('[data-source]'),swatches=el.querySelector('.identity-colours'),panel=el.querySelector('.identity-extraction'),shot=el.querySelector('[data-shot]');
let extracted=null,scanSeq=0;
const message=s=>{status.textContent=s};
const draft=()=>Object.fromEntries(inputs.map(i=>[i.dataset.token,i.value]));
const draw=()=>{apply(preview,draft());preview.querySelector('h2').textContent=name.value||'Artist preview'};
const load=()=>{const x=clean(read()[key(name.value)]||{});inputs.forEach(i=>i.value=x[i.dataset.token]);draw()};
let artSeq=0;
const loadArt=async()=>{
 const n=name.value.trim(),seq=++artSeq,box=preview.querySelector('.identity-mock-records'),note=preview.querySelector('[data-art-note]');
 box.replaceChildren();if(!n)return;
 note.textContent='Looking up discography…';
 for(let attempt=0;attempt<12;attempt++){
  if(seq!==artSeq||!el.isConnected||key(name.value)!==key(n))return;
  try{
   const d=await apiFetch('api/radar/artist?name='+encodeURIComponent(n));
   if(seq!==artSeq||!el.isConnected||key(name.value)!==key(n))return;
   const records=(d.mb?.releases||[]).slice(0,6);
   box.replaceChildren();
   for(const r of records){
    const item=document.createElement('figure'),caption=document.createElement('figcaption');
    caption.textContent=r.title||'Release';
    if(r.cover){try{const u=new URL(r.cover,location.href);if(u.protocol==='https:'||u.origin===location.origin){const img=document.createElement('img');img.src=u.href;img.alt=r.title||'Album';img.loading='lazy';img.onerror=()=>img.remove();item.append(img)}}catch{}}
    item.append(caption);box.append(item);
   }
   if(records.length&&!d.mbPending){note.textContent='Actual discography · '+records.length+' releases';return}
   if(!d.mbPending&&!d.refreshing){note.textContent=records.length?'Actual discography':'No releases found';return}
  }catch{if(attempt===11){note.textContent='Artist metadata unavailable';return}}
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
 if(seq===artSeq)note.textContent='Release lookup still pending. Scan again to refresh.';
};
name.addEventListener('change',()=>{load();void loadArt()});
el.querySelector('[data-live]').onclick=()=>{if(!key(name.value))return message('Enter an artist first');window.MusicIdentity.preview={name:key(name.value),tokens:draft()};window.CadenceArtist.open(name.value)};
name.addEventListener('input',draw);inputs.forEach(i=>i.addEventListener('input',draw));
const channels=h=>h.slice(1).match(/../g).map(v=>parseInt(v,16));
const chroma=h=>Math.max(...channels(h))-Math.min(...channels(h));
const lum=h=>channels(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
const palette=()=>{
 if(!extracted)return null;
 const colors=[...new Set((extracted.colors||[]).map(x=>rgbHex(x.value)).filter(Boolean))];
 const suggested=extracted.suggestion?.tokens;
 const bg=rgbHex(extracted.rootBackground)||suggested?.background||colors.find(x=>chroma(x)<35)||'#181818';
 const accent=[...colors].sort((a,b)=>chroma(b)-chroma(a)).find(x=>chroma(x)>65)||suggested?.accent||'#b59a52';
 const fg=colors.filter(x=>chroma(x)<50&&contrast(x,bg)>=4.5).sort((a,b)=>contrast(b,bg)-contrast(a,bg))[0]||(lum(bg)>.179?'#000000':'#ffffff');
 const family=String(extracted.design?.typography?.headings?.[0]?.family||extracted.fonts?.[0]?.value||'').toLowerCase();
 return clean({background:bg,foreground:fg,accent,font:/mono/.test(family)?'monospace':/georgia|times|garamond|baskerville|bodoni|playfair|didot|\\bserif\\b/.test(family)&&!family.includes('sans-serif')?'Georgia':suggested?.font||'system-ui',effect:suggested?.effect||'none'});
};
el.querySelector('[data-adopt]').onclick=()=>{const x=palette();if(!x)return;inputs.forEach(i=>i.value=x[i.dataset.token]);draw();message('Suggested design copied into preview. Adjust it before approval.')};
const adopt=x=>{inputs.forEach(i=>i.value=x[i.dataset.token]);draw()};
for(const b of el.querySelectorAll('[data-variant]'))b.onclick=()=>{
 const x=palette();if(!x)return;
 const mode=b.dataset.variant;
 const generated=extracted?.suggestion?.variants?.[mode];if(generated){adopt(clean(generated));message('AI '+mode+' design selected.');return;}
 if(mode==='faithful')x.effect='none';
 if(mode==='experimental')x.effect=x.effect==='chrome'?'holographic':'chrome';
 adopt(x);message(mode+' design study selected. Review before approval.');
};
el.querySelector('[data-scan]').onclick=async()=>{
 if(!name.value.trim())return message('Enter an artist name first.');
 if(!/^https:\/\//i.test(url.value.trim()))return message('Enter a public HTTPS website URL.');
 void loadArt();const scannedName=key(name.value),seq=++scanSeq;extracted=null;panel.hidden=true;message('Submitting to Chameleon…');
 try{
  const job=await apiFetch('api/radar/chameleon/jobs',{method:'POST',body:JSON.stringify({url:url.value.trim()})});
  if(!/^[0-9a-f-]{36}$/.test(job.id||''))throw Error('Invalid worker job ID');
  const poll=async()=>{
   if(seq!==scanSeq||!el.isConnected||key(name.value)!==scannedName)return;
   try{
    const current=await apiFetch('api/radar/chameleon/jobs/'+job.id);
    if(seq!==scanSeq||key(name.value)!==scannedName)return;
    message('Chameleon: '+(current.progress||current.status));
    if(current.status==='failed')return message('Chameleon failed: '+(current.error||'Unknown error'));
    if(current.status!=='succeeded'){setTimeout(poll,1750);return}
    extracted=current.result||null;
    if(!extracted)return message('No visual data was returned.');
    source.textContent=(extracted.title||'Website')+' · '+(extracted.sourceUrl||'');
    swatches.replaceChildren();
    for(const c of (extracted.colors||[]).slice(0,12)){const chip=document.createElement('span');chip.className='identity-chip';chip.title=c.value;const color=rgbHex(c.value);if(color)chip.style.background=color;chip.textContent=color||c.value;swatches.append(chip)}
    shot.src='api/radar/chameleon/jobs/'+job.id+'/screenshot';panel.hidden=false;
    const d=extracted.design||{},h=d.typography?.headings?.[0];
    el.querySelector('[data-evidence]').textContent=[h?'Heading: '+h.family+' / '+h.size+' / '+h.weight:'Heading style unavailable','Composition regions: '+(d.composition?.length||0),'Artwork candidates: '+(d.artwork?.length||0),'Material samples: '+(d.materials?.length||0),'Motion samples: '+(d.motion?.length||0)].join('\n');
    el.querySelector('[data-adopt]').textContent=extracted.suggestion?.tokens?'Use Ollama design suggestion':'Use extracted colours';
    adopt(palette());message('Website design applied to the unsaved preview. Compare or adjust before approval.');
   }catch(e){message(e.message||'Unable to read Chameleon job')}
  };
  await poll();
 }catch(e){message(e.message||'Unable to start Chameleon')}
};
el.querySelector('[data-save]').onclick=async()=>{if(!key(name.value))return message('Enter an artist.');message('Saving approved identity…');try{await update(name.value,'approve',draft());message('Approved and saved on the Music NAS. Reopen the artist page to see the result.')}catch(e){message(e.message||'Save failed')}};
el.querySelector('[data-reset]').onclick=async()=>{if(!key(name.value))return;message('Resetting identity…');try{await update(name.value,'reset');load();message('Removed approved identity from NAS.')}catch(e){message(e.message||'Reset failed')}};
try {
 const preset=JSON.parse(sessionStorage.getItem('music.identity.draft')||'null');
 sessionStorage.removeItem('music.identity.draft');
 if(preset&&typeof preset.name==='string'&&preset.name.length<300)name.value=preset.name;
 if(preset&&typeof preset.url==='string'&&/^https:\/\//i.test(preset.url))url.value=preset.url;
} catch {}
load();void loadArt();
}});
}});
})();
