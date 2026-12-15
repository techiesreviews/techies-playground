# Uploaded theme license keys

- Date: 2026-12-15
- Owner: Codex
- Status: in-progress
- Disposition: pending
- Related version: 0.14.4
- Related issue: TOOLS-623

## Context and implementation

Theme records already existed in the encrypted vault manager, but uploaded theme rows lacked the plugin key-plus form. Rows now reuse that form with a namespaced theme identity, Add/Replace state, and an action opening Licenses for manual copy or removal. Replacement deletes only that exact package's prior ciphertext in the same guarded transaction as the new write. Legacy records elsewhere remain intact. Theme keys are not passed to plugin activation. No supported theme activation adapter exists in the current plugin-only Freemius flow, so activation stays manual in the theme's WordPress screen.

## Tests and evidence

- First run: `kit unit src/theme-license.test.js src/lib/license-vault.test.js`, 8 passed, 2 failed (missing row form and replacement kept prior record).
- First counts run: `kit unit src/lib/license-list.test.js`, 4 passed, 1 failed (theme absent from totals).
- After implementation: `kit unit --affected`, 68/68 passed; `npm test`, 443/443 passed.
- `kit doctor`: initial required failure for missing dependencies; `npm ci --ignore-scripts` installed locked packages; rerun passed 17/17. Optional missing skills remain notes.
- `kit build`: passed; existing >500 kB bundle warning remains.
- T3 Chromium, isolated localhost:4186 profile, 1280 and 390 CSS pixels: seeded synthetic package records, created vault, saved fake theme key, replaced it, observed one encrypted `theme:same` record, unrelated theme stayed Add key, selection closed an unsaved form, manager showed `(Theme)`, Delete restored Add key, Lock required password. No sideways overflow at 390; key input 16px; no console errors observed. No WordPress boot or vendor activation was attempted. Stored package fixtures in this first check were synthetic records, not real paid binaries.
- No fake key in localStorage or page URL; vault record contained ciphertext only. Keys were not printed. Screenshots and full command logs retained in `.scratch/theme-license/`.
- `kit ux`: fails ENOENT for missing `docs/agents/features.md`; project explicitly has no feature list, so no automatic UX tries occurred.

## Documentation and demo

Current architecture, contracts, rebuild specification, testing guide, context, changelog and versions updated. Downloadable synthetic ZIPs and `docs/demo-theme-licenses.md` supply a repeatable preview demo.

## Limits and next step

Review and landing pending. Manual activation is deliberate. No paid vendor activation, full embedded WordPress launch, Firefox, or Safari is claimed. Theme keys never enter the launcher's recipe, history, Blueprint or export pipeline. Once a user enters any credential inside WordPress, vendor-managed site files/database may contain it; the launcher cannot promise that a manually modified snapshot is credential-free.
