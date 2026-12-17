# Share the output-marker reader across five PHP result parsers

- Date: 2026-12-17
- Owner: OpenCode
- Status: complete
- Disposition: kept
- Related version: unreleased
- Related commit/issue: none

## Context

Five places found the last occurrence of an output marker in a PHP run's response and read what followed it: license fill results and Freemius licence lists in `src/lib/license-fill.js`, plugin update results in `src/lib/plugin-updates.js`, and the launched WordPress version and active theme in `src/App.jsx`. Each repeated the same index and line-slicing logic.

## Hypothesis and success criteria

One small module with its own tests can replace the five copies without changing any user-visible behaviour or error message. All existing module tests stay green with no weakened assertions.

## Options considered

- Leave the five copies in place: no code movement risk, but the duplicated marker and line-break handling remains.
- Extract one helper (`readMarkerLine`) that every caller uses: one tested place for the last-marker and line-break rules; callers keep their own trimming, JSON parsing and error messages.
- Extract five bespoke parsers: too much API for the small shared step.

## Implementation or prototype

Added `src/lib/output-marker.js` exporting `readMarkerLine(text, marker)`: returns `null` for non-string text or a missing marker, otherwise the text after the last marker up to the first `\r?\n` line break. It does not trim.

Switched the five callers:

- `parseLicenseFillResult` and `parseFreemiusLicenses` read one line and keep their existing error messages and JSON parsing.
- `parsePluginUpdates` reads one line and trims it before JSON parsing, as before. Its PHP echoes one line and ends, so reading one line matches the previous whole-rest read.
- `App.jsx` reads the launched WordPress version and active theme from one line and trims them. Their PHP also echoes one line and ends, so the previous whole-rest read for the active theme gives the same result.

Added `src/lib/output-marker.test.js` covering missing marker, non-string input, last of several markers winning, CRLF, marker at end of text, and a value without a trailing line break. Updated the VM context in `src/theme-license-launch.test.js` to pass the imported helper that the sliced launch function now calls.

Updated the module map in `docs/architecture.md`. No user-visible change, so no changelog entry or version bump.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local worktree, Node v24.22.2 | `scripts/agents/kit doctor` after `npm ci` | All checks pass | 17/17 checks passed | `RESULT: ok doctor 17/17 checks passed` |
| Local worktree, Node v24.22.2 | `node --test src/theme-license-launch.test.js src/lib/output-marker.test.js src/lib/plugin-updates.test.js src/lib/plugin-updates-php.test.js src/lib/license-fill.test.js src/lib/license-fill-php.test.js` | All pass | 39 pass, 0 fail | `tests 39 / pass 39 / fail 0` |
| Local worktree, Node v24.22.2 | `npm test` | All pass | 475 pass, 0 fail (the first full run failed `theme-license-launch` because its VM context lacked the imported helper; updated the context and reran) | `tests 475 / pass 475 / fail 0` |
| Local worktree, Node v24.22.2 | `scripts/agents/kit build` | Build succeeds | Built successfully | `RESULT: ok build finished` |

## Result

The five callers now share `readMarkerLine`. Error strings, trimming at call sites and JSON parsing are unchanged. For the two whole-rest callers, the single-line helper is equivalent because their PHP echoes one line and ends.

## Disposition and rationale

Kept: the refactor is behaviour unchanged and all existing tests pass without weakening assertions.

## Documentation impact

`docs/architecture.md` module map gained `src/lib/output-marker.js`. No changelog or version change.

## Follow-ups and open questions

- None.
