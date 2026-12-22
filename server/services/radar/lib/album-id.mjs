/* A release group is the album/EP, not a MusicBrainz release, recording or Discogs pressing. */
import { getKv, setKv } from "./store.mjs";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const groupId = (id) => typeof id === "string" && UUID.test(id) ? id.toLowerCase() : null;
export const exactName = (s) => String(s || "").normalize("NFC").toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
export const albumKey = (artist, title) => JSON.stringify([exactName(artist), exactName(title)]);
const key = (a, t) => "release-group:v1:" + albumKey(a, t);
const canIndex = (a, t) => exactName(a) && exactName(t) && String(a).length <= 250 && String(t).length <= 300;
export const isAlbumType = (type) => /^(?:albums?|eps?|release)$/i.test(type || "");

// Only used on the two structured sources which build these URLs from the provider's release-group field.
// A blog's outbound link, a MusicBrainz /release/ link, or a Discogs ID is not trusted evidence.
export function providerGroup(row) {
  if (!isAlbumType(row?.type) || !["kexp", "listenbrainz"].includes(row.source)) return null;
  try {
    const u = new URL(row.url);
    return u.origin === "https://musicbrainz.org" ? groupId(/^\/release-group\/([^/]+)\/?$/.exec(u.pathname)?.[1]) : null;
  } catch { return null; }
}

function slot(a, t) {
  if (!canIndex(a, t)) return null;
  try { return getKv(key(a, t)); } catch { return null; }
}
export function knownAlbumId(a, t) {
  const r = slot(a, t);
  return r?.ids?.length === 1 ? groupId(r.ids[0]) : null;
}
export function ambiguousAlbum(a, t) { return (slot(a, t)?.ids?.length || 0) > 1; }

export function rememberAlbumId(a, t, id) {
  id = groupId(id);
  if (!id || !canIndex(a, t)) return null;
  try {
    const ids = slot(a, t)?.ids || [];
    // Conflicting evidence permanently disables title-based reuse until reviewed. Direct provider IDs still work.
    if (!ids.includes(id) && ids.length < 2) setKv(key(a, t), { ids: [...ids, id] });
  } catch { /* related surfaces still have their own text fallback */ }
  return id;
}

export function exactReleaseGroup(results, artist, title) {
  const wantArtist = exactName(artist), wantTitle = exactName(title);
  const rows = results?.["release-groups"] || [];
  const matches = rows.filter((r) => {
    if (!groupId(r?.id) || Number(r.score) < 90 || !Number.isFinite(Number(r.score)) || !/^(Album|EP)$/i.test(r["primary-type"] || "") || exactName(r.title) !== wantTitle) return false;
    const credit = r["artist-credit"] || [];
    // For one credited artist, the canonical name is also a safe alias. Do not strip collaboration partners.
    return exactName(credit.map((a) => (a.name || a.artist?.name || "") + (a.joinphrase || "")).join("")) === wantArtist
      || (credit.length === 1 && exactName(credit[0].artist?.name) === wantArtist);
  });
  const ids = new Set(matches.map((r) => groupId(r.id)));
  if (ids.size !== 1 || (Number(results.count) > rows.length && Number(rows.at(-1)?.score) >= 90)) return null;
  return matches[0];
}
