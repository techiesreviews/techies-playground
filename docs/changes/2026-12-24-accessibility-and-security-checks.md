# Accessibility and security in the Checks panel

- Date: 2026-12-24
- Owner: Claude Opus 5.6 (front door)
- Status: complete
- Disposition: kept
- Related version: 0.15.0
- Related commit/issue: IDEA-38

## Context

The Checks panel only measured speed and errors. Lex, 2026-11-21: "Later we could add more checks based on accessibility, security etc."

## Hypothesis and success criteria

One row each, in the panel as approved, names real problems with the fix, and stays silent on WordPress's own screens.

## Options considered

- axe-core in the WordPress frame: finds more (colors too), but adds a large script and runs inside the measured site.
- A row per kind of problem: 12 more rows in an overview that is meant to be short.
- One row per subject, read from the HTML the measurement already returns (chosen): no extra request, no new dependency.

## Implementation or prototype

`src/lib/page-review.js`, two rows in `LIMIT_ROWS`, and `home` and `admin` in the measurement. See `docs/rebuild-spec.md` for what counts.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Node 24, Chromium 159 | `npm test` | all pass | all pass | `scripts/page-review.test.mjs`, `src/lib/checks.test.js` |
| Chromium, preview Playground host, WordPress latest, Query Monitor | Open Plugins, Posts, General Settings, Profile, Add Post, Add User and Themes | nothing found | nothing found | run by hand |
| Same | Open a page made with deliberate faults | each fault named | 5 accessibility and 3 security problems named | run by hand |
| Same | Open the sample post | nothing found | first run: the theme's search button, which WordPress names with a script (`data-wp-bind--aria-label`); now counted as named | run by hand |
| Node 24, Chromium 159 | `npm test`, after the release review | Query Monitor and the toolbar are left out of the search for keys; an unread page shows "not checked" and no count; parts with WordPress's classes `hidden` and `hide-if-js` are left out; an own `http` address counts on an https site; 5,000 labelled fields are read within 1.5 seconds | all pass; the 5,000 fields took about 50 ms | `scripts/page-review.test.mjs`, `src/lib/checks.test.js` |

## Changes after the first version

- The search for keys leaves out the developer tools, because only a signed-in developer sees them.
- When the page cannot be read, the numbers stay and both new rows say that the Playground could not read it.
- Styles are not read, so a part that a theme hides in another way can still be named, and a part with the class `hidden` that a style shows after all is missed.

## Result

Works on real pages. It cannot see colors, keyboard use, parts added by scripts, or how a plugin handles a request; the panel says so.

## Disposition and rationale

Kept: it answers the request in the approved panel without a new dependency.

## Documentation impact

`CONTEXT.md`, `docs/rebuild-spec.md`, `docs/architecture.md`, `docs/data-contracts.md`, `docs/testing.md`. The article behind More information does not describe these two rows yet.
