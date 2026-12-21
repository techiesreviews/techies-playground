# Move the licence screens out of App.jsx

- Date: 2026-12-21
- Owner: Claude (weekly improve run)
- Status: complete
- Disposition: kept
- Related version: unreleased
- Related commit/issue: none

## Context

`src/App.jsx` held about 4,100 lines. Around 790 of them were the licence screens: the Licenses panel (`LicenseManager`), the add-key form on plugin and theme rows (`AddKeyForm`), its key-plus icon, the fill result line and the vault unlock prompt shown before launch. These only reach App through their props and the vault modules, so a change to a key form meant working inside the file that also holds the launch wiring. The 2026-12-17 architecture report named this the top next step.

## Hypothesis and success criteria

The licence screens can live in their own file, the way `src/ChecksPanel.jsx` already sits beside App, with no change to what anyone sees or does. Success: the same test count passes with no assertion removed or weakened, and the build succeeds.

## Options considered

- Leave them in App.jsx: no movement, but App stays the place every licence change lands.
- Move them to `src/LicensePanel.jsx` and import them back into App: the code moves as is, App drops under 3,300 lines.
- Also rewrite the licence tests to import the components: the Node test runner cannot load JSX without a build step, and the tests already compile the sliced source with esbuild, so pointing them at the new file is enough for now.

## Implementation or prototype

- Moved `LicenseManager`, `LicenseFillLine`, `inputClassName`, `AddKeyForm`, `KeyPlusIcon` and `VaultUnlockPrompt` unchanged into `src/LicensePanel.jsx`. The four components App uses are exported.
- `AddKeyForm` and `LicenseManager` use the `Select` field, which App uses too. To avoid App and LicensePanel importing each other, `Select` moved unchanged into `src/Select.jsx`, and both files import it.
- App.jsx dropped the imports only the moved code used.
- Tests that read source as text now read the file the code lives in: `theme-license-lifecycle.test.js` and `theme-license-privacy.test.js` slice `AddKeyForm` from `LicensePanel.jsx`; `theme-license.test.js` checks the form and panel details in `LicensePanel.jsx` and the row wiring in `App.jsx` (its two "must not appear" checks read both files); `bar-compact-labels.test.js` reads `Select.jsx` for the select field's classes.
- `docs/architecture.md` module map lists the two new files.

No user-visible change, so no changelog entry or version bump.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local worktree from `origin/dev` at `ca52379`, Node 24 | `scripts/agents/kit doctor` after `npm ci` | All checks pass | 17/17 passed | `RESULT: ok doctor 17/17 checks passed` |
| Same | `npm test` right after the move, before touching tests | Source-reading licence tests fail | 27 failed, all in the four tests that read the moved code from App.jsx | `✖ mounted replacement accepts shared unlock…` and 26 more |
| Same | `npm test` after pointing those tests at the new files | All pass | 475 pass, 0 fail (same count as before the change) | `tests 475 / pass 475 / fail 0` |
| Same | `scripts/agents/kit build` | Build succeeds | Built | `RESULT: ok build finished` |

Not run: a browser check of the Licenses panel. The code moved without edits apart from the `export` keywords and imports, and the build resolves every import.

## Result

App.jsx went from 4,109 to 3,275 lines. The licence screens and their tests now meet in `src/LicensePanel.jsx`.

## Disposition and rationale

Kept: behaviour unchanged, test count unchanged, no assertion removed.

## Documentation impact

`docs/architecture.md` module map gained `src/LicensePanel.jsx` and `src/Select.jsx`. No changelog or version change.

## Follow-ups and open questions

- The other form fields (`TextField`, `Checkbox`, `Radio`) could join `Select` later if another file needs them.
