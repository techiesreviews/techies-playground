# techies.review may embed wp.techies.tools

- Date: 2026-12-02
- Owner: claude-lead
- Status: complete
- Disposition: kept
- Related version: unreleased
- Related commit/issue: VID-88 (Orbit)

## Context

Lex asked for the course address to drop "melapress": the cybersecurity course moves from `csm.techies.review/learn/melapress/` to `techies.review/learn/cybersecurity/`, served by the main site. `csm.techies.review` becomes a 301 forwarder. The course opens its practice site by framing `https://wp.techies.tools/remote.html`, whose `frame-ancestors` list allowed only `play.techies.tools` and `csm.techies.review`.

## Hypothesis and success criteria

Adding `https://techies.review` to the production `launcher_origins` lets the course start the lab from its new address. Success: the production host's `/*` header rule lists `https://techies.review` after the next release to `main`.

## Options considered

- Replace `csm.techies.review` with `techies.review`: rejected for now. If this release lands before the course move, the course on `csm` would lose its lab until the move goes live. Both stay allowed; `csm` can be dropped once the forwarder is live.
- Allow every origin: rejected; the host holds saved sites and licence keys.

## Implementation or prototype

`.github/workflows/deploy-site.yml` adds `--launcher-origin https://techies.review` to the production list. The preview host is unchanged: the course is tested locally on port 4173, which it already allows.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local, Node | `node --test scripts/deploy-workflow.test.mjs` | Passes with the three production origins | 10 passed, 0 failed | Test output |

## Result

The production host will allow `techies.review` once released to `main`.

## Disposition and rationale

Kept: the smallest change that lets the course open its lab at its new address.

## Documentation impact

`docs/architecture.md` (Playground host row and the `/northstar` note) and `docs/rebuild-spec.md` (the `/northstar` rule) name the new course address; `scripts/deploy-workflow.test.mjs` checks the production list and `scripts/prepare-playground-host.test.mjs` checks the `frame-ancestors` header built from it; every page on techies.review can now frame the host, which is acceptable because browsers partition the host's storage per top-level site; supersedes the follow-up in [2026-12-02-csm-course-embeds-playground-host.md](2026-12-02-csm-course-embeds-playground-host.md).

## Follow-ups and open questions

- Drop `https://csm.techies.review` from `launcher_origins` once the forwarder is live and verified.
