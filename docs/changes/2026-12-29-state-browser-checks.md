# Browser checks for saved sites and recipes

- Date: 2026-12-29
- Owner: Playground
- Status: complete
- Disposition: kept
- Related version: 0.16.3
- Related commit: 21b7975

## Context and success criteria

The Node tests cover storage decisions. Checking what survives closing WordPress or switching tabs also needs a browser. Nine checks can each run alone with a clean profile.

## Options and implementation

A command-line WordPress boot cannot exercise the launcher's tabs. The [browser script](../../scripts/state-browser-check.mjs) builds a separate local launcher with access to the real client and vault. It uses synthetic data. For interrupted operations it clicks Close after the client sends the PHP request and leaves the response to Playground.

## Tests and evidence

| Check | Result |
| --- | --- |
| Agent Kit doctor after installing from the lock file | 17 of 17 passed |
| Agent Kit affected tests | 142 passed |
| npm test with Chromium unavailable | 500 passed, 16 skipped, 0 failed |
| npm run build | Passed |
| Browser script with --list and --prepare | Listed nine checks, recognized the plugin ZIP and built the test launcher |
| switchZips | Site B got neither ZIP |
| distinctSites | 東京 and 京都 kept separate saved sites and history rows |
| earlierSite | Open restored the earlier site, Cancel started a new one and kept both |
| replaceRecipe | Cancel kept the first recipe and the draft, confirming replaced one recipe |
| vaultReset | The reset waited for the other tab and reported success once |

Four other checks were removed later. The [full recipe names record](2026-12-29-full-recipe-names.md) says why.

## Result and documentation

See the [later run of all five checks](2026-12-29-full-recipe-names.md). Kept the harness and added its commands to [testing](../testing.md). The five checks above ran in Chromium against a real WordPress 7.2.
