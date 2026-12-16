// Sign in with Pocket ID: a fake Pocket ID on another site (127.0.0.1, while Music is on localhost) signs ID tokens;
// a real browser goes through the whole trip, so the SameSite=Strict session cookie is tested the way phones see it.
import { test, expect } from '@playwright/test';
import { createServer as netServer } from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const freePort = () => new Promise(r => { const s = netServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const CLIENT = 'music-client', SECRET = 'music-secret';
const key = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...key.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (claims, k = key.privateKey) => { const h = b64({ alg: 'RS256', kid: 'k1' }), b = b64(claims); return `${h}.${b}.${crypto.sign('RSA-SHA256', Buffer.from(`${h}.${b}`), k).toString('base64url')}`; };

// who the fake Pocket ID says you are, and how it behaves, for the next sign-in
let as = { sub: 'u-nick', email: 'nick@example.com' }, mode = 'ok';
const codes = new Map();
let ISSUER;
const idp = http.createServer(async (req, res) => {
  const u = new URL(req.url, ISSUER);
  const json = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/.well-known/openid-configuration') return json(200, { issuer: ISSUER, authorization_endpoint: `${ISSUER}/authorize`, token_endpoint: `${ISSUER}/api/oidc/token`, jwks_uri: `${ISSUER}/.well-known/jwks.json`, token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'] });
  if (u.pathname === '/.well-known/jwks.json') return json(200, { keys: [jwk] });
  if (u.pathname === '/authorize') {   // the passkey step, done instantly
    const back = new URL(u.searchParams.get('redirect_uri'));
    if (mode === 'cancel') { back.search = new URLSearchParams({ error: 'access_denied', state: u.searchParams.get('state') }); }
    else {
      const code = crypto.randomBytes(8).toString('hex');
      codes.set(code, { nonce: u.searchParams.get('nonce'), challenge: u.searchParams.get('code_challenge') });
      back.search = new URLSearchParams({ code, state: u.searchParams.get('state') });
    }
    res.writeHead(302, { Location: back.href }); return res.end();
  }
  if (u.pathname === '/api/oidc/token') {
    let body = ''; for await (const c of req) body += c;
    const f = new URLSearchParams(body);
    if (Buffer.from(String(req.headers.authorization || '').slice(6), 'base64').toString() !== `${CLIENT}:${SECRET}`) return json(401, { error: 'invalid_client' });
    const c = codes.get(f.get('code')); codes.delete(f.get('code'));
    if (!c || crypto.createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.challenge) return json(400, { error: 'invalid_grant' });
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: ISSUER, aud: CLIENT, nonce: c.nonce, iat: now, exp: now + 300, ...as };
    return json(200, { id_token: sign(claims, mode === 'badsig' ? stranger.privateKey : key.privateKey), access_token: 'x' });
  }
  res.writeHead(404); res.end();
});

let server, dataDir, B;
const start = async env => {
  const PORT = await freePort();
  B = `http://localhost:${PORT}`;
  server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, MUSIC_PROCESS: '0', OIDC_ISSUER: ISSUER, OIDC_CLIENT_ID: CLIENT, OIDC_CLIENT_SECRET: SECRET, APP_URL: `http://localhost:${PORT}`, ...env }, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(`${B}/api/whoami`)).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
  throw new Error('server did not start');
};
test.beforeAll(async () => {
  await new Promise(r => idp.listen(0, '127.0.0.1', r));
  ISSUER = `http://127.0.0.1:${idp.address().port}`;
  dataDir = mkdtempSync(join(tmpdir(), 'music-oidc-'));
  await start({ APP_USERNAME: 'nick', APP_PASSWORD: 'backup-pw', OIDC_ALLOWED_EMAILS: 'nick@example.com, wife@example.com' });
});
test.afterAll(() => { server && server.kill(); idp.close(); rmSync(dataDir, { recursive: true, force: true }); });
test.beforeEach(() => { as = { sub: 'u-nick', email: 'nick@example.com' }; mode = 'ok'; });

test('opening Music goes to Pocket ID and straight back in, signed in as that person', async ({ page, context }) => {
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(`${B}/`);
  await expect(page.locator('#sync')).toContainText('NAS', { timeout: 10000 });
  expect(new URL(page.url()).host).toBe(new URL(B).host);
  const ck = (await context.cookies(B)).find(c => c.name === 'cadence_session');
  expect(ck).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
  const who = await (await page.request.get(`${B}/api/whoami`)).json();
  expect(who).toMatchObject({ signedIn: true, user: 'nick@example.com', oidc: true, password: true });
  await page.reload();
  await expect(page.locator('#sync')).toContainText('NAS', { timeout: 8000 });
  expect(errs).toEqual([]);
});

test('signing out stays signed out, with the passkey button and the password underneath', async ({ page }) => {
  await page.goto(`${B}/`);
  await expect(page.locator('#sync')).toContainText('NAS', { timeout: 10000 });
  await page.evaluate(() => window.CadenceAuth.signOut());
  await expect(page).toHaveURL(/login\?out=1/);
  await expect(page.locator('#note')).toHaveText('Signed out.');
  await expect(page.locator('#pid')).toBeVisible();
  await expect(page.locator('#f')).toBeHidden();
  expect((await page.request.get(`${B}/api/state`)).status()).toBe(401);
  // the shared password still works, for when Pocket ID is down
  await page.click('#alt');
  await page.fill('#u', 'nick'); await page.fill('#p', 'backup-pw'); await page.click('#go');
  await expect(page.locator('#sync')).toContainText('NAS', { timeout: 8000 });
});

test('a Pocket ID account not on Music’s list, a cancelled sign-in, or a bad signature stays out, calmly', async ({ page }) => {
  as = { sub: 'u-guest', email: 'guest@example.com' };
  await page.goto(`${B}/`);
  await expect(page).toHaveURL(/login\?error=notallowed/);
  await expect(page.locator('#note')).toContainText('doesn’t have a key to Music');
  expect((await page.request.get(`${B}/api/state`)).status()).toBe(401);
  as = { sub: 'u-nick', email: 'nick@example.com' };
  mode = 'cancel';
  await page.goto(`${B}/`);
  await expect(page).toHaveURL(/login\?error=cancelled/);
  await expect(page.locator('#note')).toContainText('didn’t finish');
  mode = 'badsig';
  await page.goto(`${B}/`);
  await expect(page).toHaveURL(/login\?error=failed/);
  expect((await page.request.get(`${B}/api/state`)).status()).toBe(401);
});

test('a code can’t be replayed or carried to another browser', async () => {
  // the trip by hand: Music → Pocket ID → back, keeping the sign-in cookie Music set
  const login = await fetch(`${B}/api/auth/oidc/login`, { redirect: 'manual' });
  const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  expect(cookie).toMatch(/^music_signin=/);
  const back = (await fetch(login.headers.get('location'), { redirect: 'manual' })).headers.get('location');
  // another browser (no sign-in cookie) brings the code: refused
  const other = await fetch(back, { redirect: 'manual' });
  expect(other.headers.get('location')).toMatch(/error=failed/);
  // the code was used up by that attempt, so even the right browser can't use it now
  const again = await fetch(back, { redirect: 'manual', headers: { cookie } });
  expect(again.headers.get('location')).toMatch(/error=failed/);
  // a fresh trip in the right browser works, once
  const l2 = await fetch(`${B}/api/auth/oidc/login`, { redirect: 'manual' });
  const c2 = l2.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const b2 = (await fetch(l2.headers.get('location'), { redirect: 'manual' })).headers.get('location');
  const ok = await fetch(b2, { redirect: 'manual', headers: { cookie: c2 } });
  expect(ok.status).toBe(200);
  expect(ok.headers.getSetCookie().join('\n')).toMatch(/cadence_session=[^;]+/);
  const replay = await fetch(b2, { redirect: 'manual', headers: { cookie: c2 } });
  expect(replay.headers.get('location')).toMatch(/error=failed/);
});

test('only a place inside Music can be the landing spot', async ({ page }) => {
  await page.goto(`${B}/api/auth/oidc/login?next=${encodeURIComponent('//evil.example/x')}`);
  await expect(page.locator('#sync')).toContainText('NAS', { timeout: 10000 });
  expect(new URL(page.url()).host).toBe(new URL(B).host);
});
