# Change and experiment records

Create one immutable Markdown file per meaningful product experiment, behavior change, architectural decision, regression investigation, or removal.

## Naming

Use:

```text
YYYY-MM-DD-short-descriptive-name.md
```

If multiple records share a date, make the slug unique. Copy `TEMPLATE.md`; do not edit the template in place.

## Lifecycle

1. Start the record before or with implementation and mark it `proposed` or `in-progress`.
2. Describe the current behavior and hypothesis before testing.
3. Record exact test evidence and observed results, including failures.
4. Set one final disposition: `kept`, `reworked`, `removed`, `rejected`, or `inconclusive`.
5. Link follow-up records instead of rewriting history.

## Evidence quality

Prefer, in order:

- repeatable automated test and commit;
- numbered manual procedure with environment and captured result;
- screenshot/recording tied to a commit and viewport;
- source inspection, explicitly labeled as inspection rather than execution.

“Looks good” is not enough. Record what was expected, what occurred, and any untested paths.

## Index

- [Miniflare now uses ws 8.23.4](2027-01-02-ws-override.md). This replaces the December advice on when to remove the override.
- [2026-12-02-course-moves-to-techies-review.md](2026-12-02-course-moves-to-techies-review.md) — production `wp.techies.tools` also lets `techies.review` frame it, because the course moved to `techies.review/learn/cybersecurity/` (VID-88).
- [2026-12-02-northstar-address-gone.md](2026-12-02-northstar-address-gone.md) — `/northstar` and everything under it answer 404 instead of redirecting; the course lives only on `csm.techies.review`; supersedes the redirect in the page-removed record.
- [2026-12-02-northstar-page-removed.md](2026-12-02-northstar-page-removed.md) — the Northstar practice page and its public Blueprint are removed; `/northstar` and `/northstar/` redirect (301) to the Melapress course on `csm.techies.review`; supersedes the 2026-11-30 page record.
- [2026-12-02-isomorphic-git-and-ws-overrides.md](2026-12-02-isomorphic-git-and-ws-overrides.md) — overrides isomorphic-git 1.38.8 and ws 8.23.0 above new high advisories that blocked every deploy; supersedes the 1.38.6 override.
- [2026-12-02-csm-course-embeds-playground-host.md](2026-12-02-csm-course-embeds-playground-host.md) — production `wp.techies.tools` also lets the password-protected Melapress course at `csm.techies.review` frame it, so the course's lab no longer opens on the public Playground (VID-88).
- [2026-11-30-northstar-practice-page.md](2026-11-30-northstar-practice-page.md) — short `/northstar` page that opens the Melapress practice site in the public Playground through a `blueprint-url` link (VID-84).
- [2026-12-01-design-report-list-roles.md](2026-12-01-design-report-list-roles.md) — marker-less lists in the local design report keep `role="list"`, so Safari with VoiceOver still reads their count (TOOLS-507).
- [2026-11-25-shared-wordpress-org-artwork-check.md](2026-11-25-shared-wordpress-org-artwork-check.md) — plugin and theme directories share one artwork check, each naming its own image host; no behaviour change (TOOLS-422).
- [2026-11-24-design-report-review-fixes.md](2026-11-24-design-report-review-fixes.md) — visible layout notes, honest 99% boundary scores, and unclipped slider endpoints (TOOLS-457).
- [2026-11-24-design-report-look.md](2026-11-24-design-report-look.md) — approved offline results-page layout, saved display states, plain-word notes and public-fixture comparison evidence (TOOLS-450).

- [2026-11-23-preserve-licence-list-on-read-error.md](2026-11-23-preserve-licence-list-on-read-error.md) — license metadata read failures keep previous state, warn clearly and pause launch instead of skipping saved keys (TOOLS-438).

- [2026-11-23-preserve-unreadable-saved-lists.md](2026-11-23-preserve-unreadable-saved-lists.md) — unreadable recipe/history lists stay intact with notices; history writes only on explicit mutations (TOOLS-437).

- [2026-11-23-gutenberg-design-test.md](2026-11-23-gutenberg-design-test.md) — signed-in Codex rebuilds a fixed native Gutenberg sample, captures desktop/phone comparisons and runs both real testers in a standalone private report.

- [2026-11-23-launch-cancels-waiting-recipe.md](2026-11-23-launch-cancels-waiting-recipe.md) — newer launches cancel deferred saved-row actions; explicit fallback and fresh-save behavior checks (TOOLS-374).
- [2026-11-23-recipe-id-actions.md](2026-11-23-recipe-id-actions.md) — all saved-row actions follow pending renames; external replacement and clearing cannot redirect old actions (TOOLS-374).
- [2026-11-23-recipe-edit-sessions.md](2026-11-23-recipe-edit-sessions.md) — imports start separate edits; pending renames follow the last saved ID (TOOLS-374).
- [2026-11-23-delayed-recipe-save-keeps-edit.md](2026-11-23-delayed-recipe-save-keeps-edit.md) — deferred saves and removals preserve the current edit and rename identity (TOOLS-374).
- [2026-11-23-land-recipe-tabs-fix.md](2026-11-23-land-recipe-tabs-fix.md) — saved-recipe reconciliation rebased beside dev's shared ZIP queue (TOOLS-374).
- [2026-11-19-recipe-tabs-and-picker-batches.md](2026-11-19-recipe-tabs-and-picker-batches.md) — original recipe and picker regression evidence, superseded by the November 23 records (TOOLS-374).
- [2026-11-23-private-runner-proof.md](2026-11-23-private-runner-proof.md) — on-demand headless runner, private reports and genuine Query Monitor/free Code Profiler go/no-go proof (TOOLS-411).
- [2026-11-22-mid-width-upload-control.md](2026-11-22-mid-width-upload-control.md) — saved upload labels stay icon-only below 1041 px; installed plugins with follow-up problems retain an accurate headline (TOOLS-403).
- [2026-11-22-release-review-fixes.md](2026-11-22-release-review-fixes.md) — shared ZIP queue, compact upload states, preserved external tester selections, accurate post-install failures, and saved-site boot diagnosis (TOOLS-403).
- [2026-11-22-playground-3-1-65-and-daily-check.md](2026-11-22-playground-3-1-65-and-daily-check.md) — Playground 3.1.65 pins, daily scheduler investigation, and hosted plugin/tester acceptance (TOOLS-403).
- [2026-11-22-uploaded-plugins-live-install-and-tester-editions.md](2026-11-22-uploaded-plugins-live-install-and-tester-editions.md) — uploaded plugins activate in open sites; free and Pro tester selections replace each other (TOOLS-402).
- [2026-11-22-big-text-on-small-phones.md](2026-11-22-big-text-on-small-phones.md) — at 320 px with 200% text, the Playground top bar and close confirmation wrap below 20 rem so Close, Keep open and Discard and close stay on screen with 44 px+ non-overlapping tap areas, and the launcher has no sideways scroll (TOOLS-398).
- [2026-11-21-checks-panel-overview-and-open-page.md](2026-11-21-checks-panel-overview-and-open-page.md) — check-score overview and measurements follow the open WordPress page (TOOLS-388).
- [2026-11-21-checks-spinner-delay.md](2026-11-21-checks-spinner-delay.md) — separate reveal wrappers keep spinner motion and its 200 ms reveal delay independent.
- [2026-10-31-land-on-dev.md](2026-10-31-land-on-dev.md) — changes land on `dev` and `main` only takes `dev` (`kit pr --release --base main`); the WordPress sync opens its PRs against `dev` once the change is released to `main`.

- [2026-10-31-factory-hooks.md](2026-10-31-factory-hooks.md) — the brief-guard and stop-guard hook entries from the shared Agent Kit: a child's brief comes from `kit brief`, and a turn waits for its own `kit go` job.
- [2026-10-31-line-endings.md](2026-10-31-line-endings.md) — `.gitattributes` `* text=auto eol=lf` from the shared Agent Kit; a `core.autocrlf=true` checkout keeps LF (112 CRLF files before, none after).
- [2026-11-05-messages-to-lex.md](2026-11-05-messages-to-lex.md) — the kit's "Messages to Lex" rule added to `AGENTS.md` by `kit init`; application unchanged.
- [2026-11-14-self-hosted-playground.md](2026-11-14-self-hosted-playground.md) — our own copy of WordPress Playground on wp.techies.tools (preview on preview-wp.techies.tools) with a same-origin CORS proxy, instead of playground.wordpress.net.
- [2026-11-14-tests-before-host-deploy.md](2026-11-14-tests-before-host-deploy.md) — a `test` job that the Playground host and launcher deploy jobs both need, so failing tests deploy nothing.
- [2026-11-14-cors-proxy-php-path.md](2026-11-14-cors-proxy-php-path.md) — the CORS proxy moves to `/cors-proxy.php`, a path Playground's service worker does not cache (it had served one proxied answer for every URL); URLs containing `wordpress-static.zip` are refused.
- [2026-11-14-cors-proxy-identity-ranges.md](2026-11-14-cors-proxy-identity-ranges.md) — the CORS proxy asks for uncompressed bytes on HEAD and range requests, so sizes and byte offsets describe the file.
- [2026-11-14-cors-proxy-compressed-ranges-open.md](2026-11-14-cors-proxy-compressed-ranges-open.md) — on the deployed preview, Cloudflare still compresses ranged answers from compressing targets, so the identity header does not take effect; open, ZIP ranges unaffected.
- [2026-11-14-cors-proxy-origin-headers-ranges.md](2026-11-14-cors-proxy-origin-headers-ranges.md) — proxied answers never carry `Clear-Site-Data`, `NEL`, `Report-To` or `Set-Login` (a guard for compressed ranges was dropped: Cloudflare hides their encoding).
- [2026-11-20-cors-proxy-ranges-cut-from-whole-file.md](2026-11-20-cors-proxy-ranges-cut-from-whole-file.md) — the CORS proxy cuts GET ranges from the whole file itself, so ranges of files the target compresses come out right; answers the open compressed-ranges record (preview check pending).

- [2026-10-30-shared-agent-kit.md](2026-10-30-shared-agent-kit.md) — the project-local kit copy replaced by the shared Agent Kit; `npm test` no longer runs kit tests; the built site is expected unchanged (post-merge check pending).

- [2026-10-17-release-0.8.3-token-retry.md](2026-10-17-release-0.8.3-token-retry.md) — updated token enables successful 0.8.3 deployment; exact-run checks, live assets and production selected-plugin behavior verified.

- [2026-10-17-release-0.8.3-deployment.md](2026-10-17-release-0.8.3-deployment.md) — 0.8.3 pushed; GitHub tests/build pass, Cloudflare rejects token with 10000/9109, and live domain remains 0.8.0.

- [2026-10-17-release-0.8.3-validation.md](2026-10-17-release-0.8.3-validation.md) — immutable release review, CI-wait correction and additional uploaded-plugin/theme-count browser evidence before publication.

- [2026-10-17-ci-wait-sha.md](2026-10-17-ci-wait-sha.md) — explicit CI SHA waits remain pinned after cancellation; branch waits retain superseded-head following, with mocked-GitHub red/green coverage.

- [2026-10-17-release-0.8.3.md](2026-10-17-release-0.8.3.md) — patch release preparation for visible selected plugins, recognizable summary names and accurate selected counts; production verification is pending.

- [2026-10-17-selected-directory-plugins.md](2026-10-17-selected-directory-plugins.md) — selected repository plugins remain visible after clearing search; summary names and selected counts reflect the recipe; runtime hiccup remains independently unconfirmed.

- [2026-10-17-agent-kit-integration.md](2026-10-17-agent-kit-integration.md) — project-local doctor, Node specs, build, wait and read-only review integration; browser evidence remains separate.

- [2026-10-13-vivaldi-comparison-blocked.md](2026-10-13-vivaldi-comparison-blocked.md) — official Vivaldi 8.2.4133.84 extracted for comparison; headless browser startup fails before page navigation, so no Vivaldi Playground result is claimed.

- [2026-10-13-playground-standalone-chromium.md](2026-10-13-playground-standalone-chromium.md) — standalone Chrome 153/155 boot official WordPress 7.1.3; Chrome 155 also verifies a live temporary launcher setup; original T3 download failure's cause remains inconclusive.

- [2026-10-13-playground-firefox-comparison.md](2026-10-13-playground-firefox-comparison.md) — standalone Firefox 157.0 boots official WordPress 7.1.3 and reads worker ZIP bytes; original T3 Chromium failure's cause remains inconclusive.

- [2026-10-13-playground-download-failure.md](2026-10-13-playground-download-failure.md) — WordPress 7.1.3 worker download fails in both the launcher and official Playground; archive availability confirmed, exact cause and local remediation inconclusive.

- [2026-10-11-release-0.8.2-deployment-blocked.md](2026-10-11-release-0.8.2-deployment-blocked.md) — pipeline install/tests/build passed; Cloudflare rejected the API token and production still serves 0.8.0.

- [2026-10-11-release-0.8.2.md](2026-10-11-release-0.8.2.md) — release preparation for WordPress 7.1.3 fallback selection.

- [2026-10-11-wordpress-7.1.3.md](2026-10-11-wordpress-7.1.3.md) — WordPress 7.1.3 fallback selection; live latest resolution and older branches preserved.

- [2026-09-29-release-0.8.1-deployment-blocked.md](2026-09-29-release-0.8.1-deployment-blocked.md) — pipeline tests/build passed; Cloudflare rejected the stored API token.

- [2026-09-29-release-0.8.1.md](2026-09-29-release-0.8.1.md) — release preparation for the Elementor scope fix.

- [2026-09-29-short-playground-scope.md](2026-09-29-short-playground-scope.md) — short random runtime scope so Elementor's IDNA URL encoding no longer fatals at launch.

- [2026-09-16-release-0.8.0-deployed.md](2026-09-16-release-0.8.0-deployed.md) — successful pipeline, matching live assets and Chromium mixed-drop/persistence smoke.

- [2026-09-16-release-0.8.0.md](2026-09-16-release-0.8.0.md) — release preparation and local deployment checks.
- [2026-09-16-page-wide-package-drops.md](2026-09-16-page-wide-package-drops.md) — mixed plugin/theme ZIP drops and upload overlay.

- [2026-09-10-release-0.7.1-deployed.md](2026-09-10-release-0.7.1-deployed.md) — verified GitHub deployment and matching live security-release bundle.

- [2026-09-10-security-fixes.md](2026-09-10-security-fixes.md) — 0.7.1 fixes for credential-bearing recipes, vault cancellation, external setup visibility and vulnerable dependencies.

- [2026-09-10-security-review.md](2026-09-10-security-review.md) — Codex and Claude CLI security assessment, dependency audits and synthetic secret-handling probes.

- [2026-09-09-release-0.7.0-deployed.md](2026-09-09-release-0.7.0-deployed.md) — successful GitHub deployment and live Site/View Ctrl-click verification.

- [2026-09-09-release-0.7.0.md](2026-09-09-release-0.7.0.md) — separate preview tabs and compact reminder release.

- [2026-09-09-wordpress-link-verification.md](2026-09-09-wordpress-link-verification.md) — browser-driven Ctrl-click verification of the WordPress Site and View links; no implementation changes.

- [2026-09-09-preview-tabs.md](2026-09-09-preview-tabs.md) — separate tabs reuse the embedded runtime through launcher-origin preview pages.

- [2026-08-28-current-baseline.md](2026-08-28-current-baseline.md) — reconstructed baseline and documentation pass.
- [2026-08-28-release-0.5.0.md](2026-08-28-release-0.5.0.md) — publication of release 0.5.0 through the GitHub deployment pipeline.
- [2026-08-28-featured-plugins-first.md](2026-08-28-featured-plugins-first.md) — featured WordPress.org plugins before uploads in the empty state.
- [2026-08-28-github-star-link.md](2026-08-28-github-star-link.md) — initial GitHub repository link experiment.
- [2026-08-28-official-github-star-button.md](2026-08-28-official-github-star-button.md) — official GitHub Buttons embed experiment.
- [2026-08-28-site-styled-github-stars.md](2026-08-28-site-styled-github-stars.md) — final site-styled GitHub Star control and public count.
- [2026-08-28-unified-plugin-selection.md](2026-08-28-unified-plugin-selection.md) — shared selection surfaces for every plugin source.
- [2026-08-28-unified-plugin-checkmarks.md](2026-08-28-unified-plugin-checkmarks.md) — shared round plugin selection indicators.
- [2026-08-28-uploaded-plugin-metadata-layout.md](2026-08-28-uploaded-plugin-metadata-layout.md) — two-line uploaded-plugin metadata with internal IDs hidden.
- [2026-08-28-release-0.6.0.md](2026-08-28-release-0.6.0.md) — publication of release 0.6.0 through the GitHub deployment pipeline.
- [2026-08-28-release-0.6.0-deployment-blocked.md](2026-08-28-release-0.6.0-deployment-blocked.md) — deployment investigation showing the missing Cloudflare API token and unchanged live bundle.
- [2026-08-28-release-0.6.0-deployed.md](2026-08-28-release-0.6.0-deployed.md) — successful pipeline rerun and live 0.6.0 bundle verification.
- [2026-11-07-ci-node-24.md](2026-11-07-ci-node-24.md) — CI moved from Node 22 to Node 24; supersedes the 2026-08-28 Node 24.15.0 inconclusive result.
- [2026-11-20-playground-release-sync-and-security-checks.md](2026-11-20-playground-release-sync-and-security-checks.md) — a daily job opens one verified PR into `dev` per Playground release (all Playground pins, client and host together, with a boot test); daily security checks run npm audit, Playground advisories and Dependabot alerts; WP-CLI comes from our own Playground host.
- [2026-11-20-playground-sync-second-look-fixes.md](2026-11-20-playground-sync-second-look-fixes.md) — the update push only replaces the branch tip it checked, the advisory check also covers the packages the Playground host ships, and the boot script is renamed so a bare `node --test` does not run it.
- [2026-11-20-deploy-security-gate-and-build-artifact.md](2026-11-20-deploy-security-gate-and-build-artifact.md) — a fresh audit of `dev` finds no high advisory; every deploy waits for the npm audit and the Playground advisory check, and the Playground build reaches the host deploy as an artifact of the same run instead of through the Actions cache.
- [2026-12-24-messages-to-lex-plain-writing.md](2026-12-24-messages-to-lex-plain-writing.md) — `kit init` moved the "Messages to Lex" section in `AGENTS.md` to the kit's plain writing rules (v2); supersedes the wording of the 2026-11-05 record.
- [2026-12-24-accessibility-and-security-checks.md](2026-12-24-accessibility-and-security-checks.md) — the Checks panel gets an Accessibility and a Security row, read from the page's HTML.
- [2026-12-25-start-check-with-query-monitor.md](2026-12-25-start-check-with-query-monitor.md) — the start check of a Playground update also runs Query Monitor and fails when an admin page would stop; WordPress 7.2 joins the fallback list (IDEA-38).
- [2026-12-24-playground-host-slim-older-releases.md](2026-12-24-playground-host-slim-older-releases.md) — the Playground host keeps the newest six WordPress releases complete and slims the older ones like beta, so 3.1.72 fits Cloudflare's 20,000 files; extends the 2026-11-14 beta rule (IDEA-38).
- [2026-12-24-playground-3-1-72-query-monitor.md](2026-12-24-playground-3-1-72-query-monitor.md) — Playground 3.1.72 (app 0.15.1), because Query Monitor 4.2 stopped every admin page on 3.1.65.
- [2026-12-27-remove-setup-hints.md](2026-12-27-remove-setup-hints.md) covers shorter setup forms and the license count at launch.
- [2026-12-27-setup-safety.md](2026-12-27-setup-safety.md) covers ZIP privacy, preview tab safety and the debug log choice.
- [Recipe replacement](2026-12-28-recipe-replacement.md) covers the choice to replace a saved recipe or keep the draft.
- [ZIP uploads, saved sites and vault resets](2026-12-28-site-ownership-and-vault-reset.md) covers switching drafts, choosing a site and waiting for another tab.
- [Browser checks](2026-12-29-state-browser-checks.md) records the five Chromium checks for these flows.
- [Full recipe names and uploads across saves](2026-12-29-full-recipe-names.md) covers separate recipe IDs, site choices and the two vault reset screens.
