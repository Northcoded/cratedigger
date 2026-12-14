(() => {
 const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 Cadence.registerPlugin({id:'local-shop',name:'Local record shop',category:'Media',setup(api){
 api.views.add({id:'local-shop',group:'music',title:'Record shop',icon:'💿',render:async el=>{
 el.innerHTML='<p>Checking the latest shop listings…</p>';
 try{
 const r=await fetch('api/radar/local-shop');if(!r.ok)throw Error('Shop unavailable');const d=await r.json();if(d.error)throw Error(d.error);
 const items=d.items.filter(x=>x.format==='vinyl'||x.format==='likely vinyl').sort((a,b)=>Number(b.want)-Number(a.want));
 el.innerHTML='<section class="ls-hero"><small>YOUR LOCAL DIG</small><h2>Something Else Records</h2><p>New arrivals, wanted records and interesting pressings.</p><button class="btn" data-crate="local">Flip through vinyl</button></section><p class="muted">'+items.filter(x=>x.want).length+' wantlist matches · '+items.length+' recent listings'+(d.stale?' · Cached feed':'')+'</p><div class="ls-grid">'+items.map(x=>'<article>'+(x.cover?'<img loading="lazy" src="'+E(x.cover)+'" alt="">':'')+'<div><a href="#" data-artist="'+E(x.artist)+'">'+E(x.artist)+'</a><h3 data-peek="album" data-a="'+E(x.artist)+'" data-t="'+E(x.title)+'">'+E(x.title)+'</h3><p class="muted">'+E(x.raw)+'</p><small>'+E([x.want?'Wantlist match':'',x.own?'On your shelf':'',x.format==='likely vinyl'?'Format unverified':'Vinyl',x.reserve?'Reservation listing':''].filter(Boolean).join(' · '))+'</small><p><a href="'+E(x.url)+'" target="_blank" rel="noopener">View shop listing ↗</a></p></div></article>').join('')+'</div><p class="muted">RSS listings are not live stock confirmation.</p>';
 }catch(e){el.textContent='Could not load the shop: '+e.message;}
 }});
 const css=document.createElement('style');css.textContent='.ls-hero{padding:36px;background:var(--accent-soft);border-radius:16px}.ls-hero h2{font-size:clamp(28px,4vw,48px);margin:10px 0}.ls-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px}.ls-grid article{display:flex;gap:14px;padding:14px;background:var(--panel);border-radius:12px}.ls-grid img{width:90px;height:90px;object-fit:cover;border-radius:5px}.ls-grid h3{margin:4px 0;cursor:help}.ls-grid p{font-size:12px}.ls-grid small{color:var(--accent)}';document.head.append(css);
 }});
})();