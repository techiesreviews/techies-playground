# Shared license session and replacement lifecycle

- Date: 2026-12-15
- Owner: Codex
- Status: complete
- Disposition: kept
- Related version: 0.14.7
- Related issue: TOOLS-623

## Context and decision

The open replacement form kept a separate unlock state and captured names could outlive a vault reset. Duplicate labels put their distinguishing number beyond the visible portion of a narrow native chooser. Keeping that behavior would leave replacement unusable after unlocking through Licenses and could expose obsolete names.

The form now follows the shared session key. Before rendering saved names, it rereads metadata and verifies the captured package records, IDs, names and creation dates. Each session read has a cleanup guard and checks its key. Lock notifications immediately invalidate and close replacement forms, even when the session was already locked. This also covers Reset, which locks before deleting the vault. The existing transactional save checks remain unchanged. Duplicate labels use the same number-first format in the manager and chooser.

## Executed evidence

- Hook-level mounted form tests keep state, subscriptions and effect cleanup across renders. They cover shared unlock and selected replacement, reset while already locked, recreated vault membership, late old-session reads and changed metadata. Baseline fails; corrected code passes. This harness is not a browser DOM substitute.
- Disposable incognito T3 browser on localhost:4173: uploaded the committed demo ZIP, created two synthetic equal-name theme keys, reloaded locked, left Replace mounted, unlocked through the actual Licenses form, and observed chooser and key field without another password. Native select actions selected both choices at 320px. Their closed values began with `1 · ` and `2 · `; the first prefix measured 14.45px within 133px available text width in the 209px control, with its center hit target unobstructed. A trusted type/click saved choice 2. IndexedDB metadata verified only that selected ID changed and the other ID survived.
- Browser then opened Replace, locked and confirmed its removal; reopened while locked; sent another Lock, reset and recreated an empty vault. Old form and choices did not return. No real key, activation, WordPress launch or vendor call occurred.
- Affected units passed 88/88, full units passed 457/457 and the production build succeeded. UX cannot run because this project has no `docs/agents/features.md`; no UX pass is claimed.

## Documentation impact and limits

Current context, rebuild specification, architecture, data contracts, testing guide, demo instructions, changelog and versions updated. Supersedes the [R2 record](2026-12-15-theme-license-r2-fixes.md) for label placement and form lifecycle evidence, without changing its prior recorded outcomes. Existing vault, launch isolation and archive inspection tests remain required. Independent review, PR, deployed preview and landing belong to the parent. Browser tab closed and server stopped. Firefox, Safari and larger-text browser runs were not repeated for this correction.
