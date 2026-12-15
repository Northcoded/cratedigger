# Music overhaul
## Playback
- [x] Shared MusicPlayer alias and queue primitives
- [ ] Wire music sources, preview/full-track distinction, queue UI and album playback
- [ ] Test transitions between radio, podcasts and music
## Artist identities
- [ ] Discover official URLs via MusicBrainz
- [ ] Isolated browser extractor with private-network blocking, redirect and subresource validation, time and size limits
- [ ] Extract computed styles and visible palette; never inject external CSS or scripts
- [ ] Validate structured Ollama suggestions against local design tokens
- [ ] Persist versioned identities; handcrafted identities take precedence
- [ ] Lab: preview, edit, approve, reset and regenerate
## Artwork
- [x] CORS retry
- [ ] Persistent palette cache and safe fallback
## Shop
- [x] Artwork-rich notification payloads
- [ ] Verify delivery, matching and rendering
## Crate
- [ ] Personalized crates, sleeve browsing, shared playback controls
## Havoc
- [ ] Inspect upstream engine contract, pin version, lazy load and teardown
## Quality
- [ ] CI and browser regression tests for each feature
- [ ] Verify performance and accessibility on deployed Music
