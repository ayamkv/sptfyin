# Mobile search and performance audit

Owner: @ayamkv
Last updated: 2026-12-19
Audience: maintainers
Status: baseline before SEO changes

## Production sample

One warm-cache Chromium navigation to https://sptfy.in/ at 390 × 844, with no CPU or network throttling. This is a desktop browser with a mobile viewport. The PageSpeed API returned HTTP 429. Use the mobile Core Web Vitals report in Search Console to validate the 75th percentile over 28 days.

| Measurement                        | Observed                                                          |
| ---------------------------------- | ----------------------------------------------------------------- |
| Time to first byte                 | 467 ms                                                            |
| First and largest contentful paint | 736 ms, homepage wordmark                                         |
| Layout shift                       | 0.011, one shift in the form section                              |
| Long tasks                         | One 88 ms task                                                    |
| Interaction sample                 | Longest event duration 88 ms across Recents and closing Customize |

The interaction sample is too small to establish field INP. The lab results alone cannot explain a ranking change.

## Next experiments

1. Four Fixel weights total about 315 KB encoded, plus 22 KB for the wordmark. These fonts were cached. Compare cold loads with fewer weights or a subset that preserves supported languages. Check text wrapping and glyph coverage.
2. Record the form while verification appears and disappears. Check whether reserving space reduces the measured shift without hiding the second recent link on small screens.
3. Profile the 88 ms main-thread task before changing hydration. Repeat with a midrange phone and slower connection. Target field LCP at or below 2.5 s, INP at or below 200 ms and CLS at or below 0.1.

## After deployment

- Check that www redirects pages and short links to the same path and query on the apex host. The SvelteKit hook serves these redirects. Static assets, robots.txt and the sitemap bypass the hook and can be served on both hosts. Keep their sitemap URLs on the apex host. A redirect for all assets would require a Cloudflare zone rule.
- Verify the live robots file includes the sitemap after Cloudflare adds its own directives. Submit https://sptfy.in/sitemap.xml to Search Console and inspect the homepage canonical.
- Compare the same 28-day windows for branded terms and Spotify shortener searches separately. Segment by country and device before attributing a change to this release.
