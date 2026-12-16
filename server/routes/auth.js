'use strict';
/* Routes: Sign in, sign out, and "who am I". Each handler answers or leaves the request for the next. */
const crypto = require('crypto');
const { HTTPS_PUBLIC_PORT, PASSWORD, USERNAME } = require('../config');
const oidc = require('../lib/oidc');
const { LONG, authOn, authorized, createSession, dropSession, fails, lockedFor, noteFail, safeEq, session, setCookie } = require('../lib/auth');
const { NEXT, readBody, send } = require('../lib/http');
const { cookies } = require('../lib/auth');
const { TLS } = require('../lib/tls');

// (req, res, { url, p, leaf }) → answers the request, or returns NEXT
// the cookie that ties a Pocket ID sign-in to the browser that started it; Lax so it rides along on the way back
const STATE = 'music_signin';
const stateCookie = (v, age) => `${STATE}=${encodeURIComponent(v)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${oidc.C.APP_URL.startsWith('https://') ? '; Secure' : ''}`;
const loginPage = q => `${oidc.C.APP_URL}/login${q ? '?' + q : ''}`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function go(res, to, cookies = []) { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', ...(cookies.length ? { 'Set-Cookie': cookies } : {}) }); res.end(); }

module.exports = async function authRoutes(req, res, { url, p }) {
  // Sign in with Pocket ID: off to id.mackenzie.house, back with a code (lib/oidc.js)
  if (p === '/api/auth/oidc/login' && req.method === 'GET') {
    if (!oidc.configured()) return go(res, 'login');
    try {
      const s = await oidc.start(url.searchParams.get('next'));
      return go(res, s.url, [stateCookie(s.state, 600)]);
    } catch (e) { console.warn('Pocket ID', e.message); return go(res, loginPage('error=unreachable')); }
  }
  if (p === '/api/auth/oidc/callback' && req.method === 'GET') {
    if (!oidc.configured()) return go(res, 'login');
    const clear = stateCookie('', 0);
    if (url.searchParams.get('error')) return go(res, loginPage('error=cancelled'), [clear]);
    let id;
    try {
      id = await oidc.finish({ code: url.searchParams.get('code'), state: url.searchParams.get('state'), browserState: cookies(req)[STATE] });
    } catch (e) {
      console.warn('Pocket ID sign-in', e.message);
      return go(res, loginPage(e instanceof oidc.SignInError ? 'error=failed' : 'error=unreachable'), [clear]);
    }
    if (!oidc.allowed(id.email)) { console.warn(`Pocket ID sign-in refused for ${id.email} (not in OIDC_ALLOWED_EMAILS)`); return go(res, loginPage('error=notallowed'), [clear]); }
    const tok = crypto.randomBytes(32).toString('base64url');
    createSession(tok, true, String(req.headers['user-agent'] || '').slice(0, 120), id.email);
    setCookie(req, res, tok, LONG / 1000);
    res.setHeader('Set-Cookie', [res.getHeader('Set-Cookie'), clear]);
    // the session cookie is SameSite=Strict, and this answer is the end of a trip from another site, so the browser
    // wouldn't send it on a redirect; a page of our own that moves on does start a same-site visit
    const to = oidc.C.APP_URL + oidc.safeNext(id.next);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer' });
    return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${esc(to)}"><title>Signed in</title><style>body{font:15px system-ui,sans-serif;background:#121214;color:#ecebe8;display:grid;place-items:center;height:100vh;margin:0}a{color:inherit}</style><p>Signed in. <a href="${esc(to)}">Open Music</a></p>`);
  }

  if (p === '/api/login' && req.method === 'POST') {
    const ip = req.socket.remoteAddress || '?';
    const wait = lockedFor(ip); if (wait) return send(res, 429, { error: `Too many tries. Wait ${wait}s.`, wait });
    let b = {}; try { b = JSON.parse(await readBody(req, 4096)); } catch {}
    if (!PASSWORD) return oidc.configured() ? send(res, 401, { error: 'Sign in with Pocket ID instead.' }) : send(res, 200, { ok: true, open: true });
    if (!(safeEq(b.username || '', USERNAME) & safeEq(b.password || '', PASSWORD))) {
      noteFail(ip); console.warn(`login failed from ${ip}`);
      await new Promise(r => setTimeout(r, 400));
      return send(res, 401, { error: 'Wrong username or password', wait: lockedFor(ip) });
    }
    fails.delete(ip);
    const tok = crypto.randomBytes(32).toString('base64url'), keep = !!b.keep;
    createSession(tok, keep, String(req.headers['user-agent'] || '').slice(0, 120));
    setCookie(req, res, tok, keep ? LONG / 1000 : null);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    const s = session(req); if (s) dropSession(s.id);
    setCookie(req, res, '', 0);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/whoami') {
    const s = session(req), inn = authorized(req);
    return send(res, 200, { httpsPort: TLS ? HTTPS_PUBLIC_PORT : null, auth: authOn(), password: !!PASSWORD, oidc: oidc.configured(), signedIn: inn, user: inn && authOn() ? (s && s.user) || USERNAME : null, https: !!req.socket.encrypted });
  }
  return NEXT;   // not ours
};
