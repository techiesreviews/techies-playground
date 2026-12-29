# Keep different recipe names and finish uploads across saves

- Date: 2026-12-29
- Owner: Playground
- Status: complete
- Disposition: kept
- Related version: 0.16.3
- Related commits: `72dfb8d`, `7ac6e3c`, `ef44db8`, `e3d6101`, `701c7be`, `46d515f`, `8040463`, `b86f874`, `388cb34`, `b5eb296`

## Context and success criteria

This updates [recipe replacement](2026-12-28-recipe-replacement.md), [site ownership and vault reset](2026-12-28-site-ownership-and-vault-reset.md) and the [browser checks](2026-12-29-state-browser-checks.md). A person can save 東京 and 大阪 separately, keep uploading when they save, and choose whether to reopen an earlier site without holding up other tabs.

## Options and implementation

Asking about every shared short ID would make people change valid names. Compare full names and give each new one a free ID. Keep the existing record format. A draft number lets the queue follow the same draft across saves. Read both site lists again after the user answers. Wait for the browser to finish resetting the vault before opening the forms.

Unicode can store the same name in two ways, for example "é" as one character or as a letter plus an accent. Recipes and saved sites now both treat these as one name. Version 0.15.1 could save a separate folder for each spelling. Those folders and their history rows stay apart, and the launcher asks once before it opens an earlier one. If only one spelling has a folder, both spellings find it. Add key can be cancelled while a reset waits.

Commit `388cb34` removed four browser checks: `closeUpload`, `closeExport`, `sharedSite` and `missingFiles`. They test behavior that this version does not have yet. They return with the change that adds it.

## Tests and evidence

Node 24.22.2 ran the focused tests before and after each change. The first runs caught a lost recipe, a question about a different name, a skipped ZIP after Save, repeated upload text, raw storage errors, a question inside the lock, a vault read during reset, missing error detail and a cached HTTP failure.

| Check | Expected | Observed |
| --- | --- | --- |
| `scripts/agents/kit doctor` | Required checks pass | 17 passed |
| `scripts/agents/kit unit --affected` | Affected tests pass | 205 passed in 20 files |
| `npm test` | Full suite passes | 532 passed, 0 skipped. After the Unicode and Cancel fixes: 537 passed, 0 skipped |
| `scripts/agents/kit build` | Production build completes | Vite built 589 modules |
| `node scripts/state-browser-check.mjs --list` | List this branch's checks | Five names |
| `node scripts/state-browser-check.mjs switchZips distinctSites earlierSite replaceRecipe vaultReset` | Five independent Chromium checks | All five passed with WordPress 7.2 |
| Previous launcher at `131915c` reading two recipes and saving an unrelated one | Preserve both IDs | Both survived the round trip |
| `scripts/agents/kit ux` | Check available features | No feature list in this project. Inspected Chromium screenshots of the saved rows and both reset states. |

## Result and documentation

Kept. The browser showed both names after reload with 大阪 selected. Site B received neither queued ZIP. Two distinct sites kept separate history rows. Opening restored the earlier site's marker and cancelling kept both folders. The vault waited for the other tab, reported success once and reopened the creation form.

See [state transitions](../state-machines.md), [rebuild instructions](../rebuild-spec.md), [storage and older launcher compatibility](../data-contracts.md), [architecture](../architecture.md) and [browser checks](../testing.md).
