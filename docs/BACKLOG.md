# Music: what's still open

The short list. `docs/HANDOFF.md` keeps the history (what was built, why, and what the user said at the time); this
file keeps only what isn't done yet. When something here is finished, delete its line and add a dated line to
HANDOFF.md. New ideas from the user go at the bottom of **Ideas**, with the date.

Items taken from the older notes say where they came from. Some may be partly built since: check the code first.

## Waiting on the user
- Delete the five old branches on GitHub (all merged; this workspace isn't allowed to delete branches):
  docs/discovery-source-backlog, feat/discovery-polish, hip-archive-tabs, hip-kingston-archive,
  kingston-print-and-loading.
- Arcane's stack on the box should pull `ghcr.io/northcoded/cratedigger:stable` (the old `nickmackenzie1` name gets
  no new versions).
- A new Discogs token (the saved one answers 401; Radar notes it and tries daily).
- The Problems → Slow list from the box, to aim the next speed round.
- Year-end lists: a look at Sites on the box after the first runs (the readers were only tested on samples here).
- Check sign-in on the box (APP_PASSWORD still works as the backup to Pocket ID).

## Next up
- **Phone pass with real data:** Music Peek and the shop page (2026-12-21). Every page fits at 390 px with empty
  data; real data may differ.
- **Split more big files:** artist.js is down to 128 KB (Said the Gramophone, Shows, Your year and Friday mix now load
  when opened); the year-end list reader is its own file. Left: KEXP history inside radio.js (shares Radio's state),
  core.js (140 KB) and core.css (98 KB), kexp-log.js and radar.js on the server (2026-12-25).
- **Flaky tests under load:** Venues, Writers and crate mode (Today) now and then fail when the machine is busy and
  pass on retry. For you was another file's settings leaking in (fixed 2026-12-25).

## Built, needs checking on the box
- KEXP's shows named a month at a time (0.13.129): the KEXP history page should now say how much of the history has
  its show and DJ, and which years are thin.
- Artist pages coloured from real artwork, and real covers for the signature records (0.13.125): the covers come
  from the Cover Art Archive, which this workspace can't reach.
- KEXP year-end lists back to 2009, WXPN, Raven, RANGE, Various Small Flames, Polaris, Reissue Watch (0.13.123).

## Discovery sources (from HANDOFF, 2026-12-21)
- CFRC's The Charts (Kingston): a listening link, not a duplicate chart.
- After rollout: check which of the four new feeds find records KEXP and the old feeds didn't.
- Later: a small, opted-in set of NTS shows with DJ attribution.
- Year-end: more built-in sites (Pitchfork, NPR, The Quietus, Bandcamp Daily, Exclaim!, CBC), a consensus score that
  weighs rank, lists from past years (2026-12-08).
- The Museum of Canadian Music said yes to using its lists; left for later (lists are unranked, the rest loads by a
  button) (2026-12-18).
- Station histories not done: CBC Music (a day's playlog as JSON from the site), FIP (official API, playlists only),
  WFMU (one page per show), emailing CFRC for full DJ playlists (2026-11-30, 2026-12-09).

## KEXP data (from HANDOFF, 2026-12-09)
- "Heard it first" on artist and song pages: KEXP's lead over the charts and the other stations, and the DJ.
- Early ears, live: songs KEXP plays this week that The Current, ABC and the charts haven't had yet.
- The tribute site ("Heard It First"): on hold since 2026-12-09 (the user: more about what Music can do with the data).
  Design canvas: claude.ai/artifact/H3wNx5MWZRgrUZdefnTV7D. Directions after the first three: the Wall, What was on,
  the ripple, the booth notes.

## Your library and downloads
- Navidrome: favourites both ways, and Navidrome plays into the listening history (2026-12-06).
- Downloads: a "What you've got" summary, Get in bulk from a list, Pick the copy yourself (2026-12-10).
- Discogs price by condition (Mint, NM, VG+), from the personal token (2026-11-30).
- AcoustID for downloads with messy tags (identify from the sound) (2026-11-30).
- Export any list as an XSPF playlist (2026-11-30).
- Radar mix playlists ("Flows") into the library (from THING's backlog).

## Bigger ideas, not started
- Holographic foil cards (THING has the kit: foil.js + holo): record cards, rare-pull foil by kind of find, your year
  as a pack, pick of the day, a foil logo (2026-11-25).
- A globe of where artists are rising, from Radar's sources by place (2026-12-05).
- Artist tree: related artists to click through, from ListenBrainz similar artists and KEXP's "played together"
  (2026-12-02).
- AudioMuse-AI "Sounds like" from your own library: needs AudioMuse running on the box first (2026-12-10).
- Offline Wikipedia (Kiwix) and a bigger local model, and what they'd mean for Music (2026-12-16).
- Rework the old themes in the new look: references in design/themes-reference/ (2026-12-15).
- Tempo and key per song: the frozen Spotify features in the Billboard year-end dataset, or saved Essentia results
  (2026-11-30, 2026-12-02).
- Discogs monthly dumps as local lookups (no rate limit) (2026-11-30).

## Ideas
(new ideas from the user go here, newest last, with the date)
