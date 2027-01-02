# State machines

Use this guide to trace what happens when someone saves a recipe, starts a site or leaves a task running. Each section names the code that decides the next state and the tests to check when that decision changes. Paths start in `src/` unless they begin with `scripts/`.

## Editing a saved recipe

`App.jsx` tracks the draft, the selected row and whether the user chose Edit. `lib/recipe-library.js` queues actions on each saved recipe. `lib/saved-recipes.js` reads the latest list at write time, under a Web Lock when available.

Compare full names after trimming. Keep case and punctuation. A free name gets the short ID derived from it, or `recipe` if that would be empty. When another name uses that ID, try numbered suffixes until one is free. For example, 東京 and 大阪 can use `recipe` and `recipe-2`. A matching name keeps its stored ID. The library compares the whole saved record, including the save time, when checking permission to replace it.

| From | Action | Result |
| --- | --- | --- |
| Any draft | Choose a saved row | Open that version. Saving under a free name makes a copy. |
| Any draft | Edit a saved row | Follow that row through a rename. Stop editing leaves the draft open. |
| Any draft | Import a valid file and accept any external setup warning | Open a new draft and try to save it. |
| Draft or edit | Save | Check the source of an edit first. A removed or changed source stops the write. |
| Saving | Free destination, current edit under its own ID, or unchanged record the draft came from | Save directly. A rename moves the edited row. |
| Saving | Another record has the same full name | Write nothing. Release the lock and ask about the saved name. |
| Saving | Another record has the same full name and the draft changed while waiting | Write nothing, keep the newer draft and say that the recipe was not saved. |
| Waiting for confirmation | Cancel | Keep the draft and editing state. An import stays open as an unsaved draft. |
| Waiting for confirmation | Confirm | Read again. Replace only the approved version. A different version needs another answer. After four confirmations, another conflict stops the save. |
| Saving | Write succeeds | Select the saved row unless a newer action took over. Typing during a save keeps the newer draft. |
| Saved row | Remove | Wait for pending changes to that row and check its version before removal. |
| Any | Another tab clears storage | Invalidate earlier entries and refresh the list after pending actions settle. |

Tests in `lib/saved-recipes.test.js` cover different names with the same base ID and a name taken while waiting for the lock. `launcher-actions.test.js` covers confirmation, cancellation, imports, repeated saves, changes between confirmations and queued row actions.

## Starting and closing a test site

In `App.jsx`, `launch` checks the selected ZIPs and license list before opening a site. Each start gets a launch number. The page uses that number to ignore late replies.

| From | Action | Result |
| --- | --- | --- |
| Setup | Launch with saved keys in a locked vault | Wait for unlock, skip or close. |
| Setup or unlock prompt | Start or continue | Resolve the WordPress version and start the runtime at step 0. |
| Starting | WordPress answers | Install plugins at step 1, then handle the theme and licenses at step 2. |
| Installing | Finish setup | Run updates when networking allows, then show Ready at step 4. |
| Starting or installing | Launch fails | Return to setup with the error. |
| Ready | Export snapshot | Only this launch disables Export while it prepares the ZIP. |
| Exporting | Site closes | Clear the busy state. A late reply cannot start a download, post a message or enable Export during the next site's export. |
| Open site | Request close | Ask first for a temporary site past step 0. Cancel keeps the site open. |
| Open site | Close or confirm close | Abort the launch, end preview replies, clear the frame and return to setup. |

See `lib/playground-host.test.js`, `launcher-actions.test.js` and `theme-license-launch.test.js`.

## Sites kept in the browser

`lib/playground-persistence.js` derives a site ID from the recipe name, WordPress version and PHP version. Each host keeps a list of remembered IDs and a separate list of owners. The launcher checks and records the full name and both versions under one Web Lock where available. History uses the same identity and never asks a question. It says when an earlier site still waits for that answer.

An earlier site without an owner opens directly for names made of English letters, digits, spaces and hyphens. For other names, the launcher asks before taking the lock. It reads both lists again inside the lock. If the question first becomes necessary there, release the lock, ask and recheck. Cancel keeps the earlier site and gives the recipe a separate folder. A recipe also gets a separate folder when another recipe owns the original ID. The launcher checks each short code against both lists before using it.

| Choice | Start | Result |
| --- | --- | --- |
| Temporary | Start WordPress | Run in memory. |
| Browser, unreadable site or owner list | Stop before writing | Keep both lists and explain how to launch a temporary site, and what clearing the browser data also deletes. |
| Browser, new ID | Complete initial setup and mount the files | Copy the site into browser storage and remember its ID. |
| Browser, remembered ID with files | Mount the saved files at startup | Load them into memory and skip one-time setup. A startup error never offers a replacement. |
| Remembered ID, folder absent or empty | Ask whether to start again | **Not now** has focus and keeps the saved ID and history untouched. **Start a new site** runs the recipe anew under the same ID and updates its history row. |
| Starting again | Check the folder again before copying files | Stop if anything appeared or the check failed. |
| Cannot read the folder | End the launch and release the lock | Report the read error. Never assume the files are gone. |

See `lib/playground-persistence.test.js` for site IDs, storage choices and history labels.

### Opening a saved site in two tabs

A Web Lock covers one site ID on one Playground host. The short lock on the list of IDs ends before either tab waits for the site. Temporary sites and browsers without Web Locks keep their usual launch path.

| State | Who can write? | What happens next? |
| --- | --- | --- |
| Free | Nobody | The first tab to get the lock checks the saved files before mounting. |
| Held here | Only this tab | This tab keeps the lock while starting, editing and saving the site. |
| Held in another tab | Only the other tab | This tab offers Open it here instead or Cancel. It has no running site. |
| Asked to hand over | Only the current holder | The requesting tab waits up to ten seconds for a reply. Cancel or silence ends the wait. Try again makes a new request. A holder that is still starting or closing the site says so, and nothing is saved or moved. |
| Handing over | Only the holder, to finish work | The reply stops the deadline. The requester shows that the first tab is saving and still offers Cancel. The holder finishes the running request, saves and detaches the files. If saving fails, keep the lock for another try. |
| Requester cancels or disappears during the save | Only the tab that gets the lock | A cancelled requester confirms it left the queue. The original tab still finishes saving before it queues behind the requester and releases the lock. If the lock returns before confirmation, reconnect the saved files and resume editing. A connection error offers Close and leaves the saved files intact. |
| Startup and final save both fail | Nobody | Stop progress and show the startup error with Close without saving. Keep the lock until the user closes. |
| Save failed | Only the original holder | Keep its site and lock. Tell both tabs the save failed. The requester can try again or cancel. In the holder, Keep open and Escape leave the site running. Close without saving ends it and follows the same release rule as a stalled save. |
| Save takes over 15 seconds | Only the original holder | Keep waiting and offer Close without saving. Escape leaves the choice visible. A late save follows the same transfer or close rules. |
| Closed without saving during a handover | Nobody until the next grant | If the requester already confirmed it left the queue, release the lock. Otherwise report the failure and wait for that confirmation. Release after ten seconds if the requester disappeared. Try again opens what reached storage. |
| Taken over | Only the new holder | Once the new tab confirms it has the lock, the old tab leaves the queue, closes the site and reports a confirmed save. OK and Escape return focus to Launch. The new tab reads the saved site only after the browser grants the lock. |
| Holder gone | Nobody until the next grant | The browser releases the lock when the tab disappears. The next holder can open whatever reached storage. |

An older launcher has no Web Lock. If its preview channel answers for this site's saved session, leave the site there and ask the user to close that tab. A silent channel cannot rule out a frozen tab or an older launch that has yet to save its session. Close older tabs before switching versions.

Closing normally also waits for the last write. A message between tabs can ask for a handover. Only the browser can grant the lock.

## Uploading ZIPs

`lib/package-upload.js` queues each batch from the picker or drop area. The queue captures the launch number, client and draft number when the user adds files. Choosing or editing a saved row, selecting history or importing a recipe changes the draft number. Starting a site changes the launch number. Saving keeps both numbers. After a switch, the remaining ZIPs still go into browser storage. The launcher reports this and skips selection and installation for the new target. In `App.jsx`, a batch moves from idle to uploading. Stored plugins can move on to installing in the active site. Themes wait for the next launch. The control reports saved, complete, partial or failed. A recipe change in the same launch shows "Saved in browser" for files kept locally. Closing during installation reports the saved ZIPs on setup. A new launch clears the notice. The next batch can run after a failure. Close ends the wait for installation as soon as the launch stops. It leaves local ZIP writes in order. A late install result cannot change the next site's controls.

See `lib/package-upload.test.js`, `app-upload.test.js` and `launcher-actions.test.js`.

## License vault

`lib/license-vault.js` stores the encrypted records. `lib/vault-session.js` keeps the unlocked session in memory.

| From | Action | Result |
| --- | --- | --- |
| No vault | Create | Create the vault once and open the current session. |
| Locked | Unlock | Open only if the prompt is still current and no lock intervened. |
| Open | Save | Check the vault and key list before writing. |
| Open | Lock | Clear the session and invalidate pending unlocks. |
| Existing vault | Confirm reset | Lock the vault and pause creation and saves across the tab. |
| Resetting | Another tab holds the database open | Licenses and Add key hide their forms and explain when the reset will finish. Closing the panel, or pressing Cancel or Escape in Add key, leaves the request running. |
| Resetting or waiting | Browser reports success or failure | Show the result, refresh the vault status and allow writes again. Success also refreshes the key list. Failure includes the browser's reason. |

See `lib/license-vault.test.js`, `lib/vault-session.test.js` and `theme-license-lifecycle.test.js`.

## List of saved keys

`lib/license-list.js` and `App.jsx` distinguish an unread list from an empty one. A read moves from loading to ready or to an error after a failure or ten seconds. Retry starts another read. Only the newest read can update the list. Setups with uploaded plugins wait for a successful read.

See `lib/license-list.test.js` and `launcher-actions.test.js`.

## License window

`LicensePanel.jsx` checks for a vault, then shows creation, unlock or the open list. Creating, unlocking and saving use a busy state. A delete request asks for confirmation before removing a record. Closing ends the form session. Locking clears sensitive fields and returns to unlock.

See `theme-license-lifecycle.test.js` and `theme-license-privacy.test.js`.

## Page checks

`App.jsx` waits for license readiness before the first automatic check on a site. `lib/checks.js` runs one measurement at a time. When the page changes during a run, the newest waiting page goes next. The panel shows the result or an error for the current run. Closing the site resets the panel.

See `lib/checks.test.js`.

## Plugin and theme updates

At step 3 in `App.jsx`, updates move from idle to running when networking is on. The result is done or error. With networking off the result is skipped. All three outcomes allow the site to reach Ready.

See `lib/plugin-updates.test.js` and `updates-control.test.js`.

## Preview tab

`Preview.jsx` checks the link before connecting. A valid preview asks the original tab for a reply every three seconds. An alive reply shows the site. After 15 seconds without a reply, the preview shows that the site is unavailable. A later reply can restore it. An explicit close from `lib/playground-preview.js` ends the session and stops polling.

See `lib/playground-preview.test.js`.

## Private test job

`scripts/private-runner.mjs` writes a pending file and renames it into the queue. A worker claims the job by moving it to the running folder in one operation. It records completed or blocked stages and writes both reports before moving the job to finished. An interrupted worker leaves its running job for inspection.

See `scripts/private-runner.test.mjs` and `scripts/design-runner.test.mjs`.
