/* Reissue Watch: a separate crate for label-documented reissues, not extra votes in Radar. */
(() => {
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const approved = u => /^https:\/\/(?:numerogroup\.com|lightintheattic\.net)\/(?:products|collections)\/[a-z0-9-]+$/.test(u || '') ? u : '';
  const day = v => v ? new Date(String(v).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
  const when = t => t ? new Date(t).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  Cadence.registerPlugin({
    id: 'reissue-watch', name: 'Reissue Watch', version: '1.0.0', category: 'Music', color: '#b58054',
    icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M7 12a5 5 0 0 1 5-5m5 5a5 5 0 0 1-5 5"/>',
    tagline: 'Records coming back around, straight from the labels.',
    setup(api) {
      const S = { data: null, busy: false, loading: false, note: '', limit: 36, label: '', loadedAt: 0 };
      const route = () => api.ui.currentRoute() === 'view-reissue-watch';
      const redraw = () => { if (route()) api.ui.refresh(); };
      const get = async () => {
        const res = await fetch('api/radar/reissues', { cache: 'no-store' });
        if (!res.ok) throw Error("Couldn't load the label shelf.");
        return res.json();
      };
      const load = async () => {
        if (S.loading) return;
        S.loading = true; S.loadedAt = Date.now();
        try { S.data = await get(); }
        catch (e) { S.note = e.message; S.data ||= { rows: [], labels: [] }; }
        finally { S.loading = false; redraw(); }
      };
      const signature = () => JSON.stringify((S.data?.labels || []).map(s => [s.id, s.checkedAt]));
      const check = async () => {
        if (S.busy) return;
        S.busy = true; S.note = 'Starting a label check…'; redraw();
        const before = signature();
        try {
          const res = await fetch('api/radar/reissues', { method: 'POST' });
          if (!res.ok) throw Error("Couldn't start the label check.");
          S.note = 'Checking both labels in Background work.'; redraw();
          let tries = 0;
          const poll = async () => {
            try { S.data = await get(); S.loadedAt = Date.now(); } catch {}
            if (signature() !== before) { S.note = 'Label check finished.'; S.busy = false; redraw(); return; }
            if (++tries >= 14) { S.note = 'Still waiting. You can check progress in Background work.'; S.busy = false; redraw(); return; }
            if (!route()) { S.busy = false; return; }
            setTimeout(poll, 4000);
          };
          setTimeout(poll, 2000);
        } catch (e) { S.note = e.message; S.busy = false; redraw(); }
      };
      const link = (u, name) => approved(u) ? '<a href="' + E(u) + '" target="_blank" rel="noopener noreferrer">' + E(name) + '</a>' : E(name);
      const row = (r, label) => `<li class="rei-row"><div><b>${E(r.title)}</b><div class="muted">${r.artist ? E(r.artist) : 'Artist not confirmed'}</div>
        <p class="rei-dates"><span>Original: ${r.originalYear ? E(r.originalYear) : 'year not confirmed'}</span><span>Reissue: ${r.editionDate ? E(day(r.editionDate)) : r.editionYear ? E(r.editionYear) : 'date not confirmed'}</span></p>
        <div>${link(r.sourceUrl, 'View at ' + label)}</div></div>
        ${r.artist && window.CadenceRow ? window.CadenceRow(r.artist, r.title, 'album', 'Reissue Watch') : ''}</li>`;
      api.views.add({ id: 'reissue-watch', group: 'music', order: 58, title: 'Reissue Watch', icon: 'disc-3',
        subtitle: 'Earlier records, newly pressed or reissued on vinyl.', render(el) {
          if (!S.data) { el.innerHTML = '<p class="muted">Loading Reissue Watch…</p>'; void load(); return; }
          if (!S.busy && Date.now() - S.loadedAt > 60000) void load();
          const { labels, rows } = S.data;
          const names = Object.fromEntries(labels.map(s => [s.id, s.name]));
          const filtered = rows.filter(r => !S.label || r.source === S.label);
          el.innerHTML = `<section class="rei-watch">
            <p class="muted">Vinyl reissues from Numero Group and Light in the Attic. Dates are shown only when the label identifies them. New stock, first releases, and general Radar votes stay out of this shelf.</p>
            <div class="rei-controls"><label>Label <select class="inp" aria-label="Label" data-rei-label><option value="">Both labels</option>${labels.map(s => '<option value="' + E(s.id) + '">' + E(s.name) + '</option>').join('')}</select></label>
            <button class="btn sm" data-rei-run ${S.busy ? 'disabled' : ''}>${api.ui.icon('refresh-cw')} Check labels</button>
            <a href="#view-jobs">Background work</a></div><p class="muted" role="status">${E(S.note)}</p>
            <ul class="rei-sources">${labels.map(s => `<li>${link(s.catalog, s.name)} · ${s.failed ? (s.lastSuccess ? 'Check failed. Showing picks from ' + E(when(s.lastSuccess)) + '.' : 'Check failed. Nothing saved yet.')
              : s.lastSuccess ? 'Checked ' + E(when(s.lastSuccess)) : 'Not checked yet'}${!s.failed && s.failedDetails ? ' · Some artist details could not be checked.' : ''}</li>`).join('')}</ul>
            ${filtered.length ? '<ul class="rei-list">' + filtered.slice(0, S.limit).map(r => row(r, names[r.source] || 'the label')).join('') + '</ul>' : '<p class="muted">No verified reissues in this view yet.</p>'}
            ${filtered.length > S.limit ? '<button class="btn sm" data-rei-more>Show more</button>' : ''}
          </section>`;
          const filter = el.querySelector('[data-rei-label]'); filter.value = S.label;
          filter.onchange = () => { S.label = filter.value; S.limit = 36; redraw(); el.querySelector('[data-rei-label]')?.focus(); };
          el.querySelector('[data-rei-run]').onclick = check;
          const more = el.querySelector('[data-rei-more]'); if (more) more.onclick = () => { S.limit += 36; redraw(); };
        } });
      const style = document.createElement('style');
      style.textContent = `.rei-watch{max-width:900px;margin:auto}.rei-controls{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.rei-controls label{display:flex;align-items:center;gap:8px}.rei-sources,.rei-list{list-style:none;padding:0}.rei-sources{display:grid;gap:5px;margin-bottom:20px}.rei-row{display:flex;justify-content:space-between;align-items:center;gap:8px 16px;flex-wrap:wrap;border-top:1px solid var(--line);padding:12px 4px}.rei-dates{display:flex;flex-wrap:wrap;gap:4px 14px;margin:.4rem 0}`;
      document.head.appendChild(style);
    },
  });
})();
