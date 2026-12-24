# Theme license privacy and responsive controls

- Date: 2026-12-15
- Owner: Codex
- Status: complete implementation; independent review pending
- Disposition: reworked
- Related version: 0.14.6
- Related issue: TOOLS-623

This supersedes the remaining UI and evidence gaps in [the first safety fix](2026-12-15-theme-license-key-safety-fixes.md). Locked replacement forms omit saved names and the chooser from the DOM. Multiple-key replacement unlocks first. Duplicate names share timestamp and deterministic entry-number labels across the chooser, copy controls and confirmation. Labels never derive from key material.

The manager uses its untransformed layout width, so its entrance animation cannot shrink the width used for clamping. Its top leaves at least 60% of the viewport for long entries and larger text. Deletion confirmation wraps. Outside pointer dismissal preserves the chosen field's focus; Escape and explicit Close restore the trigger.

## Executed evidence

- Failing first: the duplicate label unit failed before implementation. Both rendered privacy tests failed against the original App.jsx. Appending a synthetic secret to the actual downloaded snapshot Blob makes the strengthened snapshot test fail.
- The snapshot test executes the launch orchestration with a synthetic runtime adapter, then exports actual files using the pinned PHP 8.3 WASM runtime and real `zipWpContent`. It captures the actual Blob passed to `URL.createObjectURL`, opens ZIP entries and inspects filenames, decoded contents and raw bytes. This is not a full embedded WordPress boot.
- T3 localhost incognito browser: real mixed demo ZIP upload, locked DOM privacy, unlock and distinct choices, corresponding manager labels, immediate name removal on Lock, concurrent replacements against real IndexedDB (one winner, stale loser rejected, unrelated keys preserved).
- Real pointer Copy and confirmed Delete at 320 and 1280 pixels with CSS anchors disabled. Controls were scrolled into view and checked for visible bounds and pointer hit targets. Ciphertext metadata confirmed removal. At 320 pixels with 20px root text, Copy and confirmed Delete also passed for a long duplicate label. At 768 pixels with 20px root text, the 520px panel fit within the viewport. Outside-click field focus, Escape and explicit Close passed.
- Full suite, affected suite and build receipts live in `.scratch/theme-license/r2-*.log`. The final handoff records exact totals. Automatic UX cannot run because the project deliberately has no feature list. Optional skills remain unavailable. No vendor calls, embedded WordPress browser boot, Firefox or Safari check is claimed.

The browser first exposed transformed-width clamping and insufficient vertical room with 20px text; both were fixed before final checks. The browser harness now imports the canonical `.js` session module so Vite does not create a second module instance.
