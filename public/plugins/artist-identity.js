/* Local identity studio: constrained tokens, never remote CSS. */
(()=>{
const key=n=>String(n||'').normalize('NFKC').trim().toLowerCase();
const store='music.artist.identities.v1';
const effects=['none','photocopy','analogue','chrome','holographic','film','print','psychedelic'];
const fonts=['system-ui','Georgia','monospace'];
const hex=(v,f)=>/^#[0-9a-f]{6}$/i.test(v||'')?v:f;
const clean=x=>({accent:hex(x.accent,'#b59a52'),background:hex(x.background,'#181818'),foreground:hex(x.foreground,'#f4efdf'),font:fonts.includes(x.font)?x.font:fonts[0],effect:effects.includes(x.effect)?x.effect:'none'});
const read=()=>{try{return JSON.parse(localStorage.getItem(store)||'{}')||{}}catch{return {}}};
const save=(name,x)=>{const d=read();d[key(name)]=clean(x);localStorage.setItem(store,JSON.stringify(d));};
const reset=name=>{const d=read();delete d[key(name)];localStorage.setItem(store,JSON.stringify(d));};
const apply=(el,x)=>{x=clean(x);el.style.setProperty('--identity-accent',x.accent);el.style.setProperty('--identity-bg',x.background);el.style.setProperty('--identity-fg',x.foreground);el.style.setProperty('--identity-font',x.font);el.dataset.identityEffect=x.effect;};
window.MusicIdentity={get:name=>read()[key(name)]||null,apply};
Cadence.registerPlugin({id:'artist-identity',name:'Artist Identity Studio',category:'Music',setup(api){
api.views.add({id:'artist-identity',group:'music',title:'Identity Studio',wide:true,render(el){
el.innerHTML='<section class="identity-studio"><h2>Artist Identity Studio</h2><p>Design an artist identity. Handcrafted artist pages retain priority.</p><label>Artist <input data-name></label><div class="identity-controls"><label>Accent <input type="color" data-token="accent"></label><label>Background <input type="color" data-token="background"></label><label>Text <input type="color" data-token="foreground"></label><label>Typography <select data-token="font">'+fonts.map(x=>'<option>'+x+'</option>').join('')+'</select></label><label>Effect <select data-token="effect">'+effects.map(x=>'<option>'+x+'</option>').join('')+'</select></label></div><div class="identity-preview"><small>ARTIST / MUSIC</small><h2>Artist preview</h2><p>Discography · Discover · Listen</p></div><button class="btn" data-save>Approve identity</button> <button class="btn" data-reset>Reset</button><p role="status"></p></section>';
const name=el.querySelector('[data-name]'),preview=el.querySelector('.identity-preview'),inputs=[...el.querySelectorAll('[data-token]')],status=el.querySelector('[role=status]');
const draft=()=>Object.fromEntries(inputs.map(i=>[i.dataset.token,i.value]));
const draw=()=>{apply(preview,draft());preview.querySelector('h2').textContent=name.value||'Artist preview';};
const load=()=>{const x=clean(read()[key(name.value)]||{});inputs.forEach(i=>i.value=x[i.dataset.token]);draw();};
name.addEventListener('change',load);name.addEventListener('input',draw);inputs.forEach(i=>i.addEventListener('input',draw));
el.querySelector('[data-save]').onclick=()=>{if(!key(name.value))return;try{save(name.value,draft());status.textContent='Approved on this device.'}catch{status.textContent='Unable to save identity.'}};
el.querySelector('[data-reset]').onclick=()=>{try{reset(name.value);load();status.textContent='Identity reset.'}catch{status.textContent='Unable to reset identity.'}};load();
}});
}});
})();