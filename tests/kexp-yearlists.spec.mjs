import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('KEXP countdowns keep symbolic artists, separate ballots, retry state and one publisher vote', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kexp-yearlists-'));
  try {
    const script = String.raw`
      const assert = require('node:assert/strict');
      const y = require('./server/services/yearlists');
      const site = 'https://www.kexp.org';
      const donor = 'https://example.invalid/direct-list';
      const listener = site + '/countdowns/best-albums-of-2026/';
      const djs = site + '/read/2026/12/11/kexp-djs-top-albums-of-2026/';
      const staff = site + '/read/2026/12/17/kexp-staff-volunteers-and-interns-top-albums-of-2026/';
      const old = site + '/read/2015/12/24/2015-top-ten-list-spotlight-brian-foss/';
      const oldListener = site + '/countdowns/kexp-listeners-top-903-albums-2015/';
      const page = (title, body) => '<h1>' + title + '</h1>' + body;
      const tr = (...cells) => '<tr>' + cells.map(c => '<td>' + c + '</td>').join('') + '</tr>';
      const table = (...rows) => '<table>' + rows.join('') + '</table>';
      const lookup = {
        [listener]:page("KEXP's Best Albums of 2026",table(tr('Rank','Artist','Album Title'),tr('92','@','Autosmile'),tr('1','A Band','Special'))),
        [djs]:page('KEXP DJs Top Albums of 2026','<h5>DJ A // VARIETY MIX - SUNDAY</h5>'+table(tr('1','A Band','Special','The Label'))+'<h5>DJ B</h5>'+table(tr('A Band','Special'))),
        [staff]:page('KEXP Staff Top Albums of 2026','<h5>Sam // Staff</h5>'+table(tr('2','A Band','Special'))),
        [old]:page('2015 Top Ten List Spotlight: Brian Foss','<h2>KEXP</h2>'+table(tr('70s Band','Great Record'))),
        [oldListener]:page('KEXP Listeners’ Top 90.3 Albums of 2015','<p>90.3. Older Band – Older Record<br>90. Second Band - Second Record</p>'),
      };
      (async()=>{
        const db = y.open();
        const insert = db.prepare('INSERT INTO yl_sites (id, name, start) VALUES (?, ?, ?)');
        insert.run('example.invalid','Direct publisher',JSON.stringify(['list:'+donor]));
        assert.match((await y.step({year:2026})).note,/Direct publisher: 1 new list/);
        assert.equal(db.prepare('SELECT status FROM yl_pages WHERE url = ?').get(donor).status,'todo');
        db.prepare('UPDATE yl_sites SET off = 1 WHERE id = ?').run('example.invalid');
        insert.run('kexp.org','KEXP','[]');
        const archive = yr => site + '/read/?category='+yr+'-countdown';
        const fetched = [];
        const step = () => y.stepKexpArchive({currentYear:2027,fetchPage:async url=>{
          fetched.push(url);
          if (lookup[url]) return {html:lookup[url]};
          if (url === archive(2026)) return {html:'<a href="'+djs+'">DJs</a><a href="?category=2026-countdown&amp;page=2">Next</a><a href="https://evil.invalid/read/2026/12/10/best-of/">Not KEXP</a>'};
          if (url === archive(2026)+'&page=2') return {html:'<a href="'+staff+'">Staff</a>'};
          if (url === archive(2025)) throw new Error('temporary outage');
          if (url === archive(2015)) return {html:'<a href="'+old+'">Top Ten</a>'};
          throw new Error('HTTP 404');
        }});
        await step(); // persist 2026 page 2, then consume the three known article seeds
        assert.equal(db.prepare('SELECT page FROM yl_kexp_archive WHERE year = 2026').get().page,2);
        for(let i=0;i<4;i++) await step();
        assert.equal(db.prepare('SELECT done FROM yl_kexp_archive WHERE year = 2026').get().done,1);
        assert.equal(fetched.filter(x=>x===djs).length,1);
        assert.equal(fetched.filter(x=>x===staff).length,1);
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM yl_kexp_archive').get().n,18);
        await step(); // 2025 index fails transiently, then known listener page can still be tried
        assert.ok(db.prepare('SELECT retry_at FROM yl_kexp_archive WHERE year = 2025').get().retry_at > Date.now());
        db.prepare('UPDATE yl_kexp_archive SET done = 1 WHERE year < 2025 AND year != 2015').run();
        for (let i = 0; i < 5; i++) await step();
        const archived = y.lists(2015).lists;
        assert.deepEqual(archived.find(x=>x.url===old).picks[0],{pos:null,artist:'70s Band',title:'Great Record',extra:null,kind:'albums',lane:'dj',curator:'Brian Foss'});
        assert.deepEqual(archived.find(x=>x.url===oldListener).picks.map(p=>p.pos),[90.3,90]);
        const list = y.lists(2026).lists;
        assert.equal(list.length,3);
        assert.deepEqual(list.find(x=>x.url===listener).picks[0],{pos:92,artist:'@',title:'Autosmile',extra:null,kind:'albums',lane:'listener'});
        assert.deepEqual(list.find(x=>x.url===djs).picks.map(p=>[p.curator,p.pos]),[['DJ A',1],['DJ B',null]]);
        assert.deepEqual(list.find(x=>x.url===staff).picks.map(p=>[p.lane,p.curator,p.pos]),[['staff','Sam',2]]);
        const onlyKexp = await y.view(2026);
        assert.equal(onlyKexp.consensus.length,0);
        const special = onlyKexp.all.find(x=>x.title==='Special');
        assert.equal(special.sites,1);
        assert.equal(special.on.length,3);
        assert.deepEqual(special.on.find(x=>x.url===djs).curators,[{name:'DJ A',pos:1},{name:'DJ B',pos:null}]);
        await y.bring({year:2026,pub:'Second outlet',title:'Best Albums of 2026',text:'A Band – Special\nNew Band – New Record\nAnother Band – Other Record'});
        assert.equal((await y.view(2026)).consensus.find(x=>x.title==='Special').sites,2);
      })().catch(e=>{console.error(e); process.exitCode=1;});`;
    const result = spawnSync(process.execPath, ['-e', script], {
      encoding: 'utf8', timeout: 14000,
      env: { ...process.env, CI: '1', DATA_DIR: dir, YL_BUILTIN: '0', YL: '0', KEXP_LOG: '0', RADIO_HISTORY: '0', STATIONS: '0', CHARTS: '0', PITCHFORK: '0' },
    });
    expect(result.status, result.stderr || result.stdout).toBe(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
