'use strict';
/* Is this the newest version? (user, 2026-12-25, "1-6", after the box quietly stayed on 0.13.119 for a week while the
   image build was broken.) Every few hours this asks GitHub for the app's releases (a public repo, no key) and compares
   them with this copy's public/version.json. When a newer release has been out for more than a day, the Problems page
   says so in plain words, once; a release a few hours old is just on its way (Arcane checks on its own schedule).
   The answer is saved in DATA_DIR/updates.json so every process reads the same thing. UPDATES=0 turns it off. */
const fs = require('fs');
const path = require('path');
const { DATA_DIR, PUBLIC_DIR } = require('../config');

const FILE = path.join(DATA_DIR, 'updates.json');
const REPO = () => process.env.UPDATES_REPO || 'Northcoded/cratedigger';
const API = () => (process.env.UPDATES_API || 'https://api.github.com').replace(/\/$/, '');
const LATE = () => +process.env.UPDATES_LATE_MS || 24 * 3600e3;

const parts = v => String(v || '').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
function newer(a, b) { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }
function mine() { try { return JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'version.json'), 'utf8')).version || null; } catch { return null; } }

async function releases() {
  const url = `${API()}/repos/${REPO()}/releases?per_page=40`;
  if (process.env.UPDATES_API) { const r = await fetch(url, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
  const { safeFetch } = require('../lib/net');
  const r = await safeFetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CrateDigger/1 (self-hosted music app; github.com/Northcoded/cratedigger)' }, timeout: 10000 }, 2 * 1024 * 1024);
  return JSON.parse(r.buf.toString('utf8'));
}

// what the list of releases says about this copy: { current, newest, newestAt, waitingSince, count, behind }
function compare(current, list, now = Date.now()) {
  const rel = (Array.isArray(list) ? list : []).filter(r => r && !r.draft && !r.prerelease && /^v?\d+\.\d+\.\d+$/.test(r.tag_name || ''))
    .map(r => ({ v: r.tag_name.replace(/^v/, ''), at: Date.parse(r.published_at || r.created_at) || 0 }));
  const ahead = rel.filter(r => newer(r.v, current)).sort((a, b) => a.at - b.at);
  const top = rel.reduce((a, b) => (!a || newer(b.v, a.v) ? b : a), null);
  const out = { current, newest: top ? top.v : current, newestAt: top ? top.at : null, count: ahead.length, waitingSince: ahead.length ? ahead[0].at : null };
  out.behind = !!ahead.length && now - ahead[0].at > LATE();
  return out;
}

function read() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return null; } }

async function check() {
  const current = mine(); if (!current) return { note: 'Updates: this copy has no version number' };
  const v = { ...compare(current, await releases()), checked: Date.now() };
  try { fs.writeFileSync(FILE, JSON.stringify(v)); } catch {}
  return { note: v.behind ? `Updates: this copy is on ${current}, the newest is ${v.newest}` : v.count ? `Updates: ${v.newest} is on its way (out ${Math.max(1, Math.round((Date.now() - v.waitingSince) / 3600e3))} h)` : `Updates: ${current} is the newest` };
}

// what the page shows: only once the saved answer still describes this copy (a new version clears it until checked)
function status() { const v = read(), current = mine(); if (!v || v.current !== current) return { current, checked: null, behind: false }; return v; }

function register() { if (process.env.UPDATES !== '0') require('../lib/scheduler').add('updates', check, { label: 'Updates: is this the newest version', quiet: true, every: 6 * 3600e3, first: +process.env.UPDATES_FIRST_MS || 10 * 60e3, retry: 3600e3 }); }

module.exports = { check, status, compare, newer, register };
