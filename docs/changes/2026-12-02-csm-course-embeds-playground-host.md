# The csm.techies.review course may embed wp.techies.tools

- Date: 2026-12-02
- Owner: claude-lead
- Status: complete
- Disposition: kept
- Related version: unreleased
- Related commit/issue: VID-88 (Orbit)

## Context

The password-protected Melapress course at `csm.techies.review` opened its practice site on the public `playground.wordpress.net`, whose browser check ("Checking your browser", upstream issue #4419) made the lab fail to open. Our own Playground host `wp.techies.tools` avoids that check, but its `frame-ancestors` list allowed only `play.techies.tools`, so the course could not embed it.

## Hypothesis and success criteria

Adding `https://csm.techies.review` to the production `launcher_origins` lets the course frame `https://wp.techies.tools/remote.html` and start the Northstar lab there. Success: the production host's `/*` header rule lists both origins after the next release to `main`.

## Options considered

- Leave unchanged and open the lab through `play.techies.tools/northstar`: Lex chose to keep the course on `csm.techies.review`.
- Allow every origin: rejected; the host holds saved sites and licence keys, so only our own pages may frame it.

## Implementation or prototype

`.github/workflows/deploy-site.yml` passes `--launcher-origin https://csm.techies.review` next to `https://play.techies.tools` for production. The preview host is unchanged: the course is tested locally on port 4173, which the preview host already allows. The course itself lives in `techies-reviews/csm`.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Local, Node | `node --test scripts/deploy-workflow.test.mjs` before the workflow change | New test fails | Failed: production origins were only `https://play.techies.tools` | Test output |
| Local, Node | Same, after the change | Passes | 10 passed, 0 failed | Test output |

## Result

The production host will allow both origins once released to `main`.

## Disposition and rationale

Kept: the smallest change that lets the course use our own host.

## Documentation impact

`docs/architecture.md` (Playground host row) names the allowed origins; `scripts/deploy-workflow.test.mjs` checks the production list. No changelog entry: launcher users see nothing new.

## Follow-ups and open questions

- If the course moves or goes public elsewhere, update `launcher_origins` to match.
