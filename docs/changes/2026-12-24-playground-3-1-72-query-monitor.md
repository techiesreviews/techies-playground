# Playground 3.1.72, so Query Monitor 4.2 works

- Date: 2026-12-24
- Owner: Claude Opus 5.6 (front door)
- Status: complete
- Disposition: kept
- Related version: 0.15.1
- Related commit/issue: IDEA-38

## Context

With Query Monitor in the setup, every WordPress admin page stopped with "class QM_PHP does not have a method vendor_nope". It showed in a try on the live site on 2026-12-24.

Playground's own SQLite plug-in starts Query Monitor early and looked for `vendor/autoload.php`. Query Monitor 4.2.0 (2026-12-08) no longer has that file, nor the `vendor_nope` function that the plug-in then calls. WordPress fixed the plug-in on 2026-11-27, and Playground 3.1.72 has the fix.

## Implementation

`node scripts/sync-playground-release.mjs`: Playground 3.1.65 to 3.1.72, app 0.15.1. It also drops the `isomorphic-git` override, which the new packages no longer need.

Playground 3.1.72 also ships WordPress 7.2 as a release of its own, which took the Playground host to 21,327 files. Cloudflare's Free plan allows 20,000, so the preview deploy stopped. `scripts/prepare-playground-host.mjs` now keeps the newest six WordPress releases complete and slims the older ones the way beta already was: the archive, the static ZIP, the asset list and the minified CSS, JavaScript and fonts stay, and Playground loads the rest from the ZIP after the first page. The script finds the releases itself, so the next one needs no edit here.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual |
| --- | --- | --- | --- |
| Playground command line, PHP 8.3, WordPress latest | Install Query Monitor from WordPress.org and list the callbacks on `all_admin_notices`, on 3.1.65 | the live fault | "QM 4.2.0 notices: QM_PHP::vendor_nope", exit 1 |
| Same, 3.1.72 | Same | no such callback | exit 0 |
| Node 24 | `npm test`, `npm audit --audit-level=high`, `scripts/check-playground-advisories.mjs`, `scripts/playground-boot-check.mjs` | pass | pass |
| Host folder from the real 3.1.72 build (deploy run 51665192187) | `node scripts/prepare-playground-host.mjs` | under 20,000 files | "Prepared 16850 files"; WordPress 6.3 to 6.6 slimmed, 6.7 to 7.2 complete |

## Limits

The start check in the update workflow installs no plug-ins, so it does not notice a fault like this one.

On WordPress 6.3 to 6.6 an image or an unminified style can arrive a moment after the first page, as on beta.
