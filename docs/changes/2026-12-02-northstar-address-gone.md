# The /northstar address is gone (404, no redirect)

- Date: 2026-12-02
- Owner: claude-lead (Claude Opus 5.5)
- Status: complete
- Disposition: removed
- Related version: 0.14.3
- Related commit/issue: branch `remove-northstar-redirect`; supersedes the redirect in [2026-12-02-northstar-page-removed.md](2026-12-02-northstar-page-removed.md)

## Context

After the practice page was removed, `/northstar` and `/northstar/` redirected (301) to the Melapress course on `csm.techies.review`. Lex asked the same day for `play.techies.tools/northstar` to be removed entirely: "It should not exist. I want csm.techies.review to be the course thing." No saved video description or post uses `play.techies.tools/northstar`; they link to `tchs.li/northstar`, which points at the course.

## Hypothesis and success criteria

- `/northstar` and every path under `/northstar/` answer 404 with the usual security headers, no `Location`, and without reaching the asset binding (so the SPA fallback never shows the launcher there).
- Addresses that only start with `northstar` (`/northstarter`) still reach the app.

## Options considered

- Keep the 301: Lex does not want the address to exist.
- Let the SPA fallback answer: the launcher would appear at `/northstar`, so the address would still seem to exist.
- 410 Gone: same effect for visitors; 404 matches the rest of the web and needs no explanation.

## Implementation or prototype

- `worker.js`: `isRemovedNorthstarPath()` answers `/northstar` and `/northstar/*` with a plain-text 404 before the asset binding; security headers are added as for every other response.
- `scripts/launcher-worker.test.mjs`: the redirect test is replaced with a 404 test on both hosts (GET and HEAD, with a query, the old Blueprint and index paths, binding never called).
- Changelog 0.14.3 in `src/App.jsx`; `package.json` and `package-lock.json` at 0.14.3.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Node test runner | `node --test scripts/launcher-worker.test.mjs` with the new test, before the Worker change | The 404 test fails | Fails: `301 !== 404` | Executed |
| Node test runner | Same, after the change | All pass | 6 tests, 6 pass, 0 fail | Executed |
| Node test runner | `npm test` | Pass | 437 tests, 437 pass, 0 fail | Executed |

## Result

`play.techies.tools/northstar` no longer exists; the course is only on `csm.techies.review`. A browser that followed the 0.14.2 redirect may remember it (a 301 is cached), which still lands on the course.

## Disposition and rationale

Removed, at Lex's request.

## Documentation impact

`docs/architecture.md`, `docs/rebuild-spec.md`, `docs/testing.md`, this record and its README line; changelog and version 0.14.3.

## Follow-ups and open questions

- None.
