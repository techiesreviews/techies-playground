# Keep inline save results visible and focus inside Licenses

- Date: 2026-12-15
- Owner: Codex
- Status: complete
- Disposition: kept
- Related version: 0.14.9
- Related issue: TOOLS-623

## Context and decision

The [earlier warning fix](2026-12-15-theme-license-r4-fixes.md) covered an unlocked vault. Unlocking during a save also triggered a list check that could close the form before the write failed. The form now clears password fields on unlock and waits for the write result before checking the list. An open Licenses dialog retains focus. If unlocking removes the focused control, the Close button takes focus.

## Tests and evidence

The mounted harness failed four new Add and Replace checks before the fix (11/15). It passed 15/15 afterward, including delayed write failures and shared unlock. Agent Kit passed 97 affected tests, all 466 tests and the production build. Real keyboard focus and two-tab checks require browser verification. Automated UX could not start because docs/agents/features.md is missing.
