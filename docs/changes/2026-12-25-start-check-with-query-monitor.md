# The start check runs Query Monitor, and WordPress 7.2 is in the fallback list

- Date: 2026-12-25
- Owner: Claude Opus 5.6 (front door)
- Status: complete
- Disposition: kept
- Related version: 0.16.0
- Related commit/issue: IDEA-38

## Context

Playground starts Query Monitor early with code of its own. A new Query Monitor stopped every admin page, and no check noticed: the start check in the Playground update workflow installed no plug-ins ([2026-12-24-playground-3-1-72-query-monitor.md](2026-12-24-playground-3-1-72-query-monitor.md)).

The WordPress list for when WordPress.org cannot be reached ended at 7.1.

## Implementation

- `scripts/playground-boot-check.mjs` installs Query Monitor from WordPress.org. It fails when Query Monitor did not start, or when WordPress could not call a function that waits on `admin_notices` or `all_admin_notices`.
- `npm run sync:wordpress` added WordPress 7.2 and app version 0.16.0. This replaces the open automatic pull request #96.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual |
| --- | --- | --- | --- |
| Playground command line 3.1.65, PHP 8.3, WordPress 7.2 | The new start check | fails on the fault | "WordPress admin pages would stop on: all_admin_notices: QM_PHP::vendor_nope." |
| Same, 3.1.72 | Same | passes | no problems |
| Node 24 | `npm test` | pass | pass |

## Limits

The check runs when a Playground update is prepared. A new Query Monitor release on its own does not start it.
