# Changelog

## [0.4.0](https://github.com/ayamkv/sptfyin/compare/v0.3.0...v0.4.0) (2026-12-20)


### Features

* add public profile pages (/u/[username]) ([#76](https://github.com/ayamkv/sptfyin/issues/76)) ([050bf1b](https://github.com/ayamkv/sptfyin/commit/050bf1bc678d2f8552a9fb96cca11f3e6dd51cc8))
* add Spotify playlist link import and batch shortening ([#78](https://github.com/ayamkv/sptfyin/issues/78)) ([4bb62fb](https://github.com/ayamkv/sptfyin/commit/4bb62fbf979d416a601e7bbdbc4f5196cf810dd0))
* enhance admin panel with user search, link moderation, health, and redesign UI ([#79](https://github.com/ayamkv/sptfyin/issues/79)) ([b24e736](https://github.com/ayamkv/sptfyin/commit/b24e736e07179bb1d9b72ff02b8d86e8d1a8b876))
* polish user dashboard UI with redesign language, QR, sorting, and infinite scroll ([#80](https://github.com/ayamkv/sptfyin/issues/80)) ([736b452](https://github.com/ayamkv/sptfyin/commit/736b452b02bc150ab41448056ea8a7b4f600a40f))
* Wave 3 & 4 — dashboard fixes, Spotify oEmbed, /[slug]/s analytics redesign & unified pages ([#90](https://github.com/ayamkv/sptfyin/issues/90)) ([d049b03](https://github.com/ayamkv/sptfyin/commit/d049b031ed86e04fea9a5adb33d69e5b3deaeed8))


### Bug Fixes

* clear deleted guest previews, improve mobile links and retry verification ([#98](https://github.com/ayamkv/sptfyin/issues/98)) ([b0f2811](https://github.com/ayamkv/sptfyin/commit/b0f28114417c5e12c3c5bf91f6c49af59555f0ba))
* restore canonical URLs, publish a sitemap and control search indexing ([#101](https://github.com/ayamkv/sptfyin/issues/101)) ([43c1a51](https://github.com/ayamkv/sptfyin/commit/43c1a51db9b5ba081a98171bcb948324766a85a1))
* shared app shell, desktop scroll unlock, mobile card overflow, and home polish ([#89](https://github.com/ayamkv/sptfyin/issues/89)) ([320a584](https://github.com/ayamkv/sptfyin/commit/320a584754c052e6d505dab64b3477b228725829))
* stop repeating guest link transfers after sign-in ([#103](https://github.com/ayamkv/sptfyin/issues/103)) ([ac23244](https://github.com/ayamkv/sptfyin/commit/ac23244b561107baf636209c3e2668b42db0aaba))


### Performance Improvements

* open public tabs immediately and cache homepage statistics ([#102](https://github.com/ayamkv/sptfyin/issues/102)) ([3adaff9](https://github.com/ayamkv/sptfyin/commit/3adaff979ca0e5655b139b9bb52a04d493a8d8a9))

## [0.3.0](https://github.com/ayamkv/sptfyin/compare/v0.2.0...v0.3.0) (2026-12-12)


### Features

* add sharded KV redirect fallback, delta overlay, snapshot sync workflow, and runbook docs ([#75](https://github.com/ayamkv/sptfyin/issues/75)) ([50ebfb4](https://github.com/ayamkv/sptfyin/commit/50ebfb443176969c90d36a956d99cd16e284c1a9))
* make redesigned homepage default and modularize home components ([#66](https://github.com/ayamkv/sptfyin/issues/66)) ([2bc33b5](https://github.com/ayamkv/sptfyin/commit/2bc33b5fddad7670fe690f9e0c5828897c6c9c4e))


### Bug Fixes

* reduce shader GPU power, pause offscreen/reduced-motion, and fix mobile nav/dvh layout ([#71](https://github.com/ayamkv/sptfyin/issues/71)) ([390b660](https://github.com/ayamkv/sptfyin/commit/390b660fdd7f766fd3f6eb0cfbb700e0d05f260f))
* unify home paste flow, remove blocking alerts, and deduplicate pasted URLs ([#67](https://github.com/ayamkv/sptfyin/issues/67)) ([9b5fca2](https://github.com/ayamkv/sptfyin/commit/9b5fca295a7edd88f38c6bd829ad850b65a32722))


### Performance Improvements

* add admin stats indexes, PocketBase store caching, query consolidation, and range cache ([#73](https://github.com/ayamkv/sptfyin/issues/73)) ([00b82f4](https://github.com/ayamkv/sptfyin/commit/00b82f40c55a4db0ebab9787c35dbb7812e1ae69))
* image, font, header, client-side QR, and cached avatar cleanup ([#70](https://github.com/ayamkv/sptfyin/issues/70)) ([1154241](https://github.com/ayamkv/sptfyin/commit/115424117c24e01616df02c09047eac376b6f78e))
* optimize redirect hot path (skip authRefresh, waitUntil writes, 302, tighter bot list) ([#69](https://github.com/ayamkv/sptfyin/issues/69)) ([756fc73](https://github.com/ayamkv/sptfyin/commit/756fc730a9a2f5eae63b9076570978ffb1e98ddf))
* server-render home data, lazy slug generation, and single maintenance timeout ([#74](https://github.com/ayamkv/sptfyin/issues/74)) ([ffd7665](https://github.com/ayamkv/sptfyin/commit/ffd7665a8d1cc8acbb9a74698504ebc47cbe948b))

## [0.2.0](https://github.com/ayamkv/sptfyin/compare/v0.1.0...v0.2.0) (2026-12-09)


### Features

* replace dono shader with local renderer ([1f72198](https://github.com/ayamkv/sptfyin/commit/1f72198eda3c66021a61d011f232c7e1ed58042d))


### Bug Fixes

* check admin access in the stats route and read dashboard links with user auth ([#63](https://github.com/ayamkv/sptfyin/issues/63)) ([86e3d3a](https://github.com/ayamkv/sptfyin/commit/86e3d3ace3439db4c88d9cdac0dd6807f71260dd))
* harden redirect analytics failures ([04da230](https://github.com/ayamkv/sptfyin/commit/04da2303e0369445737f7ebb37e84c2cf832b3bf))
* limit users collection reads to own record ([#55](https://github.com/ayamkv/sptfyin/issues/55)) ([0e2740d](https://github.com/ayamkv/sptfyin/commit/0e2740d905fd0e8702e127d996abdd514684a869))
* tighten random_short update rules and stop logging secrets ([#54](https://github.com/ayamkv/sptfyin/issues/54)) ([9f2d93b](https://github.com/ayamkv/sptfyin/commit/9f2d93b3094d07fb0c6783fd03f67078e944af39))
* valid html background and flat page layout ([#65](https://github.com/ayamkv/sptfyin/issues/65)) ([5329293](https://github.com/ayamkv/sptfyin/commit/532929323152ab880b9b16d425afe12c4d74be07))

## [0.1.0](https://github.com/ayamkv/sptfyin/releases/tag/v0.1.0) - 2026-06-01

### New

- Added local guest links so people can keep track of links created on the same device.
- Added actual accounts with OAuth support for Discord and Google.
- Added a web updates page for personal release notes and public changelogs.
- Added a homepage update chip for fresh releases.

### Changed

- Migrated the app to Svelte 5.
- Refreshed the homepage UI and link-management workflow.
