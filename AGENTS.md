# Repository instructions

## Deployments

- Changes land on `dev`; `main` only takes `dev` (`scripts/agents/kit pr --release --base main`). Every push to `dev` deploys the preview (preview-play.techies.tools with its Playground host preview-wp.techies.tools) and every push to `main` deploys the site (play.techies.tools with wp.techies.tools) through GitHub Actions (the extras' After a release section says when the job is skipped). What "deploy", "redeploy", "publish" and "release" mean here, and the changelog and version rule, are in the Release section of [docs/agents/kitchen-extras.md](docs/agents/kitchen-extras.md#release) (also printed by `scripts/agents/kit rulebook`).

## Documentation and experiment history

- Read `CONTEXT.md` and `docs/README.md` before making architectural or user-visible changes.
- Keep the current-state documents aligned with the implementation, especially `docs/rebuild-spec.md`, `docs/architecture.md`, `docs/data-contracts.md`, and `docs/testing.md`.
- For every meaningful product experiment, behavior change, architectural decision, regression investigation, or removal, create a dated record in `docs/changes/` from `docs/changes/TEMPLATE.md`.
- Record exact tests and observed results. Distinguish source inspection from executed evidence, and do not claim unrun checks passed.
- Give each completed record one disposition: `kept`, `reworked`, `removed`, `rejected`, or `inconclusive`.
- Do not erase or rewrite old outcomes when behavior changes. Add a new record that links to and supersedes the old one.
- A change users can see must update the user-facing changelog/version as the Release section of `docs/agents/kitchen-extras.md` describes; every meaningful change also updates the relevant current-state documentation and change record.

Kitchen rulebook: `scripts/agents/kit rulebook` (stations, who decides, builder and reviewer pins).
Agent commands: `scripts/agents/kit --help`; `scripts/agents/kit <command> --help` for one.

## Messages to Lex
<!-- messages-to-lex:start v2 -->
- Only what matters to him. Start with the question, or what he must do (test, do or answer).
- Number the choices. Add a recommendation when it fits.
- Short, plain, full sentences (he is not technical), under 120 words. He asks if he wants more context.
- Leave out internal process (review rounds, waivers, SHAs, file paths) unless he must act on it.
- Example: "Shall I remove the old export button? Both buttons do the same. I recommend removing it."
<!-- messages-to-lex:end -->

Review loop: `scripts/agents/kit rulebook`, section "Review loop" (3 fix rounds, 5 only for risk; stop when only nits are left; one reviewer; a findings ledger in the PR).
