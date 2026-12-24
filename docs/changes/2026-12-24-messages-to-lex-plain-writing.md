# "Messages to Lex" section moves to the kit's plain writing rules

- Date: 2026-12-24
- Owner: gm-lead rollout, Claude Opus 5.6
- Status: complete
- Disposition: kept
- Related version: unreleased tooling; application unchanged
- Related commit/issue: Agent Kit 57fc51c (the kit release with the new text); supersedes the wording recorded in [2026-11-05-messages-to-lex.md](2026-11-05-messages-to-lex.md)

## Context

The v1 section told agents to write to Lex in clipped "Caveman" bullets. Lex now wants short, plain, full sentences. The shared Agent Kit changed the rule in its `docs/kitchen.md`, so `kit init --check` reported this project's copy as outdated.

## Hypothesis and success criteria

Agents that read `AGENTS.md` see the new rule. Success: `scripts/agents/kit init --check` no longer reports the section as outdated, and the checks in `kit pr` pass.

## Options considered

- Leave unchanged: agents here would keep the old style, against the kit's rule.
- Edit the section by hand: rejected, because `kit init` owns the text.
- Let `kit init` rewrite its own section (chosen).

## Implementation or prototype

`kit init --pieces` from Agent Kit 57fc51c replaced the text between the `messages-to-lex` markers in `AGENTS.md` and moved the marker from v1 to v2. Nobody edited the section by hand. The source of the text is still the kit's `docs/kitchen.md`.

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Linux, worktree of `origin/dev` | `scripts/agents/kit init --check` | section not listed as outdated | `RESULT: ok init check: nothing missing` | command output, 2026-12-24 |

## Result

The section has the new text. No code, tests or application file changed.

## Disposition and rationale

Kept: it is the shared kit's setup for every project.

## Documentation impact

This record is in the index (`docs/changes/README.md`). The 2026-11-05 record stays as written.

## Follow-ups and open questions

None.
