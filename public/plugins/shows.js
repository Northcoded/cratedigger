/* Shows: Concerts near home, by artists you care about first. Moved out of artist.js (2026-12-25, "split the big files") so its code loads only when the page is
   first opened (server/lib/bundle.js PAGES). */
(() => {
  const E = window.CadenceKit.esc;
  const A = (u, t, cls = '') => `<a ${cls ? `class="${cls}" ` : ''}href="${E(u)}" target="_blank" rel="noopener">${t}</a>`;
  const day = ts => new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const year = d => d ? String(d).slice(0, 4) : '';
  Cadence.registerPlugin({
    id: 'shows-page', name: 'Shows', version: '1.0.0', category: 'Music', color: '#db2777', tagline: 'Concerts near home, by artists you care about first.',
    setup(api) {
      // Shows: concerts near home, the ones by artists you care about first (NAS: api/radar/shows)
      const SH = { d: null, at: 0, busy: false };
      const shLoad = async (extra = {}) => { SH.busy = true;
        let recent = []; try { recent = JSON.parse(localStorage.getItem('cadence.recentArtists') || '[]'); } catch (e) {}
        try { const r = await fetch('api/radar/shows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recent, ...extra }) }); SH.d = await r.json(); if (!r.ok) SH.d = { error: SH.d.error || 'HTTP ' + r.status }; }
        catch (e) { SH.d = { error: e.message }; }
        SH.busy = false; SH.at = Date.now(); if (api.ui.currentRoute() === 'view-shows') api.ui.refresh(); };
      const dateLabel = (d, t) => { if (!d) return 'Date to be announced'; const x = new Date(d + 'T' + (t || '12:00') + ':00');
        return x.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: x.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) + (t ? ' · ' + x.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''); };
      const showRow = (e, full) => `<li><span class="sh-d">${E(dateLabel(e.date, e.time))}</span>${full && e.match ? window.CadencePreview.buttons(e.match.name, null, 'artist', 'Shows') : ''}<div>
          <span class="sh-a">${e.artists.map((a, i) => `<a class="ar-link" href="#view-artist" data-artist="${E(a)}">${i ? E(a) : `<b>${E(a)}</b>`}</a>`).join(', ')}${e.title && e.title !== e.artists.join(', ') ? ` <span class="muted">· ${E(e.title.split(': ')[0])}</span>` : ''}</span>
          <span class="muted">${E([e.venue, e.city, e.km != null ? e.km + ' km away' : null, e.price].filter(Boolean).join(' · '))}${e.url ? ` · <a href="${E(e.url)}" target="_blank" rel="noopener">${api.ui.logo(e.url, { size: 12 })}Details</a>` : ''}</span>
          ${e.note ? `<span class="muted sh-note">${E(e.note)}</span>` : ''}
          ${(e.heard || []).map(h => `<span class="sh-heard">${api.ui.icon('message-square-quote')}${e.artists.length > 1 ? `${E(h.artist)}: ` : ''}${E(h.where.join(' · '))}</span>`).join('')}
          ${full && e.match ? `<span class="sh-why">${E(e.match.why)}</span>` : ''}</div></li>`;
      api.views.add({ id: 'shows', group: 'music', order: 45, title: 'Shows', icon: '🗓', subtitle: 'Concerts near home, by artists you care about first', render: el => {
        const d = SH.d;
        if (!d || Date.now() - SH.at > 10 * 60e3) { if (!SH.busy) shLoad(); if (!d) { el.innerHTML = '<p class="muted">Looking for shows… (the first look can take a minute)</p>'; return; } }
        if (d.error) { el.innerHTML = `<p class="muted">Couldn't check for shows: ${E(d.error)}</p>`; return; }
        const c = d.cfg, k = d.keys;
        const dist = [[50, '50 km'], [100, '100 km: Kingston, Belleville, Gananoque'], [200, '200 km: adds Ottawa and Peterborough'], [300, '300 km: adds Toronto and Montreal']];
        const noKey = d.note === 'needs a key';
        const setup = `<details class="sh-set" ${noKey ? 'open' : ''}><summary>Where the shows come from</summary>
          <p class="muted">Kingston Live needs nothing. The other two are free, each with its own key in the NAS <code>.env</code> (the NAS picks up a changed .env on its next update check):</p>
          <ul><li>${k.kingstonlive ? api.ui.icon('circle-check') : api.ui.icon('circle')}<div><b>${api.ui.logo('kingstonlive.ca')}Kingston Live</b>: the volunteer-run listings for Kingston${k.kingstonlive ? ' (used when Kingston is inside your circle)' : ' (turned off with KINGSTONLIVE=0)'}</div></li><li>${k.ticketmaster ? api.ui.icon('circle-check') : api.ui.icon('circle')}<div><b>${api.ui.logo('ticketmaster.ca')}Ticketmaster</b>: every concert near you. Sign up at <a href="https://developer.ticketmaster.com" target="_blank" rel="noopener">developer.ticketmaster.com</a>, open My Apps, copy the Consumer Key, and add <code>TICKETMASTER_API_KEY=…</code></div></li>
            <li>${k.bandsintown ? api.ui.icon('circle-check') : api.ui.icon('circle')}<div><b>${api.ui.logo('bandsintown.com')}Bandsintown</b>: tour dates for the artists you care about, including smaller venues. Bandsintown gives app IDs on request; add <code>BANDSINTOWN_APP_ID=…</code></div></li></ul><div class="sh-vp"><b>Venue pages</b>
            <p class="muted">A venue's own events page, for places Kingston Live and Ticketmaster miss. Ollama (or Claude) reads the page and lists its shows, only as the page writes them; it reads it again when the page changes. Needs Ollama or Claude in Settings → Connections.</p>
            ${(d.venueStatus || []).length ? `<ul class="sh-vpl">${d.venueStatus.map((v, i) => `<li><div><b>${E(v.name)}</b> <a class="muted" href="${E(v.url)}" target="_blank" rel="noopener">${E(v.url.replace(/^https?:\/\//, '').slice(0, 60))}</a>
              <div class="muted">${v.error ? "Couldn't read it last time: " + E(v.error) : v.at ? `${v.shows} show${v.shows === 1 ? '' : 's'} · read ${E(new Date(v.at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }))}` : 'Not read yet'}</div></div>
              <button class="btn sm ghost" data-vpdel="${i}">Remove</button></li>`).join('')}</ul>` : ''}
            <form class="sh-vpadd"><input class="inp" name="n" placeholder="Venue name" maxlength="80" required><input class="inp" name="u" type="url" placeholder="Its events page, https://…" required><button class="btn">Add</button></form></div></details>`;
        el.innerHTML = `<div class="sg sh">
          <section class="music-hero live-hero"><small>Live music · ${E(c.place)}</small><h2>Go hear something.</h2><p>Find a night out, discover a local artist, or catch someone you already love.</p><div class="live-counts"><b>${d.matches.length} personal matches</b><span>${(d.local||[]).length} local listings</span></div></section>
          <div class="sh-bar"><label>Around ${E(c.place)}, within <select class="inp" id="sh-km">${dist.map(([v, l]) => `<option value="${v}" ${c.radiusKm === v ? 'selected' : ''}>${l}</option>`).join('')}${dist.some(x => x[0] === c.radiusKm) ? '' : `<option selected value="${c.radiusKm}">${c.radiusKm} km</option>`}</select></label>
            ${!noKey ? `<button class="linkish" id="sh-again">${api.ui.icon('refresh-cw')}Check again</button>` : ''}</div>
          ${noKey ? '<p>Shows need Kingston inside your circle, or a free key from Ticketmaster or Bandsintown. Here\'s how:</p>' + setup : `
          ${(d.errors || []).map(x => `<p class="muted" title="${E(x)}">${E(x.split(':')[0])} couldn't be reached just now. It'll try again on the next check.</p>`).join('')}
          <h3>By artists you care about</h3>
          ${d.matches.length ? `<ul class="sh-l">${d.matches.map(e => showRow(e, true)).join('')}</ul>` : '<p class="muted">No matches from your lists right now. Explore the local listings below and discover someone new.</p>'}
          ${(d.local || []).length ? `<h3>${api.ui.logo('kingstonlive.ca')}Kingston Live</h3><ul class="sh-l sh-kl">${d.local.map(e => showRow(e, false)).join('')}</ul>` : ''}
          ${(d.venues || []).length ? `<h3>From venue pages</h3><ul class="sh-l sh-kl">${d.venues.map(e => showRow(e, false)).join('')}</ul>` : ''}
          ${(() => { if (!SH.local) { SH.local = 'busy'; fetch('api/radio/artist-extra/local').then(r => r.json()).then(v => { SH.local = v; }, () => { SH.local = { none: true }; }).then(() => { if (api.ui.currentRoute() === 'view-shows') api.ui.refresh(); }); }
            const L = SH.local; if (!L || L === 'busy' || L.off || L.none || L.error || !(L.shows || []).length) return '';
            return `<h3>${api.ui.logo('setlist.fm')}Lately in ${E(L.city)}</h3><p class="muted">Shows people have logged on setlist.fm, newest first.</p><ul class="ap-list">${L.shows.slice(0, 15).map(x => `<li><span class="ap-src">${E(x.date ? new Date(x.date + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : '')}</span><div><a href="#" data-artist="${E(x.artist)}">${E(x.artist)}</a><span class="muted">${E(x.venue || '')} · <a href="${E(x.url)}" target="_blank" rel="noopener">setlist</a></span></div></li>`).join('')}</ul>`; })()}
          ${d.nearby.length ? `<details class="sh-more"><summary>Everything else nearby (${d.nearby.length})</summary><ul class="sh-l">${d.nearby.map(e => showRow(e, false)).join('')}</ul></details>` : ''}
          ${setup}`}</div>`;
        const km = el.querySelector('#sh-km'); if (km) km.onchange = () => { SH.d = null; api.ui.refresh(); shLoad({ settings: { radiusKm: +km.value } }); };
        const ag = el.querySelector('#sh-again'); if (ag) ag.onclick = () => { api.ui.toast('Checking for shows'); shLoad({ refresh: true }); };
        const vps = () => (d.venueStatus || []).map(v => ({ name: v.name, url: v.url }));
        const vf = el.querySelector('.sh-vpadd'); if (vf) vf.onsubmit = e => { e.preventDefault(); const n = vf.n.value.trim(), u = vf.u.value.trim(); if (!n || !/^https?:\/\//i.test(u)) return;
          api.ui.toast('Added. Reading the page now'); shLoad({ settings: { venues: vps().concat([{ name: n, url: u }]) } }); setTimeout(() => shLoad({ refresh: true }), 60e3); };
        el.querySelectorAll('[data-vpdel]').forEach(b => b.onclick = () => { const l = vps(); l.splice(+b.dataset.vpdel, 1); shLoad({ settings: { venues: l } }); });
      } });
    }
  });
})();
