# Preserve named theme license keys

- Date: 2026-12-15
- Owner: Codex
- Status: complete
- Disposition: reworked
- Related version: 0.14.5
- Related issue: TOOLS-623

## Context

Review found that both Add and Replace deleted every saved entry for a theme. An independent reproduction against 1c238ed saved Theme A, Theme B and an identical-slug plugin. Replacement left only the plugin and the new theme entry. This supersedes the unsafe replacement behavior in [the first record](2026-12-15-theme-license-keys.md).

## Implementation

Add never removes existing entries. Theme-row forms capture the opening record IDs. The write transaction checks that list and the current vault before saving. Replace targets one chosen record ID and verifies its package, name and creation time inside the same transaction. A stale Add or Replace rejects without changing records. Multiple named keys require a choice; replacement preserves the chosen name and every other key.

Every recipe theme change closes the unsaved form, including uploads, imports, saved recipes and history. The manager positions itself from the visible trigger, fits the layout viewport including scrollbars, moves focus inside and restores trigger focus on close. Theme rows wrap on narrow mouse layouts. Copy, Delete and deletion confirmation identify the package kind.

## Tests and evidence

- Failing first: two vault regressions failed against the original implementation, 8 passed and 2 failed. Three new UI source regressions failed against the baseline App source.
- Final focused checks: 15/15 passed. Affected checks: 79/79 passed. Full suite: 448/448 passed. Build passed with the existing large-chunk warning. Doctor passed 17/17.
- The full suite initially caught an old assertion requiring mouse rows never to wrap. That assertion now covers the supported narrow mouse layout.
- T3 Chromium used two owned incognito tabs at localhost:4187 with synthetic credentials. Actual theme and plugin uploads both named `license-demo.zip` produced `theme:license-demo` and `plugin:license-demo`. Two named theme keys survived replacement; the chosen name stayed intact. Stale Add and Replace attempts rejected while preserving the other tab's save.
- Uploading a second theme and importing a recipe with a different theme closed the unsaved form. Reopening started empty.
- At 1280 and 320 CSS pixels, with anchor declarations disabled, dialog bounds, focus entry/return, synthetic Copy and chosen Delete passed. The 320 px mouse row retained 233 px for its label and had no horizontal overflow. An initial narrow-browser check exposed scrollbar clipping; sizing against the layout viewport fixed it.
- Actual recipe export, localStorage and URL contained no synthetic keys. A regression executes the actual launch and snapshot functions with a synthetic runtime adapter: identical plugin/theme IDs request and post only the plugin key; history and launcher-written snapshot files contain neither key. This launch invariant already passed before the fix.
- `kit ux --no-review` failed before trying features because `docs/agents/features.md` does not exist. The project extras confirm there is no feature list. No automatic UX verdict is claimed.
- Saved T3 screenshots were blank while the tab was not visible. Browser behavior and geometry assertions are the evidence, not those images. Vite emitted its existing `os.homedir` externalization warning.

Detailed findings, command logs and browser results are in `.scratch/theme-license/fixes.md` and `fix-browser-evidence.json`. The repeatable browser harness is `scripts/theme-license-browser-check.mjs`.

## Limits and next step

No real credentials, vendor calls, embedded WordPress boot, Firefox or Safari were used. The runtime adapter proves launcher orchestration, not vendor-managed storage. Credentials entered or activated inside WordPress may persist in vendor-managed files or database and must be removed before sharing a site snapshot.

Parent owns independent review and landing. No review, PR, push, deployment, board change or budget change occurred in this fix round. Usage is unknown because no isolated receipt is available to this child. Current architecture, contracts, rebuild specification, testing guide, context, demo and version/changelog are aligned.
