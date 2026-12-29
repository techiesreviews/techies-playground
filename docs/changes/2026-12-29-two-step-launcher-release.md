# Release the launcher in two steps

- Date: 2026-12-29
- Owner: sm-lead
- Status: in-progress
- Disposition: pending
- Related version: unreleased (no change to the app)
- Related commit/issue: the commits on this branch after `ec4a7b4`

## Context

Cloudflare does not switch every server to a new version at the same moment. A visitor can get the new page from one server and ask an older server for its script. The launcher then answers 200 with the page itself instead of the script, and the visitor sees an empty page until a reload.

## Hypothesis and success criteria

Every page that is served during a release finds its script and style file on every server, also when a release fails or is run again.

## Options considered

- Leave unchanged: short, but every release can show an empty page.
- Deploy by hand in two steps: against the project's release route.
- Download the live files and deploy them again: rejected. Three equal downloads do not prove where a file came from.
- Let each step use the Worker and settings of its own commit: rejected. The job with the Cloudflare key would then run deployment code and settings from an older commit. A release that changes them stops instead.
- Keep all old files for good: more files with every release. One release back is enough for the switch.

## Implementation or prototype

`deploy-site.yml` and `scripts/launcher-release.mjs`. The live launcher is rebuilt from its own commit and must match the live files. Nothing changes before that match, also not the Playground host. Step one deploys the live page with the named files of both versions. After five clean minutes step two deploys the new page. A failed check after step two puts the old page back. A failure before it leaves the old page. The checks refuse redirects and unexpected file types. While the site has no `/release.json` and answers with its own page there, a manual run can name the live commit (`live_commit`); it goes through the same checks. A changed `worker.js` or `wrangler.jsonc` stops the release before any deploy. The site gets one extra file, `/release.json`, with the commit.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local, made-up files | `node --test scripts/launcher-release.test.mjs scripts/deploy-workflow.test.mjs` | Pass; the new tests fail before their change | 33 passed; the tests for each change failed before it | This change |
| Simulation of the launcher job, from the workflow's text with made-up results; not a run on GitHub | The same command. Every step fails in turn, except "Publish deployment links"; every deploy fails as without a key; the run is cancelled or out of time at every step, the three steps of the way back included | A complete page stays live | After a failure the old page; after a cancelled run the old or the new page | This change |
| Local, live site read only | Rebuild live commit `1a73fac` with `npm ci` and the production build, then `scripts/launcher-release.mjs check` against <https://play.techies.tools> | Same files | All 8 files the same, 3 clean rounds, no differences | 2026-12-29 12:00 |
| GitHub and the preview | A push to `dev` | Both steps, all checks clean | Not run yet | Pending |

## Result

Pending the first preview run. A rebuild of the live commit gave the same files on one computer. Not proven yet: that GitHub's computers give them too. If they do not, the release stops before it changes anything.

## Disposition and rationale

Pending until the first preview run. Kept if both steps and all checks are clean there.

## Documentation impact

`docs/agents/kitchen-extras.md`, `docs/architecture.md`, `docs/testing.md` and this record. No changelog entry: the app does not change.

## Follow-ups and open questions

- Checks from one place cannot prove that every Cloudflare server has switched.
- The host has the same short mix when its WordPress Playground version changes. This change only covers the launcher.
- Going back by hand uses the Worker versions noted before the release.
- A changed Worker or changed settings cannot be released this way yet. That needs its own plan, or a safe route of its own.
- The new page also serves unnamed public files that this release removed, until the next release.
