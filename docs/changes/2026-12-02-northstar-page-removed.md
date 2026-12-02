# Northstar practice page removed; /northstar redirects to the Melapress course

- Date: 2026-12-02
- Owner: fleet-lead-playground (Claude Opus 5.5 builder)
- Status: complete
- Disposition: removed
- Related version: 0.14.2
- Related commit/issue: branch `build/fleet-lead-playground-remove-the-northstar-practice-page`; supersedes [2026-11-30-northstar-practice-page.md](2026-11-30-northstar-practice-page.md)

## Context

`play.techies.tools/northstar` served a static practice page that opened the Northstar Computer Repair lab in the public WordPress Playground from a public Blueprint (`public/northstar/blueprint.json`, readable from any origin). The Melapress course now lives at `https://csm.techies.review/learn/melapress/`, with its own Blueprint and our `wp.techies.tools` Playground host ([2026-12-02-csm-course-embeds-playground-host.md](2026-12-02-csm-course-embeds-playground-host.md)), and `tchs.li/northstar` already points there. Lex asked on 2026-12-02 to remove the old page.

## Hypothesis and success criteria

Removing the page leaves one place for the course. Success means:

- `/northstar` and `/northstar/` answer a permanent redirect to `https://csm.techies.review/learn/melapress/`, from the Worker, so the SPA fallback never answers them and old links in video descriptions still land on the course;
- the page files and the practice Blueprint are gone from the build, and no path gets `Access-Control-Allow-Origin`;
- nothing about `LAUNCHER_ORIGINS`, `frame-ancestors` or `playground-host/` changes.

## Options considered

- Keep the page beside the course: two places with the same lab and two sets of instructions to keep in step; Lex chose removal.
- Delete the page with no redirect: old video links would show the launcher (SPA fallback) instead of the course.
- Redirect every path under `/northstar/`: not asked for; only the page address is in video descriptions. The old Blueprint path now gets the launcher's SPA fallback, which is not a Blueprint.
- 301 or 308: 301, the usual permanent redirect for links people click (GET and HEAD); both keep the method for those.

## Implementation or prototype

- `worker.js`: answers `/northstar` and `/northstar/` (any query) with `301` and `Location: https://csm.techies.review/learn/melapress/` before calling the asset binding; drops the `Access-Control-Allow-Origin` rule for `/northstar/blueprint.json`.
- Removed `public/northstar/` (`index.html`, `northstar.css`, `northstar.js`, `blueprint.json`) and `scripts/northstar-page.test.mjs`.
- `scripts/launcher-worker.test.mjs`: tests for the redirect on both hosts (GET and HEAD, with and without a query, the asset binding never called), for no CORS header on the old Blueprint path, and for `/northstarter` and `/northstar-old` still reaching the app.
- Changelog 0.14.2 in `src/App.jsx`; `package.json` and `package-lock.json` at 0.14.2.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Node test runner | `node --test scripts/launcher-worker.test.mjs` with the new tests, before the Worker change | The redirect and no-CORS tests fail | 4 pass, 2 fail: the redirect test and the no-CORS test | Executed |
| Node test runner | Same, after the change | All pass | 6 pass, 0 fail | Executed |
| Kit | `scripts/agents/kit unit --affected` | Pass | `RESULT: ok unit 6/6 (1 files)` | Executed |
| Node test runner | `npm test` | Pass | 437 tests, 437 pass, 0 fail | Executed |
| Vite build | `scripts/agents/kit build` | `dist/` has no `northstar/` | `RESULT: ok build finished`; `dist/` holds `assets`, `index.html`, `recipes` | Executed |
| Local Worker (`wrangler dev`, port 8799) | `curl` on `/northstar`, `/northstar/`, `/northstar?ref=x`, `/northstar/blueprint.json`, `/` | 301 to the course for the first three; the launcher HTML without CORS for the Blueprint path | 301 with `Location: https://csm.techies.review/learn/melapress/` for all three; `/northstar/blueprint.json` 200 `text/html` (the launcher), no `Access-Control-Allow-Origin` | Executed |

The preview and live checks after landing are in the PR text and the release report.

## Result

The old address sends visitors to the course, and the site no longer serves the practice page or the public practice Blueprint.

## Disposition and rationale

Removed. The Melapress course on `csm.techies.review` replaced the page, with its own Blueprint and our Playground host. The redirect keeps old video links working.

## Documentation impact

- `docs/architecture.md`: the Worker row, the dropped CORS header and an "Old Northstar address" section in place of the page section; the module map no longer lists `public/northstar/`.
- `docs/rebuild-spec.md`: the redirect in place of the page behaviour.
- `docs/data-contracts.md`: the public practice Blueprint paragraph removed.
- `docs/testing.md`: `northstar-page.test.mjs` removed; `launcher-worker.test.mjs` covers the redirect.
- Changelog and version 0.14.2.

## Follow-ups and open questions

- None.
