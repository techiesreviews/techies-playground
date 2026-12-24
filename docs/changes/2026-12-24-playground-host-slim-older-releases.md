# Older WordPress releases slimmed on the Playground host

- Date: 2026-12-24
- Owner: Claude Opus 5.6 (front door)
- Status: complete
- Disposition: kept
- Related version: 0.15.1
- Related commit/issue: IDEA-38

## Context

[Playground 3.1.72](2026-12-24-playground-3-1-72-query-monitor.md) also ships WordPress 7.2 as a release of its own. That took the Playground host to 21,327 files. Cloudflare's Free plan allows 20,000, so the preview deploy stopped (run 51665192187). Every new WordPress release would add about 2,000 more.

## Implementation

`scripts/prepare-playground-host.mjs` keeps the newest six WordPress releases complete. It slims the older ones the way it already slimmed beta: the archive, the static ZIP, the asset list and the minified CSS, JavaScript and fonts stay, and Playground loads the rest from the ZIP after the first page. The script finds the releases itself, so the next one needs no edit here.

This extends the beta-only rule in [2026-11-14-self-hosted-playground.md](2026-11-14-self-hosted-playground.md). Offline-list files still always stay.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual |
| --- | --- | --- | --- |
| Node 24 | `node --test scripts/prepare-playground-host.test.mjs` | pass | 22 pass, 0 fail |
| The real 3.1.72 build from run 51665192187 | `node scripts/prepare-playground-host.mjs` | under 20,000 files | "Prepared 16850 files"; WordPress 6.3 to 6.6 slimmed (about 700 files each), 6.7 to 7.2 complete |
| Preview launcher (`3ccf9a4`), Chromium 1440x900, WordPress 6.3.15 without plug-ins | Launch, then open Plugins, Dashboard and Settings | styled from the first page, no error | First page styled after 8.8 s, with menu, icons and styles; all pages work; no error in the console, no response of 400 or higher |
| Same, WordPress 6.4.15 with Query Monitor | Same | same | 10.6 s, same result |
| Same, WordPress 6.6.12, with and without Query Monitor | Same | same | 16.1 s and 15.6 s (three starts at once), same result |
| Production launcher (complete 6.3 files), WordPress 6.3.15 | Same | the comparison | 11.7 s; the same pictures missing (only Gravatar profile pictures, which load late) and the same requests stopped as on the preview |

## Limits

- On WordPress 6.3 to 6.6 an image or an unminified style can arrive a moment after the first page, as on beta.
- The time until the last file arrived from the ZIP was not measured. A saved site was not opened again after a restart of the browser.
