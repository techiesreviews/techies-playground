# One link to the Melapress practice site

- Date: 2026-11-30
- Owner: opus-builder (Claude Opus 5.5), Orbit card VID-84
- Status: complete
- Disposition: kept
- Related version: 0.14.0
- Related commit/issue: VID-84 (the PR into `dev` links this record)

## Context

The Melapress WordPress security videos send viewers to a free practice WordPress site: the made-up Northstar Computer Repair business, with Challenges 01–04 built into a lab must-use plugin. Until now the only way in was a very long `playground.wordpress.net/#{…}` link with the whole Blueprint in the URL fragment, which is hard to put in a video description or say out loud, and there was no page explaining the challenges, the practice logins or where emails go.

## Hypothesis and success criteria

One short, stable address (`play.techies.tools/northstar`) can carry everything a viewer needs. Success means:

- `/northstar` and `/northstar/` show the practice page, not the React app;
- its button opens the official public Playground (`playground.wordpress.net`, not our own Playground host) and the Northstar site loads with Challenges 01–04 under Tools → Lab settings;
- the page works under the launcher's strict CSP (`script-src 'self'`, no inline script);
- the lab is never offered as a downloadable plugin ZIP.

## Options considered

- **Keep the long fragment link** (`#{blueprint JSON}`). It needs no server change, but the link is about 30 KB, breaks in many places that shorten or wrap links, and must be regenerated whenever the lab changes.
- **`?blueprint-url=` pointing at a copy of the Blueprint on this site** (chosen). The button link is short, the Blueprint lives in the repository next to its tests, and it updates with a normal deploy. Playground fetches the file from the viewer's browser, so the file needs `Access-Control-Allow-Origin`; the Worker adds it to that one path only.
- **Open the lab on our own Playground host** (`wp.techies.tools`). Rejected by the brief: viewers should land on the official Playground, and the host deliberately ships no public start pages.
- **Offer a plugin ZIP of the lab.** Rejected: `lab.php` creates administrators with public passwords and must stay inside throwaway Playground sites.

## Implementation or prototype

- `public/northstar/index.html`: a static page (the site opens on its front page, so the start steps first send viewers to the dashboard: the site name in the black bar on a computer, the gauge icon there on a phone; then Tools → Lab settings, behind Menu on a phone) in the launcher's colours and type (light only, readable from 320 px). It explains what the site is, gives one **Open the practice site** button, lists the four challenges with their plugins and videos, how to start one, the practice logins, where emails go and what to do if it doesn't load. The page writes "WP Activity Log" every time, never the bare product name.
- `public/northstar/blueprint.json`: an unchanged copy of the lab Blueprint from the November Melapress source folder. The `#…` fragment of the source launch link decodes to exactly this file, and its embedded must-use plugin matches the source `lab.php`.
- `public/northstar/northstar.js`: `northstarLaunchUrl(origin)` builds the launch link and `northstarButtonHref(location)` picks it: on HTTPS pages the button points at the page's own origin, so the preview opens the preview's Blueprint; plain-http local servers keep the production link, because the public Playground cannot fetch a Blueprint from them (review round 1). The HTML link already points at production, so the button works without JavaScript.
- `public/northstar/northstar.css`: the page styles. The header link and the button are at least 44 px tall and the small notes use the darker grey (4.5:1 or better on the page colour), after the PR's second look. With large text, a container query in `rem` stacks each practice login as labelled lines once the table is narrower than 18rem. Each cell holds a label hidden from screen readers and the login in its own span, so one tap selects only the login; the table carries explicit ARIA table roles so it stays a table for screen readers when it stacks (the PR's second second look); long words break only when nothing else fits, logins only after a hyphen, the heading size is capped by the screen width, and the challenge text moves under its number when its line would get shorter than 10rem.
- `worker.js`: adds `Access-Control-Allow-Origin: *` to `/northstar/blueprint.json` only. All other responses keep the existing headers.
- The asset binding's trailing-slash handling redirects `/northstar` to `/northstar/` (307) and serves `northstar/index.html`, so the React app's SPA fallback is never reached for these paths.

The email label on the page ("Dev Tools → Email" in the dark bar at the bottom of Playground) was read from the live public Playground on 2026-11-30 at desktop and 390 px widths. The bottom bar shows New, Playgrounds, Site Settings, Export and Dev Tools; Dev Tools reveals Blueprint, Database, Terminal, Files, Logs and Email, and Email opens Playground's inbox ("No emails yet").

## Tests and evidence

| Environment | Procedure/command | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| Node test runner | `scripts/northstar-page.test.mjs`, written before the page; first run before the implementation | Fails | Failed with `ERR_MODULE_NOT_FOUND` for `public/northstar/northstar.js` | Executed |
| Node test runner | `scripts/agents/kit unit --affected` after the implementation | Pass | `RESULT: ok unit 10/10 (2 files)` | Executed |
| Node test runner | `scripts/agents/kit unit` (full suite, after the changelog and docs) | Pass | `RESULT: ok unit 439/439 (45 files)` | Executed |
| Node test runner | New test first: every login cell carries its column label; run before adding the `data-label` attributes | Fails, then passes | 8 passed and this 1 failed; all 9 passed after the attributes were added | Executed |
| Node test runner | After the second second look, three new tests first (only the login is selectable, with a separate label hidden from screen readers; explicit table roles and hidden challenge numbers; a dashboard step before Tools → Lab settings), then the fix, which replaced the `data-label` test | Fails, then passes | 8 passed and 3 failed; 11/11 after the fix | Executed |
| Vite build | `scripts/agents/kit build` | `dist/northstar/` holds the four files | `RESULT: ok build finished`; `blueprint.json`, `index.html`, `northstar.css`, `northstar.js` present | Executed |
| Local Worker (`wrangler dev`, port 8799) | `curl -I` on `/northstar`, `/northstar/`, `/northstar/blueprint.json`, `/northstar/northstar.js`, `/nope` | 307 to `/northstar/`; page with CSP; JSON with CORS; module script; SPA index | As expected: 307 `Location: /northstar/`; 200 page with the CSP; 200 `application/json` with `Access-Control-Allow-Origin: *`; 200 `text/javascript`; SPA index for `/nope` | Executed |
| T3 browser, local Worker, 390×844 and 1280×800 | Open `/northstar`, read the page, the button link and the console | Page renders, no CSP errors, button rewritten to the local origin | As expected; button link `https://playground.wordpress.net/?storage=temp&blueprint-url=http%3A%2F%2F127.0.0.1%3A8799%2Fnorthstar%2Fblueprint.json`; no console errors from the page | [phone-390.png](2026-11-30-northstar-practice-page/phone-390.png), [desktop-1280.png](2026-11-30-northstar-practice-page/desktop-1280.png) |
| Public Playground, local Blueprint | Open the rewritten link while the local Worker ran | Not a valid end-to-end test (the local server is plain `http` on the tester's machine) | `Blueprint could not be downloaded … Failed to fetch` (`ERR_CONNECTION_REFUSED`; the local Worker had already stopped) | Executed; inconclusive by design. The end-to-end check runs on the preview after landing on `dev` (see the PR) |
| Public Playground, Blueprint over HTTPS (T3 browser, 1280×800) | Pushed the branch and opened `https://playground.wordpress.net/?storage=temp&blueprint-url=` with the branch's `public/northstar/blueprint.json` on `raw.githubusercontent.com` (commit `6e7637d`, public, sends `Access-Control-Allow-Origin: *`), the same request shape the button makes | Northstar site loads signed in as lab_admin; Tools → Lab settings lists Challenge 01–04; Challenge 01's button works; Dev Tools → Email opens | As expected: "Northstar Computer Repair — fictional practice site", "Howdy, lab admin", 3 users; the first wp-admin visit showed WP Activity Log's setup prompt (the page's troubleshooting says choose No; No closed it); Tools → Lab settings showed Challenge 01–04; Challenge 01 answered "Challenge 01 ready. The original pages and accounts are unchanged."; Email opened "No emails yet" | Executed |
| T3 browser, built `dist/` on a local static server, 320×640, 360×800, 390×844 | After review round 2 (passwords may wrap; the button keeps the production link on plain http): scroll to Practice logins, measure page and table widths, screenshot | Every username and full password visible, no sideways page scroll, no hidden table overflow, breaks only after a hyphen | As expected: page `scrollWidth` 305 / 345 / 375 (under the viewport); table `scrollWidth` equals its box (265 / 305 / 335); passwords wrap only after a hyphen (at 390 px only `Northstar-Owner-Only!2026` wraps); button link stays `…blueprint-url=https%3A%2F%2Fplay.techies.tools%2Fnorthstar%2Fblueprint.json` on http. The 390 px row above recorded the round-1 behaviour (button rewritten to the local origin), which round 2 replaced | [logins-360.png](2026-11-30-northstar-practice-page/logins-360.png), [logins-390.png](2026-11-30-northstar-practice-page/logins-390.png) (the 320 px shot was replaced by the next row) |
| T3 browser, built `dist/` on a local static server, 320×640, 360×800, 390×844, 1280×800, root text at 100% and 200% | After the PR's second look (header link 44 px, note contrast) and the 200% text check: measure page and table widths, the header link height, and every word that spans two lines | No sideways scroll at any size, no hidden table overflow, no word split mid-word, header link at least 44 px | As expected. Page `scrollWidth` 305 / 345 / 375 / 1265 at both sizes; table box equals its content (100%: 265 / 305 / 335 / 672; 200%: 225 / 265 / 295 / 1137); the logins stack at 320 px (100% and 200%) and at 360 / 390 px with 200% text, and stay side by side otherwise; header link 44 px; the heading is 32 px at 320 px and 44.8 px with 200% text; the only words on two lines are passwords broken after a hyphen | [logins-320.png](2026-11-30-northstar-practice-page/logins-320.png), [logins-320-text-200.png](2026-11-30-northstar-practice-page/logins-320-text-200.png), [top-320-text-200.png](2026-11-30-northstar-practice-page/top-320-text-200.png), [logins-390-text-200.png](2026-11-30-northstar-practice-page/logins-390-text-200.png) |
| T3 browser, built `dist/` on a local static server, 320×640 and 390×844, root text at 100% and 200% | After the second second look: select a whole password cell, read the selection, the accessibility tree and the widths | Only the login is selected; the cell keeps the table roles and its name is the login alone; widths as before | As expected: selecting the whole cell gives `Bramble-Lab-Only!2026` only (the label is `user-select: none`); accessibility tree shows table, rowgroup, row, columnheader "Username"/"Password" and cells named only by the login, with the labels and challenge numbers hidden; page 305 / 375 wide, table box equals its content; at 390 px with normal text the labels are hidden and the table sits side by side | [logins-320.png](2026-11-30-northstar-practice-page/logins-320.png) (retaken) |
| Node test runner | After the PR's third second look, a new test first: the start steps say to tap the gauge icon on a phone, to tap Menu before Tools, and never mention a house icon; then the new wording | Fails, then passes | 11 passed and this 1 failed (the steps still said "a house icon on phones"); 12/12 after the fix | Executed |
| Public Playground, Blueprint over HTTPS (T3 browser, 390×844) | Opened the branch's Blueprint (commit `81a5056`) on `raw.githubusercontent.com`; on the front page read the black admin bar, tapped its first icon, then tapped Menu | Front page: first icon is the dashboard gauge with the site name hidden; it opens wp-admin; Tools is only in the Menu list | As expected: the bar showed the gauge, Edit Site, Customize, New, Edit Page and the account icon, with the site name only as the gauge's accessible name; tapping it opened wp-admin (WP Activity Log's log viewer, then its setup prompt, closed with No); there the first icon is Menu (☰) and the second the house, and Tools appeared only after tapping Menu | [playground-front-390.png](2026-11-30-northstar-practice-page/playground-front-390.png), [playground-menu-390.png](2026-11-30-northstar-practice-page/playground-menu-390.png) |

## Result

The page, the Blueprint copy and the CORS header work locally and in tests, and the public Playground loads this Blueprint over HTTPS with a working lab (Lab settings, Challenge 01, the email viewer). The same run against `preview-play.techies.tools/northstar` passed after landing on `dev` (PR #78 comment; see follow-ups). A follow-up (0.14.1) marks the logins `translate="no"` and adds the `-webkit-` prefix to the copy-on-tap rules, and gives the challenge list `role="list"` so VoiceOver keeps its order with the markers off; `northstar-page.test.mjs` checks both, 12/12.

## Disposition and rationale

Kept. The short `?blueprint-url=` link is easy to put in video descriptions, the Blueprint is versioned and tested in the repository, and the CORS opening is limited to one public, non-secret file.

## Documentation impact

- `docs/architecture.md`: the module map, the Worker's CORS header and a Northstar practice page section.
- `docs/rebuild-spec.md`: the Northstar practice page behaviour.
- `docs/data-contracts.md`: the public practice Blueprint and its throwaway-only rule.
- `docs/testing.md`: `northstar-page.test.mjs`.
- `CHANGELOG_ENTRIES` 0.14.0 and the version in `package.json` and `package-lock.json`.

## Follow-ups and open questions

- Proven on the preview on 2026-11-30 (PR #78 comment): on `https://preview-play.techies.tools/northstar` the button opened Playground with the preview's Blueprint through the Worker's CORS header, the site loaded signed in as lab_admin, Lab settings showed Challenges 01–04, Challenge 01 reported ready, and Dev Tools → Email showed "No emails yet". Checked at desktop size only.
- The links in the video descriptions are the lead's part of VID-84.
- If the lab changes in the source folder, copy the new Blueprint here; the tests check the logins on the page against it.
