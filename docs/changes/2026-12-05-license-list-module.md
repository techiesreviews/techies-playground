# License list gate moves into its own module

- Date: 2026-12-05
- Owner: Claude (daily architecture fix)
- Status: complete
- Disposition: kept
- Related version: unreleased (nothing changes on screen, so no changelog entry or version bump)
- Related commit/issue: this branch, `arch/license-list-module`

## Context

`src/App.jsx` held the rule that a setup with uploaded plugins may not launch until the License vault's key list has been read without an error (TOOLS-438), as two one-line helpers inside the component, next to the saved-key count, the two error messages and the read time limit. The tests could only reach the rule by reading `App.jsx` as text, cutting the helper lines out with regular expressions and rebuilding them with `Function`. `src/app-upload.test.js` went further and kept its own copy of the rule in five places, so a change to the rule in App would not have reached those tests.

## Hypothesis and success criteria

Moving the rule, the counts, the messages and the start state into one small module gives the rule one home (locality) and lets the tests import the real thing instead of copying or scraping it. Success: the launcher behaves exactly as before, all tests stay green, and no test copies or scrapes the gate rule any more.

## Options considered

- Leave unchanged: works, but the rule has no seam of its own and two test files depend on the shape of App's source lines.
- Move only the pure rules (chosen): small, low risk, removes the scraping and the copies.
- Also move the read itself (`refreshLicenseRecords`: time limit, out-of-order reads, retry focus) behind a reader module: a deeper module, but it reshapes about ten tests that drive the handler through its App scope. Left as a follow-up.

## Implementation or prototype

- New `src/lib/license-list.js`: `UNREAD_LICENSE_LIST` (frozen start state), `licenseListUnavailable(list)`, `licenseListBlocksLaunch(recipe, list)`, `keyCounts(recipe, savedKeyPackages)` (saved count `null` while unread), `LICENSE_LIST_READ_ERROR`, `LICENSE_LIST_RETRY_ERROR`, `LICENSE_READ_TIMEOUT_MS`. The texts and values are unchanged.
- `src/App.jsx` imports them. `keysBlockLaunch` and `keyCountsFor` stay as one-line wrappers that pass the current list state, so every call site in the JSX is unchanged.
- `src/lib/license-list.test.js` tests the module through its interface. The two scraping tests in `src/launcher-actions.test.js` (the state-combination check and the `keyCountsFor` check) moved there; the launch scopes in that file and the five copies in `src/app-upload.test.js` now use the imported functions.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local, Node (worktree from `origin/dev` at fde2e68) | `npm test` | All pass | 440 pass, 0 fail (2 scraping tests moved out, 4 module tests added) | Executed |
| Local | `node --test src/lib/license-list.test.js` | 4 pass | 4 pass | Executed |
| Local | `scripts/agents/kit build` | Build succeeds | `RESULT: ok build finished` | Executed |
| Local | Read the `App.jsx` diff | Same values, same call sites, same start state | Confirmed; nothing in App changes the list state object in place, so sharing a frozen start state is safe | Source inspection |

No browser check was run: no markup, text or style changed.

## Result

The gate rule now lives in one module with its own tests. App keeps the state and the read; tests exercise the real rule.

## Disposition and rationale

Kept. Behaviour is unchanged and the rule now has a single home that tests can import.

## Documentation impact

- `docs/architecture.md`: module map row for `src/lib/license-list.js`.
- `docs/testing.md`: new `license-list.test.js` row; the `launcher-actions.test.js` row now says it uses the real gate.
- No changelog or version change (nothing visible).

## Follow-ups and open questions

- Move the list read (`refreshLicenseRecords`) behind a reader in the same module, so its time limit and out-of-order handling are tested without scraping App.
