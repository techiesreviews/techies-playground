# Keep safety notices and remember the debug log choice

- Date: 2026-12-27
- Owner: remove-hints-apps
- Status: complete
- Disposition: reworked
- Related version: 0.16.2
- Related commit/issue: [PR 111](https://github.com/techiesreviews/techies-playground/pull/111)

## Context

The [shorter forms](2026-12-27-remove-setup-hints.md) lost two notices. The debug log checkbox also looked active when WordPress could not use it.

## Hypothesis and success criteria

Someone dragging a ZIP can see where it stays. Someone opening a preview knows the original tab must stay open. The log checkbox shows whether logging can run.

## Options considered

Clearing the log choice would lose a saved preference. Keeping the checkbox active would let people select a setting that has no effect.

## Implementation or prototype

The drop area and preview banner keep their notices. The launcher disables the log checkbox when debug mode is off. The recipe retains the choice.

## Tests and evidence

| Environment | Procedure | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local Chromium, 390 and 1280 pixels | Select logging and turn debugging off and on | Disable logging and restore the choice | Before the fix the checkbox stayed active. Afterward it became unavailable and unchecked, then checked again. | Local screenshots in .scratch |
| Local Chromium | Drag a test ZIP and open a preview with a local stand-in for WordPress | Both notices appear | Both appeared. Ending the original session replaced the frame with the unavailable message. | Local screenshots in .scratch |
| Node | Run the three new checks, then the affected suite | Fail before the change and pass after it | All three failed first. All 241 affected tests then passed. | Agent Kit unit logs |

## Result

The controls reflect the effective settings and the two notices stay visible where they matter.

## Disposition and rationale

Reworked the shorter forms to preserve privacy and prevent losing the preview.

## Documentation impact

Updated the rebuild and test guides, version reference, changelog, package files and setup tests.

## Follow-ups and open questions

The local preview check used a test frame. It did not launch WordPress.
