# Keep storage failures visible when the list cannot reload

- Date: 2026-12-15
- Owner: Codex
- Status: complete
- Disposition: kept
- Related version: 0.14.10
- Related issue: TOOLS-623

## Context and decision

The [inline unlock change](2026-12-15-theme-license-r5-fixes.md) handled competing saves. If the browser also failed to read storage after a failed write, verification closed the form. Now the form clears the value and keeps a warning visible without requiring another read. Password entry and vault reset retain their own recovery paths. Deferred focus returns check for the Licenses dialog before moving focus to the page.

## Tests and evidence

The mounted harness failed four storage cases and two focus cases before the fix (15/21). After the fix, all 22 passed including a control for ordinary Cancel. Agent Kit passed 104 affected tests, all 473 tests and the build. The harness simulates storage failure. Automated UX could not run because docs/agents/features.md is missing.
