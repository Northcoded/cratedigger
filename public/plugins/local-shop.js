(() => {
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  const filters = [
    ['all', 'All arrivals', () => true],
    ['want', 'Wantlist', x => x.want],
    ['familiar', 'For you', x => x.familiar && !x.own],
    ['own', 'Already owned', x => x.own],
    ['vinyl', 'Confirmed vinyl', x => x.format === 'vinyl'],
  ];

  function card(x) {
    const grades = x.grades || [];
    const tags = [x.want && 'Wantlist match', x.own && 'On your shelf',
      x.familiar && !x.own && !x.want && 'Familiar artist', x.reserve && 'Reservation',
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
    let active = 'all';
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
        const items = d.items.filter(x => ['vinyl','likely vinyl'].includes(x.format))
          .sort((a,b) => Number(b.want)-Number(a.want) || Number(b.familiar&&!b.own)-Number(a.familiar&&!a.own));
        const stamp = d.at ? new Date(d.at).toLocaleString(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) : '';
        el.innerHTML = `<section class="ls-hero"><div><small>Kingston, ON</small><h2>Something Else Records</h2>
          <p>${items.length} recent listings · Prices in CAD${stamp ? ' · ' + (d.stale ? 'Cached ' : 'Checked ') + E(stamp) : ''}</p></div>
          <button class="btn" data-crate="local">Flip through vinyl</button></section>
          <div class="ls-filters">${filters.map(([id,label,match]) => `<button data-ls-filter="${id}">${label} <b>${items.filter(match).length}</b></button>`).join('')}</div>
          <div class="ls-grid">${items.map(card).join('')}</div>
          <p class="muted ls-empty" hidden>No listings match this filter.</p>
          <p class="muted">Prices and availability can change. Check the shop listing before buying.</p>`;
        const cards = [...el.querySelectorAll('.ls-card')];
        const apply = () => {
          const match = filters.find(([id]) => id === active)[2];
          cards.forEach((n,i) => n.hidden = !match(items[i]));
          el.querySelector('.ls-empty').hidden = items.some(match);
          for (const b of el.querySelectorAll('[data-ls-filter]')) b.setAttribute('aria-pressed', String(b.dataset.lsFilter === active));
        };
        el.querySelector('.ls-filters').onclick = e => {
          const b = e.target.closest('[data-ls-filter]');
          if (b) { active = b.dataset.lsFilter; apply(); }
        };
        apply();
      } catch (e) {
        if (!el.querySelector('.ls-grid')) el.textContent = 'Could not load the shop. ' + e.message;
      } finally { el.loading = false; }
    }});
  }});
})();
