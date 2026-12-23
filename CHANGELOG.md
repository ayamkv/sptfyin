# Changelog

## [0.5.0](https://github.com/ayamkv/sptfyin/compare/v0.4.0...v0.5.0) (2026-12-23)


### Features

* add admin link ownership workspace ([22fe8f4](https://github.com/ayamkv/sptfyin/commit/22fe8f4f013489b6aace21554427602dab408545))


### Bug Fixes

* avoid counting recent links during load ([de338a5](https://github.com/ayamkv/sptfyin/commit/de338a5f4f192c12f114bba3c070a89c81cc9a55))
* confirm admin link transfers ([743be8d](https://github.com/ayamkv/sptfyin/commit/743be8d95de1d0e422918c185c496c0f2393a74f))
* load cloudflare runtime env bindings ([3d168d8](https://github.com/ayamkv/sptfyin/commit/3d168d8c3150978eb5f67392acf1d2f40e9e75c9))
* read admin allowlist from cloudflare runtime ([30f356b](https://github.com/ayamkv/sptfyin/commit/30f356bce890408e1087ce927abfcfd0b756b697))
* restore stats and public link backend access ([3142406](https://github.com/ayamkv/sptfyin/commit/31424063a48ba08df86f2eca3c7685ebd17aa267))

## [0.4.0](https://github.com/ayamkv/sptfyin/compare/v0.3.0...v0.4.0) (2026-12-20)

You can now put one link in your bio for all your playlists. Your public profile at `sptfy.in/u/yourname` gives listeners a place to browse your Spotify links.

### Share your playlists

Open **Public profile** beside your username in the dashboard to see what visitors will see. Use the share button on that page to send someone your profile.

If you’ve already got a collection of playlists on Spotify, you can bring them over together. Choose **Import** in the dashboard, select the playlists you want and create a short link for each one. If a playlist is missing, choose **Paste links** and paste its Spotify URL.

### See how your links are doing

- Sort your dashboard links and scroll to load more. If you’re making a poster or flyer, you can grab a QR code for a link right there.
- Add `/s` to the end of a short link to see its click history. Switch between **Detailed** and **Icon-only** to see more recent clicks at a glance.

### Switch tabs faster

You can start shortening a link as soon as you return to **Home**, even while the counters catch up. Open **Recent** from Home and the first four links are ready to use. The remaining rows fill in without moving the buttons. When you go to the next page, the current links stay visible until the new ones arrive.

In a local test with deliberately delayed server responses, the median wait for a tab to appear fell by **98% on Recent** (1,038 ms to 17 ms) and **99% on Home** (4,112 ms to 45 ms). We timed five return visits to each tab after opening it once. First visits still need to fetch fresh links.

### A few everyday fixes

- If verification takes longer than 15 seconds, you can retry without retyping your Spotify URL or custom ending.
- When you delete a guest link, the preview clears so you can’t accidentally copy a dead link.
- On smaller phones, recent links are easier to tap and sit above the navigation bar.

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
