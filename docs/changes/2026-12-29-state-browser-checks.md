# Prepare browser checks for saved sites and recipes

- Date: 2026-12-29
- Owner: Playground
- Status: complete
- Disposition: kept
- Related version: 0.16.3
- Related commit: 54b8ed2

## Context and success criteria

The Node tests cover storage decisions. Checking what survives closing WordPress or switching tabs also needs a browser. Prepare nine checks that can each run alone with a clean profile.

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

## Result and documentation

Kept the harness and added its commands to [testing](../testing.md). This records preparation only. Chromium and the WordPress interactions still need a separate run.
