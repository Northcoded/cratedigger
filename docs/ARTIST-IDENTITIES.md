# Artist identities

All artists share the editorial overview, chronological discography shelf, biography, journey, press and related artists. Identity is presentation, not a separate page or static artist data.

## Adding an identity

1. Add an entry to `ARTIST_IDENTITIES` in `public/plugins/artist.js` with `name`, unique `id`, verified MusicBrainz `mbid` where available, and optional `aliases`.
2. Add scoped CSS in `public/core.css` using `.ap[data-artist-signature="your-id"]`. Existing legacy signature styles may also be in artist.js.
3. Optionally specify `art` (decorative CSS class) and `kicker` (editorial label). Put optimized decorative artwork in public; never bake artist metadata, logos or controls into it.
4. Preserve dynamic photos, logo fallback, cover artwork, Music Peek, playback and acquisition. Test missing artwork, mobile layout, keyboard access and late metadata refresh.
5. Verify CI and inspect the actual rendered page before calling an identity complete.

## Existing identities

| Artist | ID |
|---|---|
| The Tragically Hip | canadiana |
| Queens of the Stone Age | desert-radio |
| Pink Floyd | dark-side |
| Radiohead | kid-a |
| Daft Punk | discovery |
| Joy Division | unknown-pleasures |
| David Bowie | starman |
| The Beatles | pepper |
| Nirvana | grunge |
| PUP | punk-zine |
| Led Zeppelin | physical-graffiti |
| Geese | getting-killed |

The Hip is the editorial layout reference. Existing identities vary in visual completeness. Keep new identities scoped and avoid adding artist-specific layout branches. Future work: consolidate legacy SVG artwork and CSS into dedicated identity assets and add visual regression coverage.

## Real covers and colours from artwork (2026-12-21)
Signatures named after a record (`album:` in `ARTIST_IDENTITIES`: Pink Floyd, Radiohead, Daft Punk, Joy Division,
David Bowie, The Beatles, Nirvana) show that record's real cover from the Cover Art Archive in the header, credited
under the facts, instead of a drawing of it. The cover comes from the releases already loaded, or from
`GET /api/radar/album-art?artist=&title=` (MusicBrainz then the Cover Art Archive, looked up in the background and
kept). Don't draw or imitate a sleeve; add `album:` with the exact MusicBrainz title instead.

Every artist page takes its colours from one real picture (`data-art-palette` on `.ap`, painted by
`artwork-colour.js`): the signature cover, else the newest album's cover, else their photo. The strongest colour picks
the hue; the page keeps the app's light or dark (signature pages are dark), and a black and white picture gives a
plain neutral page. Signatures without a record of their own (QOTSA, the Hip, PUP, Led Zeppelin, Geese) keep their
hand-picked colours.
