# Remove setup hints

- Date: 2026-12-27
- Owner: remove-hints-apps
- Status: complete
- Disposition: removed
- Related version: 0.16.1
- Related commit/issue: follows a9b9ad5

## Context

Instructions repeated the actions on settings, package searches and empty lists.

## Hypothesis and success criteria

People can still find the setup controls and see why checks are waiting without reading instructions.

## Options considered

Leaving the text took extra space on phones. Short labels and the existing buttons cover the same actions.

## Implementation or prototype

Removed setup, upload, recipe, license and preview instructions. Kept warnings, privacy notices, package details and the score guide. The Checks panel shows the active license count.

## Tests and evidence

| Environment | Procedure | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Chromium, local data | Open advanced settings, saved recipes, past spin-ups and themes at 390 and 1280 pixels | Controls fit both widths | Page width matched each viewport. Choose plugins stayed available. | Local screenshots in .scratch |
| Linux | Agent Kit affected tests and build | Pass | 238 tests passed and the build finished | Agent Kit unit log |

## Result

Empty lists show their status without a second paragraph.

## Disposition and rationale

Removed the instructions because the controls already name the actions.

## Documentation impact

Updated the rebuild guide, test guide, tests, changelog and package versions.

## Follow-ups and open questions

The local browser check did not launch WordPress or unlock a real vault.
