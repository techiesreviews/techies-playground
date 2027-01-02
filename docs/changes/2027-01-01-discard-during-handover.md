# Closing a saved site during a handover

1 January 2027. Playground. Kept for the next preview.

## What went wrong

The [handover](2026-12-29-saved-site-handover.md) used a timer to release the site after **Close without saving**. The browser could grant the lock to the waiting tab before it heard that the save failed.

## What changed

The waiting tab confirms when it leaves the queue. The original tab remembers that answer even if the save is still running. After discarding, it waits up to ten seconds for a matching answer before letting go. This gives a closed tab a time limit and keeps a reply for a different request from ending the wait.

## Checks

Five tests failed on the previous code. All 91 checks in `src/launcher-actions.test.js` and `src/lib/saved-site-lock.test.js` then passed. They cover delayed delivery, a missing or unrelated reply, cancellation during a save and closing after a failed save.

The Chromium `sharedSite` check passed with WordPress 7.2 and browser storage. After **Close without saving**, the waiting tab reported the failure. **Try again** reopened the site with both saved edits.
