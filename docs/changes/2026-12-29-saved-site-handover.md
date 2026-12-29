# Open a saved site in one tab at a time

- Date: 2026-12-29
- Owner: Playground
- Status: complete
- Disposition: kept
- Related version: 0.16.4
- Related commit: `6a8c755`
- Related checks: [Saved sites and recipes](2026-12-29-state-browser-checks.md)

## Context

Two tabs could edit separate copies of the same saved WordPress site. Only one copy survived. A lock on the index protects the list of sites for a moment. It cannot protect a running site.

## Hypothesis and success criteria

One tab should edit a saved site at a time. Moving the site should preserve the last edit. Cancelling during a save should leave the original tab editable.

## Options considered

- Keeping only the short lock allows both tabs to write the same files.
- Forcing the first tab to release its lock can interrupt a save.
- Asking the first tab to save and release its lock lets the browser choose the next writer.

## Implementation or prototype

Each site has its own Web Lock for as long as it can write. The second tab asks first.

The first tab waits for a final PHP request and for Playground's `unmountOpfs` to finish writing to browser storage. A failed save keeps the site open in that tab. Temporary sites need no lock. See the [states](../state-machines.md#opening-a-saved-site-in-two-tabs), [storage contract](../data-contracts.md#opfs-wordpress-data) and [launch sequence](../architecture.md#persistence-lifecycle).

## Tests and evidence

- Agent Kit reported five failing lock and preview tests and one failing host test before implementation. All 233 affected tests passed afterward.
- Chromium ran `sharedSite` with WordPress 7.2, PHP 8.3, browser storage and networking off. Cancel left the first site running. A silent channel timed out after ten seconds. An injected error on the final save kept the first site open. Retry restored its last edit in the second tab. Closing that tab without a goodbye freed the lock and the next launch read the same edit.
- The released launcher at `1a73fac` ran under `/released/` beside the test launcher at `/` on the same origin. After writing its preview plugin to storage it held no Web Lock. Before this change both tabs accepted different edits. With the change, the new tab waited for the user to close the older tab before it could launch.
- The released tab can prove it is open by answering a ping. A frozen tab or one that has yet to write the preview plugin can go undetected. The changelog asks users to close older tabs before upgrading.

## Starting again from history

The index can outlive the files. A database error alone cannot tell the launcher what remains. The read-only host check now looks for a missing or empty directory before mounting. It checks again before copying a new site. The launcher never deletes a folder.

The folder and history tests failed first. All 99 affected tests then passed. In Chromium, `missingFiles` declined the prompt and found the original history and no recreated directory. Accepting kept the same site ID and history row. A new edit survived closing and reopening. With a deliberately failing plugin, the existing site kept its marker and the launcher offered no replacement.

## Closing during a ZIP installation

Waiting forever for a closed frame held up every later upload. Resetting the whole queue could reorder library writes. Instead, the queue stops waiting only for the installation when its launch closes. The ZIP stays in the library.

The test in `src/app-upload.test.js` held the first installation open and found only the first ZIP. After the change both ZIPs reached storage and a late error left the new status untouched. All 87 affected tests passed. In Chromium, `closeUpload` verified the first ZIP in the library and a new plugin file in Site B without a reload.

## Closing during a snapshot export

A closed launch can leave a pending ZIP request. Closing now clears the busy state and cancels that launch's wait. A late reply cannot trigger a download or update the next site's controls.

Both late-reply tests in `src/launcher-actions.test.js` first found Export still busy after Close. All 53 affected tests passed after the change. In Chromium, `closeExport` observed only Site B's download and checked the ZIP signature and name.

## A save that fails or never answers

Closing waits for the last save. WordPress may never answer, so after 15 seconds the dialog offers Close without saving. It keeps waiting until someone chooses, because a slow save of a large site can still finish. The same choice appears after a failed save, next to Keep open. The two tests in `src/launcher-actions.test.js` failed first.

## Result before review

- All [nine Chromium checks](../testing.md#chromium-results-on-29-december-2026) passed in one run. Screenshots at 1280 and 390 px showed the messages and buttons without clipping.
- `npm test` passed all 523 tests with none skipped. Agent Kit's build ran `npm run build` successfully. Vite warned about browser compatibility for Node modules and a JavaScript bundle over 500 kB. Version 0.16.4 matched the changelog and both package files.
- `kit ux` could not run because this project has no feature list. The browser checks covered Chromium only. No deployment ran.

## Review changes

The original ten-second deadline also ran during a save. The requesting tab now stops that timer on the first reply. The first recovery attempt in `1b04e47` asked for the lock back without queuing. Chromium exposed a race when the waiting tab closed during the save. A closing tab can briefly hold the lock. The first tab now queues behind the requester before releasing the lock. A confirmed grant ends the wait. If the lock comes back, the first tab reconnects its files.

In Chromium, cancelling during the held save restored editing in the first tab. Both edits survived transfer and reopening. The same run reproduced the missing Close button after two Escape presses. The revised dialog blocks that dismissal and reopens after a native close. A failed save during startup now keeps the launch error beside **Close without saving**.

The focused launcher tests passed 75 of 75. They cover keyboard focus, both startup failures, the older tab check and files returning during a rebuild. The host tests passed 17 of 17 and the upload tests 12 of 12. On `60661e9`, Agent Kit passed 223 affected tests and the build. All 567 tests passed in `npm test`. Seven of nine browser checks passed. The two failures exposed the closing tab race and a simulated startup error that a render cleared.

After the fixes, all eight lock tests passed and the focused Chromium run passed both `sharedSite` and `missingFiles`. Closing the requester left the first site editable. The waiting tab stayed through a save lasting over 15 seconds. Two Escape presses left **Close without saving** available. The startup error appeared and the stored marker survived. Screenshots of ten dialogs at 1280 and 390 px showed all messages and buttons without clipping.

The second review found two more points. A tab that was still starting or closing the site answered as if it would save, so the other tab said that the save had failed. It now says that the site is not ready to move. Close without saving during a handover gave the site to the waiting tab without a word. The waiting tab now hears that the save failed before the lock is free. Three tests failed first.

## Disposition and rationale

Kept the browser lock and the final save. A reply can stop the deadline, but only a lock grant can allow another writer.

## Documentation impact

Updated the [launch steps](../rebuild-spec.md), [states](../state-machines.md), [persistence lifecycle](../architecture.md#persistence-lifecycle), [browser checks](../testing.md#saved-sites-and-recipes-in-chromium) and the unreleased 0.16.4 changelog. The [storage contract](../data-contracts.md#opfs-wordpress-data) still uses the same keys and directories.

## Follow-ups and open questions

- An older, frozen tab may miss the preview ping. A tab still starting may have no preview plugin yet. Close older tabs before switching versions.
- The browser checks cover Chromium only. Other browsers still need verification.
