# `[slug]/s` Link Analytics Page — Fix & Redesign Plan

> **Scope:** Comprehensive technical + UX overhaul of `src/routes/[slug]/s/+page.svelte` and `src/routes/[slug]/s/+page.server.js` (incorporates Beads `sptfyin-pb6`).
> **Design Reference:** Home (`/`), Login/Register (`/@/login`, `/@/register`), Public Profile (`/u/[username]`), and Dashboard (`/@/dash/links`) tactile redesign system (`rd-squircle`, `rd-shadow-panel`, `rd-shadow-inset`, `bg-rd-yellow`, `font-jak-display`).

---

## 1. Current Audit & Root Causes

Inspecting `src/routes/[slug]/s/+page.svelte` and `src/routes/[slug]/s/+page.server.js` reveals concrete UX, data-accuracy, performance, and maintenance defects:

### Data & Accuracy Bugs

1. **Misleading "Total Clicks" metric (`analytics.length` capped at 30):**
   - `+page.server.js` fetches `analytics` with `getList(1, 30, ...)`, and `+page.svelte` renders `{analytics.length}` under **"total Clicks"** — so any link with >30 clicks silently shows `30` instead of `analyticsData.totalItems` (or `utm_view`).
2. **Duplicate/confusing KPI labels:**
   - Currently renders both `interactions` (`utmView`) and `total Clicks` (`analytics.length`) with zero explanation of the difference. Should clarify **All-Time Clicks** (`utm_view`) vs **Recorded Events** (`analyticsTotalItems`) + **Top Country / Top Browser** summary chips.
3. **Subdomain ignored in display, copy, and QR code:**
   - Hardcodes `sptfy.in/${shortIdDisplay}` and derives `shortIdDisplay` on `onMount` from `$page.url.pathname` instead of using `data.slug` and `data.subdomain` (`formatShortUrlParts`), breaking links created on `playlist.sptfy.in`, `track.sptfy.in`, `artist.sptfy.in`, etc.
4. **No destination preview or link metadata:**
   - `+page.server.js` returns `from` (the destination Spotify URL), yet `+page.svelte` never displays it! Users checking stats cannot see _what_ track/playlist/album the slug points to.
5. **Empty-state table `colspan="2"` bug:**
   - Table has 4 columns (`country`, `browser`, `os`, `date`), but the empty row uses `colspan="2"`.

### Performance & Code Hygiene Issues

6. **4× redundant `new UAParser(ua)` instantiations per row on every reactive update:**
   - Each table row calls `getBrowserIcon(ua)`, `getBrowserLabel(ua)`, `getOsIcon(ua)`, and `getOs(ua)` separately — instantiating `UAParser` 4 times per row (24× per page render). Parsing once on the server (or memoizing per row) eliminates client CPU churn and shrinks the client bundle by removing `ua-parser-js` from the browser chunk entirely!
7. **Dead & placeholder UI:**
   - Hardcoded orange banner: `"this is an Upcoming Feature! you shouldn't be here (。_。)"`.
   - Unused empty `<Dialog.Root>` embedding a Ko-fi iframe (`#kofiframe`) with an empty trigger.
   - Unused `scrollHere`, `fullShortURL` toggle, `debugToastVisible` panel, and unreachable `{#if !visible}` skeletons inside an outer `{#if visible}` block.
8. **Duplicate QR Drawer implementation:**
   - Re-implements ~95 lines of Drawer + download logic instead of reusing `src/lib/components/home/qr-drawer.svelte`.
9. **Missing pagination beyond first 30 rows:**
   - Client paginates 6 rows at a time over only 30 fetched rows. Switching to URL query or lightweight `/api/links/[slug]/analytics?page=N` (or fetching page-by-page from PocketBase using `idx_analytics_author_created`) enables real history browsing without over-fetching.

---

## 2. Target UX & Feature Spec

### A. Visual Redesign (Home / Login Design Language)

- **Hero Link Card (`rd-squircle rd-shadow-panel rounded-2xl border border-border bg-card`):**
  - Left: Spotify content-type badge (`getSpotifyTypeMeta(from)`), canonical short URL (`formatShortUrlParts` in `font-jak-display ss03`), destination Spotify link preview strip (title/cover art via `/api/preview` or clean URL fallback), created date.
  - Right: Tactile action cluster — **Copy**, **QR Drawer** (reusing `$lib/components/home/qr-drawer.svelte`), **Open Link**, and **Share Stats**.
- **KPI Strip (4 tactile summary pills/cards):**
  - **Total Clicks** (`utm_view`, highlighted in `bg-rd-yellow` / `text-primary`)
  - **Logged Events** (`totalEvents` from `analytics.totalItems`)
  - **Top Country** (flag + full country name via `Intl.DisplayNames(['en'], { type: 'region' })`)
  - **Top Platform** (top browser + OS icon)
- **Mini Aggregate Breakdown Row (collapsible or side-by-side cards):**
  - Compact progress bars for **Top Countries**, **Browsers**, and **Operating Systems** computed over recent events (or server-aggregated SQL in a PocketBase hook when volume grows).

### B. `sptfyin-pb6`: Analytics Table Enhancements (Tooltips + View Modes)

1. **Country Hover Tooltips:**
   - Use `Intl.DisplayNames(['en'], { type: 'region' })` to resolve ISO-2 codes (`US` → `United States`, `ID` → `Indonesia`, `GB` → `United Kingdom`, fallback `Unknown`).
   - Wrap country flag/code cells in accessible tooltip triggers (`title` + Shadcn/Bits Tooltip component) so hovering/focusing reveals the full country name and ISO code.
2. **View Mode Toggle (`Detailed` vs `Icon-Only`):**
   - Tactile segmented pill toggle (`rd-tab-active` / `rd-tab-inactive`) in the Analytics card header, persisted in `localStorage` (`sptfyin_stats_view_mode`):
     - **Detailed mode (default on desktop):** 4 columns — Country (flag + name/code + tooltip), Browser (icon + label), OS (icon + label), Date (relative + full timestamp tooltip).
     - **Icon-Only mode (great for mobile & dense scanning):** Compact 2-column or tight 4-icon row showing **Country flag + Browser icon + OS icon** (each with clear hover/focus tooltip showing full label) alongside the timestamp.
   - Switching modes **preserves the active page**, page size, and never refetches data.
3. **Improved Pagination & Empty/Error States:**
   - Fix `colspan="4"` empty state with a friendly tactile illustration + `"share this link to start seeing clicks"`.
   - Page indicator (`page X of Y • showing A–B of N events`) with tactile `prev` / `next` buttons.

---

## 3. Data & Architecture Improvements

### Server-Side Parsing (`+page.server.js`)

- Return normalized link metadata from `viewList` (or `random_short`):
  - `slug`, `subdomain`, `from`, `utmView`, `created`
- Parse `utm_userAgent` **once on the server** (or in a small pure helper `src/lib/server/ua-summary.js`) into structured rows:
  ```js
  {
  	(id,
  		countryCode, // normalized 2-letter lowercase or 'un'
  		countryLabel, // full country name via Intl.DisplayNames
  		browserName, // e.g. 'Chrome'
  		browserIcon, // iconify icon id
  		osName, // e.g. 'Android'
  		osIcon, // iconify icon id
  		created);
  }
  ```
- Return `analyticsTotalItems` (`analyticsData.totalItems`), `analyticsPage`, `analyticsTotalPages`, and server-computed mini breakdowns (`topCountries`, `topBrowsers`, `topOs`).
- Remove `ua-parser-js` from the client bundle of `[slug]/s/+page.svelte` (faster hydration & smaller JS payload!).

### Query & Index Performance

- Verify `idx_analytics_author_created` (added in migration `1794000000_add_analytics_indexes.js`) backs `filter: 'author = {:recordId}', sort: '-created'` in `O(log N)`.
- Support server-side pagination via `?page=N` (e.g., `perPage = 10`, clamped `1..50`) so links with thousands of clicks remain fast and browsable beyond 30 rows.
- Add short edge cache header (`Cache-Control: public, max-age=15, s-maxage=30`) on non-mock responses to protect PocketBase from burst traffic on viral links.

### Privacy & Security

- Zero `{@html}` anywhere in the route (already cleaned up in DX pass; keep enforced).
- Never expose raw IP addresses or full user-agent strings to the client—send only parsed browser/OS family labels and country codes.
- Validate `slug` format before querying PocketBase; return clean 404 when not found.

---

## 4. Phased Implementation Plan

### Phase 1 — Server Helper & Data Accuracy (~1 PR)

- [ ] Extract pure helper `src/lib/analytics-parser.js` (country code → flag/label via `Intl.DisplayNames`, UA → `{ browserName, browserIcon, osName, osIcon }`, mini breakdown aggregator) + full Vitest unit tests.
- [ ] Update `src/routes/[slug]/s/+page.server.js`:
  - Return `slug`, `subdomain`, `from`, `created`, `utmView`, `analytics` (pre-parsed), `pagination` (`page`, `perPage`, `totalItems`, `totalPages`), and `breakdowns` (`countries`, `browsers`, `os`).
  - Support `?page=N` server pagination + `?mock=1` local preview mode.
  - Add `src/routes/[slug]/s/page.server.test.js` covering 404, pagination, mock mode, and pre-parsed payloads.

### Phase 2 — Redesign UI & `sptfyin-pb6` Table Modes (~1 PR)

- [ ] Rebuild `src/routes/[slug]/s/+page.svelte` using the home/login tactile redesign tokens:
  - Remove `"Upcoming Feature"` banner, dead Ko-fi dialog, and dead debug toggles.
  - Hero panel with canonical `formatShortUrlParts` URL, Spotify content badge, destination preview card, Copy, Open, Share, and reused `QrDrawer`.
  - 4-card KPI strip + compact breakdown bars.
  - Analytics table with **Detailed / Icon-Only** toggle (`sptfyin-pb6`), hover/focus tooltips on country flags, browser icons, and OS icons, fixed `colspan="4"` empty state, and preserved pagination across view modes.
- [ ] Verify desktop + mobile layouts, `pnpm test`, `pnpm lint`, `pnpm build`.

### Phase 3 — Optional Follow-up (Ties into Issue #21 / Advanced Analytics)

- [ ] Add PocketBase SQL aggregation hook `GET /api/sptfyin/link-stats/{slug}` for all-time click time-series charts (LayerChart `AreaChart`, matching `/@/admin`) and owner-only CSV export.
- [ ] Add referrer / UTM source breakdown once captured by redirect analytics.
