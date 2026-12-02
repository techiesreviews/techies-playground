# Design report lists keep their list role (TOOLS-507)

- Date: 2026-12-01
- Owner: fleet-builder
- Status: complete
- Disposition: kept
- Related version: unreleased (local report only; no changelog entry)
- Related commit/issue: TOOLS-507

## Context

The local design report (`scripts/design-report.mjs`) styles every `ol` and `ul`
with `list-style: none` (`scripts/design-report.css`). Safari drops the list role
from such lists, so VoiceOver stopped announcing "list, N items" for the misses,
the plugin times and the block mix. The [Northstar page](2026-11-30-northstar-practice-page.md)
already fixed the same problem with `role="list"`.

## Hypothesis and success criteria

Adding `role="list"` to every marker-less list in the report output restores the
list role and its count in Safari with VoiceOver, without changing the look.
Success: each rendered `ol`/`ul` without markers carries `role="list"`, a unit test
fails before the change and passes after it, and the browser report check stays green.

## Options considered

- Leave unchanged: rejected; VoiceOver users lose the item count.
- Restore visible markers: rejected; it changes the approved TOOLS-450 layout.
- `role="list"` on the lists: chosen; same fix as the Northstar page, no visual change.

## Implementation or prototype

`missesSection` (`<ol role="list">`), `pluginCard` (`<ul class="plugins" role="list">`)
and `mixSection` (`<ul class="mix-list" role="list">`) in `scripts/design-report.mjs`.
The speed bars (`<ul class="runs" role="img">`) are one labelled picture and keep
`role="img"`, so screen readers hear a single label with every try's time.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local, Node 24 | New test "every list without markers keeps its list role" in `scripts/design-runner.test.mjs`, before the change | Fails | Failed: `<ol> keeps its role` | Executed |
| Local, Node 24 | `scripts/agents/kit unit --affected`, after the change | All pass | `RESULT: ok unit 22/22 (1 files)` | Executed |
| Local, Chromium | `node scripts/design-report-check.mjs .scratch/design-report-check` | Report check green | `RESULT: ok design-report-browser 12 layouts; offline fonts/images; controls; counters` | Executed; generated `report.html` has `<ol role="list">`, `<ul class="plugins" role="list">`, `<ul class="mix-list" role="list">` |
| Safari with VoiceOver | Not run | — | — | Not run on a Mac; the fix follows the Northstar page pattern |

## Result

All three marker-less lists in the report output now carry `role="list"`; the speed
bars stay one labelled picture. No visual change.

## Disposition and rationale

Kept: a one-attribute fix per list, covered by a unit test, with no change to the look.

## Documentation impact

`docs/design-runner.md` (report description) and `docs/testing.md` (unit test coverage)
name the list roles. No changelog entry or version bump: the report is a local tool,
not part of the site.

## Follow-ups and open questions

- None.
