# Release the launcher in two steps

- Date: 2026-12-29
- Owner: sm-lead
- Status: in-progress
- Disposition: pending
- Related version: unreleased (no change to the app)

## Context

Cloudflare does not switch every server to a new version at the same moment. A visitor can get the new page from one server and ask an older server for its script. The launcher then answers 200 with the page itself instead of the script, and the visitor sees an empty page until a reload.

## Hypothesis and success criteria

Every page that is served during a release finds its script and style file on every server, also when a release fails or is run again.

## Options considered

- Leave unchanged: short, but every release can show an empty page.
- Deploy by hand in two steps: against the project's release route.
- Download the live files and deploy them again: rejected. Three equal downloads do not prove where a file came from.
- Keep all old files for good: more files with every release. One release back is enough for the switch.

## Implementation or prototype

`deploy-site.yml` and `scripts/launcher-release.mjs`. The live launcher is rebuilt from its own commit and must match the live files. Step one deploys the live page with the named files of both versions. After five clean minutes step two deploys the new page. A failed check after step two puts the old page back. A failure before it leaves the old page. The site gets one extra file, `/release.json`, with the commit.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local, made-up files | `node --test scripts/launcher-release.test.mjs scripts/deploy-workflow.test.mjs` | Pass; new workflow tests fail on the old workflow | 22 passed; 4 failed on the old workflow | This change |
| GitHub and the preview | A push to `dev` | Both steps, all checks clean | Not run yet | Pending |

## Result

Pending the first preview run. Not proven yet: that a rebuild of the live commit gives the same files. If it does not, the release stops before it changes anything.

## Follow-ups and open questions

- Checks from one place cannot prove that every Cloudflare server has switched.
- The host has the same short mix when its WordPress Playground version changes. This change only covers the launcher.
- Going back by hand uses the Worker versions noted before the release.
