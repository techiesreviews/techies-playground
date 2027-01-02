# Miniflare now uses ws 8.23.4

- Date: 2027-01-02
- Owner: GM
- Status: complete
- Disposition: kept
- Related version: unreleased
- Related commit: `92e060e` (TOOLS-639)

## Context

The [December override](2026-12-02-isomorphic-git-and-ws-overrides.md) installed ws 8.23.0.
Four newer advisories cover that version. The last two affect versions through 8.23.3
([GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w)
and [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525)).

## Hypothesis and success criteria

Updating ws alone should clear all high warnings and keep the launcher tests passing.

## Options considered

Leaving the override alone keeps the warnings. Removing it installs Miniflare’s older ws 8.21.0.

## Implementation or prototype

The [manifest](../../package.json) and [lockfile](../../package-lock.json) now select ws 8.23.4.

## Tests and evidence

| Environment | Procedure | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Node 24, before | `npm audit --json --package-lock-only` | High warnings | 3 high, 1 moderate | ws, Miniflare and Wrangler had high warnings |
| Node 24, after | `npm audit --audit-level=high --json` | No high or critical warnings | 0 high, 0 critical | Only semver remained, at moderate severity |
| Node 24, after | `npm ci --no-fund --no-audit --ignore-scripts`, then `kit deps check` with the local install | Versions match | Passed | 232 packages matched |
| Node 24, after | `npm test` through Agent Kit | Suite passes | 596 passed | 0 failed or skipped |

## Result

The audit passed. We did not deploy or test a live site.

## Disposition and rationale

Kept. Only the local Cloudflare tools need this patch.

## Documentation impact

The [architecture notes](../architecture.md) now link here. The launcher version stays the same.

## Follow-ups and open questions

This replaces the December removal advice. Remove the override only when Miniflare
installs ws 8.23.4 or newer on its own and the high severity audit still passes.
