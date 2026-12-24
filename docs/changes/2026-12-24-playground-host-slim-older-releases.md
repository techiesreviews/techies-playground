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

## Limits

- On WordPress 6.3 to 6.6 an image or an unminified style can arrive a moment after the first page, as on beta.
- No browser has opened a slimmed release yet: the preview deploy has to pass first. WordPress 6.4 and 6.6 are opened on the preview before this goes live.
