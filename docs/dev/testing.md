# Testing

Owner: @ayamkv
Last updated: 2026-12-19
Audience: developers and coding agents
Status: active

Use PowerShell 7 for local commands on Windows.

## Automated checks

Run the project checks from the repository root.

```powershell
pnpm test
pnpm build
pnpm lint
```

## Manual smoke checks

Start local PocketBase in one terminal from the repository root.

```powershell
cd pocketbase
.\start-dev.bat
```

In another terminal, run `pnpm dev` from the repository root with the app configured for local PocketBase. Use local test accounts and disposable links. Record the browser, viewport, commit and any failed or skipped checks.

- Open `/@/recent` and `/@/top` and check that both render links or a valid empty state.
- Create a guest link, sign in using the same browser and check that the link appears once in the dashboard. Refresh and verify that you can still manage it.
- `/` loads without console error noise and can create a short link.
- A created `/<slug>` redirects to the expected Spotify URL.
- `/<slug>/s` loads stats for an existing slug and shows a useful error for a missing slug.
- `/@/login` and `/@/register` load for logged-out users and redirect away for logged-in users.
- `/@/dash/links` loads for a logged-in user, creates a link, deletes one owned link, and handles refresh/load-more without duplicate rows.
- `/@/admin` rejects non-admin users and loads metrics for an admin user.

## Homepage regression checks

- Create two guest links. Delete the older one and verify that copy and QR still target the newer link. Delete the newer one and check that both actions are disabled and neither link appears in Recents.
- At 375 × 667 and 390 × 844, check the footer links and switch between link tabs. Verify that both recent rows are reachable above the navigation without horizontal scrolling.
- With Cloudflare's failing test site key, enter a Spotify URL and custom slug. Retry verification and check both fields retain their values and submission stays disabled. With a stalled challenge, check for recovery instructions after 15 seconds. Restore the passing test key and verify successful creation.

## Known gaps

- The Vitest suite mostly mocks PocketBase and `fetch`, so it does not prove live PocketBase schema compatibility.
- There are no automated browser or E2E tests yet.
