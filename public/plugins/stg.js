/* Said the Gramophone: Sean's favourite songs and albums of every year since 2005, read from the blog. Moved out of artist.js (2026-12-25, "split the big files") so its code loads only when the page is
   first opened (server/lib/bundle.js PAGES). */
(() => {
  const E = window.CadenceKit.esc;
  const A = (u, t, cls = '') => `<a ${cls ? `class="${cls}" ` : ''}href="${E(u)}" target="_blank" rel="noopener">${t}</a>`;
  const day = ts => new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const year = d => d ? String(d).slice(0, 4) : '';
  Cadence.registerPlugin({
    id: 'stg-page', name: 'Said the Gramophone', version: '1.0.0', category: 'Music', color: '#db2777', tagline: "Sean's favourite songs and albums of every year, from Said the Gramophone.",
    setup(api) {
      // Said the Gramophone: Sean's 100 favourite songs and favourite albums of every year since 2005, read from the blog
      const SG = { d: null, year: null, tab: 'artists', at: 0 };
      // the last copy on this device first (2026-11-19), then the NAS's
      const sgLoad = async (year) => { let sync = true, changed = false;
        const job = api.cached('api/radar/stg' + (year ? '?year=' + year : ''), v => { SG.d = v; SG.at = Date.now(); if (!sync) changed = true; });
        sync = false;
        try { await job; } catch (e) { SG.d = SG.d || { err: true }; changed = true; }
        if (changed && api.ui.currentRoute() === 'view-stg') api.ui.refresh();
        if (SG.d && SG.d.status && SG.d.status.running) setTimeout(() => api.ui.currentRoute() === 'view-stg' && sgLoad(SG.year), 8000); };
      api.views.add({ id: 'stg', group: 'music', order: 50, site: 'saidthegramophone.com', title: 'Said the Gramophone', icon: '🎼', subtitle: 'Best songs and albums of every year, from the blog', render: el => {
        if (!SG.d || Date.now() - SG.at > 60e3) sgLoad(SG.year);
        const d = SG.d;
        if (!d) { el.innerHTML = api.ui.skeleton(4); return; }
        if (d.err) { el.innerHTML = '<p class="muted">The NAS didn\'t answer. Try again in a moment.</p>'; return; }
        const st = d.status, errs = Object.entries(st.errors || {});
        const head = `<p class="muted">${st.years.length ? `${st.years.length} years, ${st.songs.toLocaleString()} songs and ${st.albums} albums of the year` : 'Nothing read yet'}${st.running ? ' · reading the archive now, a page every few seconds…' : ''}
          ${!st.running ? ` · <button class="linkish" id="sg-again">Look again</button>` : ''}</p>
          ${!d.on && !st.years.length ? '<p class="muted">Reading the archive is switched off on this NAS (STG=0).</p>' : ''}
          ${errs.length ? `<details class="sg-err"><summary>${errs.length} year${errs.length === 1 ? '' : 's'} didn't read</summary><ul>${errs.map(([y, m]) => `<li>${y}: ${E(m)}</li>`).join('')}</ul></details>` : ''}`;
        const tabs = `<div class="sg-tabs"><button class="sg-c${SG.tab === 'artists' ? ' on' : ''}" data-sgt="artists">Most-loved artists</button>${d.years.map(y => `<button class="sg-c${SG.tab === 'year' && d.year === y ? ' on' : ''}" data-sgy="${y}">${y}</button>`).join('')}</div>`;
        let body = '';
        if (SG.tab === 'artists') {
          body = d.artists.length ? `<p class="muted">Artists who keep coming back: how many years they made his lists (songs or albums), and their best spot.</p>
            <ul class="sg-l">${d.artists.map(a => `<li><span class="sg-n">${a.n}</span>${window.CadencePreview.buttons(a.artist, (a.songs[0] || {}).title, null, 'Said the Gramophone')}<div><a class="ar-link" href="#view-artist" data-artist="${E(a.artist)}"><b>${E(a.artist)}</b></a>
              <span class="muted">${a.years.join(', ')}${a.best ? ` · best #${a.best}` : ''}${a.albums.length ? ` · ${a.albums.length} album${a.albums.length === 1 ? '' : 's'} of the year` : ''}</span></div></li>`).join('')}</ul>` : '<p class="muted">Once a few years are read, the artists he loves year after year show up here.</p>';
        } else if (d.list) {
          const L = d.list;
          body = `<p class="muted"><a href="${E(L.url)}" target="_blank" rel="noopener">Read the ${d.year} post</a> · <button class="linkish" id="sg-all">${api.ui.icon('play')}Play previews in order</button></p>
            ${L.albums.length ? `<h3>Favourite albums of ${d.year}</h3><ul class="sg-l">${L.albums.map(a => `<li>${window.CadencePreview.buttons(a.artist, a.title, 'album', 'Said the Gramophone ' + d.year)}<div><a class="ar-link" href="#view-artist" data-artist="${E(a.artist)}"><b>${E(a.artist)}</b></a> — ${E(a.title)}</div></li>`).join('')}</ul>` : ''}
            <h3>Best songs of ${d.year}</h3><ol class="sg-l sg-songs">${L.songs.map(x => `<li><span class="sg-n">${x.rank}</span>${window.CadencePreview.buttons(x.artist, x.title, 'song', 'Said the Gramophone ' + d.year)}<div><a class="ar-link" href="#view-artist" data-artist="${E(x.artist)}"><b>${E(x.artist)}</b></a> — ${E(x.title)}</div></li>`).join('')}</ol>`;
        }
        el.innerHTML = `<div class="sg">${head}${tabs}${body}</div>`;
        el.querySelectorAll('[data-sgy]').forEach(b => b.onclick = () => { SG.tab = 'year'; SG.year = +b.dataset.sgy; SG.at = 0; sgLoad(SG.year); });
        el.querySelectorAll('[data-sgt]').forEach(b => b.onclick = () => { SG.tab = 'artists'; api.ui.refresh(); });
        const again = el.querySelector('#sg-again'); if (again) again.onclick = async () => { await fetch('api/radar/stg', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: 'missing' }) }); api.ui.toast('Looking through the archive again'); setTimeout(() => sgLoad(SG.year), 1500); };
        const all = el.querySelector('#sg-all'); if (all) all.onclick = () => window.CadencePreview.playAll(d.list.songs.map(x => ({ artist: x.artist, title: x.title })));
      } });
    }
  });
})();
