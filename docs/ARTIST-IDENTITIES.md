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
