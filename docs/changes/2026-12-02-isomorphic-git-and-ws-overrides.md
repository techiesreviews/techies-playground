# isomorphic-git 1.38.8 and ws 8.23.0 overrides

- Date: 2026-12-02
- Owner: claude-lead
- Status: complete
- Disposition: kept
- Related version: unreleased
- Related commit/issue: supersedes the isomorphic-git 1.38.6 override in [2026-11-20-playground-release-sync-and-security-checks.md](2026-11-20-playground-release-sync-and-security-checks.md)

## Context

Every deploy runs `npm audit --audit-level=high` before it deploys. From 2026-12-01 it failed with six high findings, so the preview deploy of `dev` skipped both deploy jobs (runs 46711518126 and 46861645986). Two new advisories caused them:

- isomorphic-git `<1.38.8`: GHSA-pvh8-4vwp-j58p (arbitrary file write via symlink) and GHSA-6fxm-h49m-4fg3 (NTFS alias bypass, `<=1.38.6`). The existing override held it at 1.38.6.
- ws `>=8.0.0 <8.23.0`: GHSA-37g9-w4hg-h9qr (memory exhaustion via unbounded pong responses), reached through Wrangler 4.155.0's Miniflare, which pins ws 8.21.0.

## Hypothesis and success criteria

Overriding isomorphic-git to 1.38.8 and ws to 8.23.0 clears the audit without changing behaviour. Success: `npm audit --audit-level=high` reports 0 vulnerabilities, unit tests and the build pass.

## Options considered

- `npm audit fix --force`: rejected; it would downgrade Wrangler to 3.107.3 and the Playground packages to 3.1.16.
- Wait for upstream releases: rejected; deploys stay blocked meanwhile.

## Implementation or prototype

`package.json` overrides: `isomorphic-git` 1.38.6 → 1.38.8, new `ws` 8.23.0. `package-lock.json` resolves the single copy of each to the override.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local, Node 22 | `npm audit --audit-level=high` before | High findings | 6 high (isomorphic-git, ws and their parents) | Run check |
| Local, Node 22 | `npm audit --audit-level=high` after | 0 | found 0 vulnerabilities | Run check |
| Local | `kit unit`, `npm run build`, `node scripts/check-playground-advisories.mjs` | Pass | 446/446, built, no advisory for 3.1.65 | Run check |

## Result

The audit passes; nothing else changed.

## Disposition and rationale

Kept: patch-level bumps of a library and a dev-only tool dependency.

## Documentation impact

`docs/architecture.md` security paragraph names both overrides. No changelog entry: launcher users see nothing new.

## Follow-ups and open questions

- Remove the `ws` override once Miniflare's own ws pin is 8.23.0 or newer; the release sync drops only overrides that `@wp-playground/storage` settles, so this one must be removed by hand.
