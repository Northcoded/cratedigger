/* Your year: Your year in music, from what you listened to. Moved out of artist.js (2026-12-25, "split the big files") so its code loads only when the page is
   first opened (server/lib/bundle.js PAGES). */
(() => {
  const E = window.CadenceKit.esc;
  const A = (u, t, cls = '') => `<a ${cls ? `class="${cls}" ` : ''}href="${E(u)}" target="_blank" rel="noopener">${t}</a>`;
  const day = ts => new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const year = d => d ? String(d).slice(0, 4) : '';
  Cadence.registerPlugin({
    id: 'year-page', name: 'Your year', version: '1.0.0', category: 'Music', color: '#db2777', tagline: 'Your year in music, from what you listened to.',
    setup(api) {
      // ---- Your year in music: from what you actually listened to (user, 2026-11-16) ----
      const YR = { d: null, y: null, at: 0 };
      const yrLoad = async y => { try { YR.d = await (await fetch('api/radar/year' + (y ? '?y=' + y : ''))).json(); } catch (e) { YR.d = { error: e.message }; } YR.at = Date.now(); if (api.ui.currentRoute() === 'view-year') api.ui.refresh(); };
      api.views.add({ id: 'year', group: 'music', order: 70, title: 'Your year', icon: '📅', subtitle: 'Your year in music, from what you listened to', render: el => {
        if (api.system().mode !== 'nas') { el.innerHTML = '<p class="muted">Your year in music needs the NAS.</p>'; return; }
        const d = YR.d;
        if (!d || Date.now() - YR.at > 10 * 60e3) { yrLoad(YR.y); if (!d) { el.innerHTML = '<div class="yr" aria-busy="true"><i class="sk sk-l" style="width:30%;height:22px"></i><div class="yr-tiles">' + '<i class="sk" style="height:76px"></i>'.repeat(4) + '</div></div>'; return; } }
        if (d.error) { el.innerHTML = `<p class="muted">Couldn't put it together: ${E(d.error)}</p>`; return; }
        const max = Math.max(1, ...d.months), mon = i => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' });
        const hrs = m => m >= 120 ? Math.round(m / 60) + ' hours' : m + ' minutes';
        el.innerHTML = `<div class="yr">
          <div class="yr-head"><h2>${d.year} in music</h2>${d.years.length > 1 ? `<select class="inp" id="yr-y">${d.years.map(y => `<option ${y === d.year ? 'selected' : ''}>${y}</option>`).join('')}</select>` : ''}</div>
          ${!d.songs ? '<p class="muted">Nothing yet. Every preview you play and every song you hear on a station adds to it.</p>' : `
          <div class="yr-tiles"><div><b>${E(hrs(d.minutes))}</b><span>listening</span></div><div><b>${d.artistsCount.toLocaleString()}</b><span>artists</span></div>
            <div><b>${d.live.toLocaleString()}</b><span>songs on the radio</span></div><div><b>${d.previews.toLocaleString()}</b><span>previews played</span></div>
            ${d.follows ? `<div><b>${d.follows}</b><span>artists followed</span></div>` : ''}${d.saved ? `<div><b>${d.saved}</b><span>saved to Want to hear</span></div>` : ''}</div>
          <div class="yr-grid">
            <section><h3>Who you listened to most</h3><ol class="yr-l">${d.artists.map(a => `<li>${window.CadencePreview.buttons(a.artist, null, 'artist', 'Your year')}<div><a class="ar-link" href="#view-artist" data-artist="${E(a.artist)}"><b>${E(a.artist)}</b></a><span class="muted">${E(hrs(a.minutes))}${a.songs.length ? ' · ' + E(a.songs.join(', ')) : ''}</span></div></li>`).join('')}</ol></section>
            <section><h3>Month by month</h3><div class="yr-m">${d.months.map((m, i) => `<div title="${E(hrs(m))}"><i style="height:${Math.round(m / max * 100)}%"></i><span>${E(mon(i))}</span></div>`).join('')}</div>
              ${d.genres.length ? `<h3>Your sound</h3><div class="ap-tags">${d.genres.map(g => `<span>${E(g)}</span>`).join('')}</div>` : ''}
              ${d.stations.length ? `<h3>Your stations</h3><ul class="yr-s">${d.stations.map(x => `<li><span>${E(x.station)}</span><span class="muted">${E(hrs(x.minutes))}</span></li>`).join('')}</ul>` : ''}
              ${d.early.length ? `<h3>${api.ui.icon('trophy')}Found early</h3><ul class="yr-s">${d.early.map(x => `<li><span><a class="ar-link" href="#view-artist" data-artist="${E(x.artist)}">${E(x.artist)}</a></span><span class="muted">${x.days} days before ${E(x.what)}</span></li>`).join('')}</ul>` : ''}</section>
          </div>`}</div>`;
        const ys = el.querySelector('#yr-y'); if (ys) ys.onchange = () => { YR.y = +ys.value; YR.d = null; yrLoad(YR.y); };
      } });
    }
  });
})();
