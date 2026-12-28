# ZIP uploads, saved sites and vault resets

- Date: 2026-12-28
- Owner: Playground
- Status: complete
- Disposition: kept
- Related version: 0.16.3
- Related work: [Recipe replacements](2026-12-28-recipe-replacement.md), 01aa454 and b1b5872

## Context and success criteria

Someone can switch recipes while ZIPs wait, use similar names for separate sites or close Licenses before a reset finishes. Each upload should stay with its original draft and site. Each saved environment should reopen by its full name and versions. Only the browser can confirm when a reset finishes.

## Options and implementation

Keeping ZIPs in browser storage lets people select them later without repeating an upload. Each batch checks its original destination before selecting or installing packages.

Keeping existing folders lets people resume earlier sites. The launcher records the owner separately and asks about an earlier site once when a name uses characters outside English letters, digits, spaces and hyphens. History uses the same full identity.

The tab tracks a reset independently of the panel. It pauses writes and shows the browser's final answer when Licenses is open or reopens.

## Tests and evidence

Agent Kit ran the Node tests. The new tests failed before each change.

| Check | Expected | Observed |
| --- | --- | --- |
| `kit unit src/lib/package-upload.test.js` | Each drop keeps its original destination | 7 passed |
| `kit unit src/lib/{playground-persistence,spinup-history}.test.js src/launcher-actions.test.js src/theme-license-launch.test.js` | Separate sites and history, both answers remembered | 66 passed |
| `kit unit src/lib/license-vault.test.js src/theme-license-{privacy,lifecycle}.test.js` | Wait for success or error and pause writes | 36 passed |
| `kit unit --affected` | All affected tests pass | 141 passed |
| `kit unit` with Chromium unavailable | Run all tests that need no browser | 499 passed, 16 Chromium checks skipped, 0 failed |

## Result and documentation

Kept. The tests cover the queue, storage decisions and reset events. See [state machines](../state-machines.md), [data contracts](../data-contracts.md), [architecture](../architecture.md) and the 0.16.3 release notes. The Node results do not cover a live WordPress launch or interactions between real tabs.
