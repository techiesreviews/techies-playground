# Show rejected saves after a vault list refresh

- Date: 2026-12-15
- Owner: Codex
- Status: complete
- Disposition: kept
- Related version: 0.14.8
- Related issue: TOOLS-623

## Context and decision

This extends the [shared unlock fix](2026-12-15-theme-license-r3-fixes.md). Refreshing the list after another tab won a write race could close the form and hide the failure. Leaving the stale form editable would invite another rejected save. Add and Replace now discard the unsaved value and show a warning with Cancel. The verification effect skips that state. Successful unlock clears the password error. The focus effect follows verification.

## Tests and evidence

On Node 24 the mounted form harness failed five new cases before the change (6/11 passed). Both stale saves, both focus checks and the shared unlock warning passed after the change. Agent Kit affected tests passed 93/93, full tests passed 462/462 and the production build succeeded. The harness simulates parent refresh and field refs. The separate vault tests cover storage preservation. Real two-tab interaction needs a browser check. Automated UX could not start because this project lacks a feature list.
