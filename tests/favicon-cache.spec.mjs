// Exercise the real lookup route without contacting third-party icon hosts.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a slow favicon frees the connection while the NAS finishes caching it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'music-icon-'));
  try {
    const result = spawnSync(process.execPath, ['-e', `
      const route = require('./server/routes/lookup');
      const { inflight } = require('./server/services/favicons');
      const assert = require('node:assert/strict');
      const url = new URL('http://localhost/api/favicon?d=example.org');
      const request = async () => {
        const res = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end() {} };
        await route({}, res, { url, p: url.pathname });
        return res;
      };
      // the site's own /favicon.ico is asked first (2026-12-18); here it has none, without a real DNS lookup or fetch
      require('./server/lib/net').safeFetch = async () => { throw new Error('no icon on the site'); };
      let finish, calls = 0;
      global.fetch = () => { calls++; return new Promise(resolve => { finish = resolve; }); };
      (async () => {
        const first = await request();
        assert.equal(first.status, 204);
        assert.equal(first.headers['Cache-Control'], 'no-store');
        finish(new Response(require('fs').readFileSync('public/icons/icon-32.png')));
        await inflight.get('example.org');
        const cached = await request();
        assert.equal(cached.status, 200);
        assert.equal(cached.headers['Content-Type'], 'image/png');
        assert.equal(calls, 1);
      })().catch(e => { console.error(e); process.exitCode = 1; });
    `], { env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8', timeout: 10000 });
    expect(result.status, result.stderr).toBe(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
