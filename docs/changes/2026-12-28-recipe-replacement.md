# Ask before replacing another saved recipe

- Date: 2026-12-28
- Owner: sm-lead
- Status: complete
- Disposition: kept
- Related version: 0.16.3
- Related commit: `20e6225`

## Context

Saving, renaming or importing a recipe could replace another recipe with the same normalized name. This change extends the [recipe edit sessions](2026-11-23-recipe-edit-sessions.md) to cover the destination of a save.

## Hypothesis and success criteria

The user can cancel without losing the draft or changing the library. Approval covers only the saved version shown in the question. Updating the same unchanged recipe needs no question.

## Options considered

A check against the list on screen can miss a save in another tab. Checking inside the storage lock uses the list the operation will actually change.

## Implementation

The library reports the existing name and version before writing. The page asks after the lock releases. Approval retries the save with that version. See [Editing a saved recipe](../state-machines.md#editing-a-saved-recipe).

## Tests and evidence

| Environment | Command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Node 24.22.2, before | `scripts/agents/kit unit --affected` | Eight new cases fail | 49 passed, 8 failed | `src/lib/saved-recipes.test.js` and `src/launcher-actions.test.js` |
| Node 24.22.2, after | `scripts/agents/kit unit --affected` | All pass | 73 passed | Three affected files |
| Node 24.22.2, after | `scripts/agents/kit unit` | All pass | 507 passed | 52 files |

## Result

An intermediate rename test timed out. Returning a rejected promise from the lock callback allowed the next save to proceed. The tests cover changes to both the timestamp and the recipe contents between confirmations.

## Disposition and rationale

Kept. The tests confirm that cancellation preserves the library and that approval applies to one version.

## Documentation impact

The state guide and the 0.16.3 changelog describe the new behavior. The stored format stays the same.

## Follow-ups

The checks used the installed dependencies. Agent Kit reported a different installed Blueprints version from the lockfile. Browser and build checks were outside this test run.
