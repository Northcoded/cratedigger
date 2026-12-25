/* Friday mix: A new set of previews every Friday. Moved out of artist.js (2026-12-25, "split the big files") so its code loads only when the page is
   first opened (server/lib/bundle.js PAGES). */
(() => {
  const E = window.CadenceKit.esc;
  const A = (u, t, cls = '') => `<a ${cls ? `class="${cls}" ` : ''}href="${E(u)}" target="_blank" rel="noopener">${t}</a>`;
  const day = ts => new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const year = d => d ? String(d).slice(0, 4) : '';
  const DG = window.CadenceDiscogs;   // Discogs helpers (artist.js)
  Cadence.registerPlugin({
    id: 'mix-page', name: 'Friday mix', version: '1.0.0', category: 'Music', color: '#db2777', tagline: 'A new set of previews every Friday.',
    setup(api) {
      // ---- Friday mix: a new set of previews every Friday (user, 2026-11-16) ----
      const MX = { d: null, at: 0, week: null };
      const mxLoad = async (opts = {}) => {
        try { MX.d = opts.again ? await (await fetch('api/radar/mix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ again: true }) })).json()
          : await (await fetch('api/radar/mix' + (opts.week ? '?week=' + encodeURIComponent(opts.week) : ''))).json(); } catch (e) { MX.d = { error: e.message }; }
        if (!opts.week && MX.d && MX.d.weeks) MX.weeks = MX.d.weeks;
        MX.at = Date.now(); if (api.ui.currentRoute() === 'view-mix') api.ui.refresh();
      };
      const bcUrl = a => 'https://bandcamp.com/search?q=' + encodeURIComponent(a) + '&item_type=b';
      const GROUPS = [['foryou', 'For you'], ['follow', 'New from people you follow'], ['rising', 'Climbing fast'], ['wild', 'Wildcards']];
      api.views.add({ id: 'mix', group: 'music', order: 12, title: 'Friday mix', icon: '💿', subtitle: 'A new set of previews every Friday, picked for you', render: el => {
        if (api.system().mode !== 'nas') { el.innerHTML = '<p class="muted">The Friday mix needs the NAS.</p>'; return; }
        const d = MX.d;
        if (!d || (!MX.week && Date.now() - MX.at > 10 * 60e3)) { if (!d) { el.innerHTML = '<p class="muted">Putting this week\'s mix together…</p>'; mxLoad(); return; } mxLoad(); }
        if (d.error) { el.innerHTML = `<p class="muted">Couldn't make the mix: ${E(d.error)}</p>`; return; }
        const day = w => new Date(w + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
        const items = d.items || [];
        el.innerHTML = `<div class="mx">
          <div class="mx-head"><div><h2>Week of ${E(day(d.week))}</h2><p class="muted">${items.length} picks: for you, new from people you follow, climbing fast, and a few wildcards</p></div>
            <div class="mx-act">${items.length ? `<button class="btn primary" id="mx-all">${api.ui.icon('play')}Play all</button><button class="btn" id="mx-save">${api.ui.icon('bookmark-plus')}Save all to Want to hear</button>` : ''}
              ${!MX.week ? `<button class="btn ghost" id="mx-again">${api.ui.icon('refresh-cw')}Make a new one</button>` : ''}
              ${(MX.weeks || []).length > 1 ? `<select class="inp" id="mx-week">${MX.weeks.map(w => `<option value="${E(w)}" ${w === d.week ? 'selected' : ''}>${E(day(w))}</option>`).join('')}</select>` : ''}</div></div>
          ${items.length ? GROUPS.map(([g, label]) => { const l = items.filter(x => x.group === g); return l.length ? `<h3>${label}</h3><ol class="mx-l">${l.map(x => `<li>${window.CadencePreview.buttons(x.artist, x.title, x.type, 'Friday mix')}
              <div class="mx-t"><span><a class="ar-link" href="#view-artist" data-artist="${E(x.artist)}"><b>${E(x.artist)}</b></a>${x.title ? ' — ' + (['album','song'].includes(x.type) ? `<span data-peek="${E(x.type)}" data-a="${E(x.artist)}" data-t="${E(x.title)}">${E(x.title)}</span>` : E(x.title)) : ''}${DG.chip(x.artist, x.title)}</span><span class="muted">${E(x.why)}</span></div>
              <a class="mx-bc" href="${E(bcUrl(x.artist))}" target="_blank" rel="noopener" title="Find ${E(x.artist)} on Bandcamp">${api.ui.logo('bandcamp.com', { size: 14 })}Bandcamp</a></li>`).join('')}</ol>` : ''; }).join('')
            : '<p class="muted">Nothing to put in it yet. Follow a few artists or let Music Radar run a couple of scans.</p>'}</div>`;
        const all = el.querySelector('#mx-all'); if (all) all.onclick = () => window.CadencePreview.playAll(items.map(x => ({ artist: x.artist, title: x.title })));
        const sv = el.querySelector('#mx-save'); if (sv) sv.onclick = async () => { for (const x of items) if (!window.CadencePreview.want.has(x.artist, x.title)) await window.CadencePreview.want.add({ artist: x.artist, title: x.title, type: x.type, from: 'Friday mix' }); api.ui.toast(`Saved ${items.length} to Want to hear`); api.ui.refresh(); };
        const ag = el.querySelector('#mx-again'); if (ag) ag.onclick = () => { api.ui.toast('Making a new mix'); mxLoad({ again: true }); };
        const wk = el.querySelector('#mx-week'); if (wk) wk.onchange = () => { const w = wk.value; MX.week = w === MX.weeks[0] ? null : w; MX.d = null; mxLoad(MX.week ? { week: w } : {}); };
      } });
    }
  });
})();
