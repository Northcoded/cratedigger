(() => {
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  const amount=x=>x.price?Number(x.price.replace(/[^0-9.]/g,'')):Infinity;
  const filters = [
    ['budget','Used under $25',x=>x.kind==='used'&&amount(x)<=25],
    ['treasures','Used treasures',x=>x.kind==='used'&&['VG+','VG++','EX','NM','M'].includes(x.grades?.[0]?.grade)],
    ['gaps','Collection gaps',x=>x.collectionGap],
    ['kexp','KEXP meets Kingston',x=>x.kexpPlays>0],
    ['all', 'All vinyl', () => true],
    ['new','New vinyl',x=>x.kind==='new'],
    ['used','Used vinyl',x=>x.kind==='used'],
    ['recent','Just arrived',x=>x.change==='arrival'&&Date.now()-x.changedAt<7*864e5],
    ['drops','Price drops',x=>x.change==='price-drop'],
    ['want', 'Wantlist', x => x.want],
    ['familiar', 'Your local crate', x => x.recommendationScore>0 && !x.own],
    ['own', 'Already owned', x => x.own],
    ['vinyl', 'Confirmed vinyl', x => x.format === 'vinyl'],
  ];

  function exportCsv(items, snapshot, shortlist, scope) {
    const preferred = ['artist','title','price','kind','format','condition','grades','pressingYear','country','tags','url','cover','raw','want','own','collectionGap','kexpPlays','recommendationScore','recommendationReasons','change','changedAt'];
    const keys = [...new Set([...preferred, ...items.flatMap(x => Object.keys(x))])];
    const cell = value => {
      let v = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
      if (typeof value !== 'number' && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(v)) v = "'" + v;
      return '"' + v.replace(/"/g, '""') + '"';
    };
    const row = values => values.map(cell).join(',');
    const csv = [row([...keys,'export_currency','export_shortlisted','export_snapshot_at','export_inventory_at','export_stale','export_scope']), ...items.map(x => row([...keys.map(k => x[k]),'CAD',shortlist.has(x.url),snapshot.at ? new Date(snapshot.at).toISOString() : '',snapshot.inventoryAt ? new Date(snapshot.inventoryAt).toISOString() : '',!!snapshot.stale,scope]))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF',csv], {type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'something-else-records-' + scope + '-' + new Date().toISOString().slice(0,10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function card(x) {
    const grades = x.grades || [];
    const tags = [x.want && 'Wantlist match', x.own && 'On your shelf',
      x.familiar && !x.own && !x.want && 'Familiar artist', x.reserve && 'Reservation', ...(!x.own?(x.recommendationReasons||[]):[]),
      x.format === 'vinyl' ? 'Vinyl' : 'Format unverified',
      x.pressingYear && (x.pressingYear.length === 2 ? '’' : '') + x.pressingYear,
      x.country, ...(x.tags || []), !grades.length && x.condition].filter(Boolean);
    const peek = `data-peek="album" data-a="${E(x.artist)}" data-t="${E(x.title)}"`;
    return `<article class="ls-card">
      <div class="ls-info">
        <button class="ls-jacket" ${peek} aria-label="Explore ${E(x.title)}">${x.cover ? `<img loading="lazy" src="${E(x.cover)}" alt="" onerror="this.remove()">` : ''}</button>
        <div><a href="#view-artist" data-artist="${E(x.artist)}">${E(x.artist)}</a>
          <h3><button ${peek}>${E(x.title)}</button></h3>
          <div class="ls-tags">${tags.map(t => `<span>${E(t)}</span>`).join('')}</div>
        </div>
      </div>
      ${grades.length ? `<div class="ls-grades">${grades.map(({grade,note}, i) => `<div><span>${grades.length === 1 ? 'Grade' : i ? 'Sleeve' : 'Record'} <b>${E(grade)}</b></span>${note ? `<small>${E(note)}</small>` : ''}</div>`).join('')}</div>` : ''}
      <footer><strong>${E(x.price || 'Check shop')}</strong><a href="${E(x.url)}" target="_blank" rel="noopener">View listing ↗</a></footer>
    </article>`;
  }

  Cadence.registerPlugin({ id:'local-shop', name:'Local record shop', category:'Media', setup(api) {
    let active = 'all', query='', ceiling='', limit=60;
    const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
    const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
    let shortlist=new Set(read('music.shop.shortlist',[])), saved=read('music.shop.searches',[]);
    let newsBusy=false;
    const shopNews=async()=>{
      if(newsBusy||document.hidden)return;newsBusy=true;
      try{
        const response=await fetch('api/radar/local-shop');if(!response.ok)return;
        const d=await response.json();if(d.error||d.stale||!Array.isArray(d.items))return;
        const seen=read('music.shop.news',null), known=new Set(seen||[]);
        const items=new Map(d.items.map(x=>[x.url,x]));
        const events=(d.events||[]).filter(e=>['arrival','restock','price-drop'].includes(e.type));
        const key=e=>e.url+'|'+e.at+'|'+e.type;
        if(seen)for(const e of events.slice().reverse()){
          const x=items.get(e.url);if(known.has(key(e))||!x||x.own||x.recommendationScore<35||Date.now()-e.at>7*864e5)continue;
          api.notify({title:'Local vinyl · '+x.artist,body:x.title+' · '+(x.price||'Check shop')+' · '+e.type+' · '+(x.recommendationReasons||[]).join(' / '),route:'view-local-shop',cover:x.cover,quiet:true});
        }
        write('music.shop.news',[...new Set([...events.map(key),...(seen||[])])].slice(0,1000));
      }catch{}finally{newsBusy=false;}
    };
    setTimeout(shopNews,15000);setInterval(shopNews,15*60e3);
    api.views.add({ id:'local-shop', group:'music', title:'Record shop', keepMounted:true, render:async el => {
      if (el.loading || Date.now() - el.checkedAt < 60000) return;
      el.loading = true;
      if (!el.firstChild) el.textContent = 'Checking the latest shop listings…';
      try {
        const r = await fetch('api/radar/local-shop');
        if (!r.ok) throw Error('Shop unavailable');
        const d = await r.json();
        if (d.error) throw Error(d.error);
        if (!el.isConnected) return;
        el.checkedAt = Date.now();
        const items = d.items.filter(x => x.format==='vinyl')
          .sort((a,b) => Number(b.want)-Number(a.want) || (b.recommendationScore||0)-(a.recommendationScore||0));
        const stamp = d.at ? new Date(d.at).toLocaleString(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) : '';
        el.innerHTML = `<section class="ls-hero"><div><small>Kingston, ON</small><h2>Something Else Records</h2>
          <p>${items.length} vinyl listings · Prices in CAD · ${d.inventoryAt ? 'Full catalogue snapshot' : 'Recent arrivals feed — full catalogue not yet scanned'}${stamp ? ' · ' + (d.stale ? 'Cached ' : 'Checked ') + E(stamp) : ''}</p></div>
          <button class="btn" data-crate="local">Flip through vinyl</button></section>
          ${!d.inventoryAt ? `<p class="muted">New and used catalogue counts become available after the first successful inventory scan. Feed listings may have unknown condition.</p>` : ''}<details class="ls-scan" ${d.scan&&!d.inventoryAt?'open':''}><summary>Latest catalogue scan</summary><div data-ls-scan></div></details><div class="ls-filters">${filters.map(([id,label,match]) => `<button data-ls-filter="${id}">${label} <b>${items.filter(match).length}</b></button>`).join('')}</div>
          <div class="ls-controls"><input data-shop-search placeholder="Search artist, album, pressing or condition" aria-label="Search vinyl"><input data-shop-price type="number" min="0" placeholder="Max CAD" aria-label="Maximum price"><button class="btn" data-shop-export>Export CSV · all vinyl</button><button class="btn" data-shop-export-filtered>Export filtered CSV</button><button class="btn" data-shop-save>Save search</button><select data-shop-saved aria-label="Saved searches"><option value="">Saved searches</option></select><button class="btn" data-shop-shortlist>Shopping shortlist</button></div>
          <div class="ls-grid"></div><button class="btn" data-shop-more>Show more records</button>
          <details class="ls-review"><summary>Metadata review (${(d.metadataReview||[]).length})</summary>${(d.metadataReview||[]).map(x=>`<section data-review="${E(x.raw)}"><p>${E(x.raw)}</p><label>Artist <input data-review-artist value="${E(x.suggestion?.artist||'')}"></label><label>Album <input data-review-title value="${E(x.suggestion?.title||'')}"></label><button class="btn" data-review-action="approve">Approve</button><button class="btn" data-review-action="reject">Reject</button><button class="btn" data-review-action="retry">Retry</button><small role="status"></small></section>`).join('')||'<p>No pending suggestions.</p>'}</details><details class="ls-history"><summary>Inventory changes</summary>${(d.events||[]).slice(0,50).map(x=>`<p>${E(x.type)} · ${E(x.artist)} — ${E(x.title)} ${E(x.from||'')} ${x.to?'→ '+E(x.to):''} · ${new Date(x.at).toLocaleDateString()}</p>`).join('')}</details>
          <style>.ls-card .ls-info{display:grid;grid-template-columns:minmax(100px,42%) minmax(0,1fr);gap:14px;align-items:start}.ls-card .ls-jacket{width:100%;height:auto;aspect-ratio:1;border-radius:2px}.ls-card .ls-jacket img{width:100%;height:100%;object-fit:contain}.ls-card footer{margin-top:auto}.ls-scan{margin:12px 0;padding:12px;border:1px solid var(--line)}.ls-scan-records{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}.ls-scan-records>div{display:flex;align-items:center;gap:10px;padding:6px;background:var(--panel)}.ls-scan-records img{width:42px;height:42px;object-fit:cover}.ls-scan-records small{margin-left:auto}.ls-controls{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}.ls-controls input,.ls-controls select{padding:10px;border:1px solid var(--line);background:var(--panel);color:var(--text);border-radius:6px}.ls-controls input:first-child{flex:1;min-width:200px}.ls-history{margin:24px 0}.ls-card [data-short]{margin:8px 0}</style>
          <p class="muted ls-empty" hidden>No listings match this filter.</p>
          <p class="muted">Prices and availability can change. Check the shop listing before buying.</p>`;
        el.querySelector('.ls-review').onclick=async e=>{const b=e.target.closest('[data-review-action]');if(!b)return;const row=b.closest('[data-review]'),status=row.querySelector('[role=status]');b.disabled=true;try{const r=await fetch('api/radar/local-shop/metadata',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({raw:row.dataset.review,action:b.dataset.reviewAction,artist:row.querySelector('[data-review-artist]').value,title:row.querySelector('[data-review-title]').value})});const result=await r.json();if(!r.ok)throw Error(result.error||'Review failed');row.textContent='Saved. Refresh the shop to see updated metadata.';el.checkedAt=0;}catch(err){status.textContent=err.message;b.disabled=false;}};
        const scanSlot=el.querySelector('[data-ls-scan]');
        const showScan=scan=>{if(!scanSlot)return;scanSlot.innerHTML=scan?'<p>'+E(scan.what)+' · '+Number(scan.count)+' records · '+E(new Date(scan.at).toLocaleTimeString())+'</p><div class="ls-scan-records">'+(scan.recent||[]).map(x=>'<div>'+ (x.cover?'<img loading="lazy" src="'+E(x.cover)+'" alt="">':'')+'<span><b>'+E(x.artist)+'</b><br>'+E(x.title)+'</span><small>'+E(x.price||'')+'</small></div>').join('')+'</div>':'<p>No scan progress yet.</p>';};
        showScan(d.scan);
        clearInterval(el.scanTimer);
        let scanBusy=false;
        el.scanTimer=setInterval(async()=>{if(!el.isConnected||location.hash!=='#view-local-shop'){clearInterval(el.scanTimer);return;}if(document.hidden||scanBusy||!el.querySelector('.ls-scan[open]'))return;scanBusy=true;try{const r=await fetch('api/radar/local-shop');if(r.ok)showScan((await r.json()).scan);}catch{}finally{scanBusy=false;}},5000);
        const search=el.querySelector('[data-shop-search]'), price=el.querySelector('[data-shop-price]'), grid=el.querySelector('.ls-grid'), select=el.querySelector('[data-shop-saved]');
        search.value=query;price.value=ceiling;
        let shortOnly=false;
        const fillSaved=()=>{select.innerHTML='<option value="">Saved searches</option>'+saved.map((x,i)=>'<option value="'+i+'">'+E(x.query||'All vinyl')+' · '+E(x.ceiling||'Any price')+'</option>').join('')};
        fillSaved();
        const filtered=()=>{
          const match=filters.find(([id])=>id===active)[2];
          return items.filter(x=>match(x)&&(!shortOnly||shortlist.has(x.url))&&(!query||[x.artist,x.title,x.raw,x.country,x.condition].join(' ').toLowerCase().includes(query.toLowerCase()))&&(!ceiling||(x.price&&Number(x.price.replace(/[^0-9.]/g,''))<=Number(ceiling))));
        };
        const apply=()=>{
          const found=filtered();
          el.querySelector('[data-shop-export-filtered]').textContent='Export filtered CSV ('+found.length+')';
          grid.innerHTML=found.slice(0,limit).map(x=>card(x).replace('</article>','<button class="btn sm" data-short="'+E(x.url)+'">'+(shortlist.has(x.url)?'Remove from shortlist':'Add to shortlist')+'</button></article>')).join('');
          el.querySelector('.ls-empty').hidden=!!found.length;
          el.querySelector('[data-shop-more]').hidden=found.length<=limit;
          el.querySelector('[data-shop-shortlist]').textContent=(shortOnly?'Show all vinyl · ':'Shopping shortlist ')+'('+shortlist.size+') · C$'+items.filter(x=>shortlist.has(x.url)&&Number.isFinite(amount(x))).reduce((n,x)=>n+amount(x),0).toFixed(2);
          for(const b of el.querySelectorAll('[data-ls-filter]'))b.setAttribute('aria-pressed',String(b.dataset.lsFilter===active));
        };
        el.querySelector('[data-shop-export]').onclick=()=>exportCsv(items,d,shortlist,'all');
        el.querySelector('[data-shop-export-filtered]').onclick=()=>exportCsv(filtered(),d,shortlist,'filtered');
        search.oninput=()=>{query=search.value;limit=60;apply()};
        price.oninput=()=>{ceiling=price.value;limit=60;apply()};
        el.querySelector('[data-shop-more]').onclick=()=>{limit+=60;apply()};
        el.querySelector('[data-shop-shortlist]').onclick=()=>{shortOnly=!shortOnly;if(shortOnly){active='all';query=search.value='';ceiling=price.value='';limit=60;}apply()};
        el.querySelector('[data-shop-save]').onclick=()=>{saved.push({query,ceiling,active});saved=saved.slice(-30);write('music.shop.searches',saved);fillSaved()};
        select.onchange=()=>{if(select.value==='')return;const x=saved[Number(select.value)];query=search.value=x.query;ceiling=price.value=x.ceiling;active=x.active;apply()};
        grid.onclick=e=>{const b=e.target.closest('[data-short]');if(!b)return;const u=b.dataset.short;shortlist.has(u)?shortlist.delete(u):shortlist.add(u);write('music.shop.shortlist',[...shortlist]);apply()};
        el.querySelector('.ls-filters').onclick=e=>{const b=e.target.closest('[data-ls-filter]');if(b){active=b.dataset.lsFilter;limit=60;apply()}};
        apply();
      } catch (e) {
        if (!el.querySelector('.ls-grid')) el.textContent = 'Could not load the shop. ' + e.message;
      } finally { el.loading = false; }
    }});
  }});
})();
