# Architecture

## Runtime boundaries

Techies Playground has three important execution zones:

| Zone | Runs where | Responsibilities |
| --- | --- | --- |
| Launcher | Main browser page | UI, recipe validation, local persistence, API discovery, Playground orchestration. |
| Playground runtime | Cross-origin iframe backed by WordPress Playground | WordPress/PHP/SQLite execution, Blueprint setup, plugin/theme install, updates, `wp-content` export. |
| Delivery | GitHub Actions and Cloudflare Worker | Test/build/deploy and static asset security headers. |

There is no application server or shared data store.

An independent [private runner proof](private-runner.md) is invoked only through
`scripts/private-runner.mjs`. It claims fixed local jobs, creates fresh headless browser
Playgrounds and writes private diagnostic reports in the user's data directory. It
has no listener and is neither imported nor called by the launcher. The CLI does not
replace the normal browser-local launch or access its stored sites and vaults.

The [design runner](design-runner.md) reuses that browser/tester lifecycle through a
`beforeChecks` preparation hook that returns a deferred capture step. `measureHomepage`
prepares the saved target, collects its first frontend request and five warm requests,
then runs that capture step. Before starting the browser, the official signed-in Codex CLI
returns a bounded core-block tree in an isolated private job directory. Gutenberg's
own JavaScript serializer creates the content, the WordPress REST API saves a page,
and editor parsing validates the saved readback. A minimal native block theme supplies
the sample's base typography; the AI supplies its content, layout and block styles.
Only then do Query Monitor, screenshot comparison and Code Profiler run, in that order,
on that homepage. Screenshot navigation cannot warm the request labelled cold.
The resulting layout-A page is a private local file, not a hosted launcher route.

## Module map and callers

| Module | Responsibility | Main callers |
| --- | --- | --- |
| `src/main.jsx` | Mount React in strict mode and load global CSS. | `index.html`. |
| `src/Preview.jsx` | Render a second-tab view of the active runtime and monitor its owner through BroadcastChannel. | `src/main.jsx` for `#preview=` URLs. |
| `src/lib/playground-preview.js` | Validate preview URLs, answer session probes, and generate the WordPress mu-plugin that redirects new-tab actions. | App, Preview, regression tests. |
| `src/App.jsx` | Most of the UI, application state, effects and the launch lifecycle. | `src/main.jsx`; calls every `src/lib` module and Playground packages. |
| `src/LicensePanel.jsx` | The licence screens: the Licenses panel (`LicenseManager`), the add-key form on plugin and theme rows (`AddKeyForm`), its key-plus icon, and the vault unlock prompt before launch (`VaultUnlockPrompt`). App reaches them only through their props and the vault modules. | App. |
| `src/Select.jsx` | The shared labelled select field. | App, LicensePanel. |
| `src/ChecksPanel.jsx` | The bar's Checks button and the Checks panel (the page checked, verdict, the "i" table of limits, an overview of the checks and one check open at a time with its limits, what it found and Open in tool). Presentational: App passes the run, the licence gate and the callbacks; the panel keeps only which check is open. | App. |
| `src/UpdatesControl.jsx` | The bar's Updates button and its note of what the update at start changed, plus the shared bar button class, tap target, spinner and clock time. | App, ChecksPanel. |
| `src/lib/plugin-updates.js` | The PHP that updates every plugin and theme at start (and switches updated plugins back on), its result parsing, and the bar's label and announcement. | App launch, UpdatesControl, regression tests (which run the parser on real output shapes). |
| `src/lib/recipe.js` | Recipe defaults, validation, stable package IDs, labels/version hints, Blueprint generation, recipe download. | App, saved recipes, history, persistence tests. |
| `src/lib/freemius-plugin.js` | The PHP source of the Freemius must-use plugin that every Blueprint writes (see Freemius licence calls below). | `recipe.js`, regression tests (which run it in PHP 8.3). |
| `src/lib/wordpress-versions.js` | Runtime WordPress.org version fetch, supported-version normalization, fallback and saved-version preservation. | App; release automation has parallel server-side logic. |
| `src/lib/wordpress-org-plugins.js` | Featured/search requests and safe plugin result normalization. | App. |
| `src/lib/wordpress-org-themes.js` | Search requests and safe theme result normalization. | App. |
| `src/lib/wordpress-org-images.js` | The shared artwork check: an image URL is kept only over HTTPS from the one WordPress.org image host its caller names (`ps.w.org` for plugins, `ts.w.org` for themes). | `wordpress-org-plugins.js`, `wordpress-org-themes.js`. |
| `src/lib/package-upload.js` | ZIP header detection with zip.js and global file-drag listener lifecycle. | App and regression tests. |
| `src/lib/vault.js` | IndexedDB plugin/theme ZIP CRUD and ZIP signature check. | App. |
| `src/lib/license-vault.js` | IndexedDB encrypted license CRUD, PBKDF2 derivation, AES-GCM, clipboard copy, decrypting the newest key per package for the automatic fill. | `LicenseManager`, Add key and launch in App. |
| `src/lib/vault-session.js` | The unlocked vault key for the page session, its listeners, and a launch's wait for an unlock, skip or close. | App, LicenseManager, Add key. |
| `src/lib/license-list.js` | The launcher's copy of the License vault's key list (`{ records, error, loading }`, records `null` until read) and the rule built on it: a setup with uploaded plugins waits until the list is read without an error; saved-key counts; the read and retry messages and the read time limit. | App (launch gate, live upload, Launch summary). |
| `src/lib/license-fill.js` | The PHP that hands saved keys to Freemius-based plugins (keys only in the request body), its request body, result parsing and labels, and the fill run (vault key and key reader passed in); the probe for premium Freemius plugins without a licence and the list of licences the checks wait for. | App launch. |
| `src/lib/output-marker.js` | Read the line after the last output marker in a PHP run's text (`null` when the marker is missing or the text is not a string). | `license-fill.js`, `plugin-updates.js`, App launch. |
| `src/lib/checks.js` | Which checks a recipe contains, adding one, where its results open, the checks and measure must-use plugins, reading one page's numbers, `CHECK_LIMITS`, the licence gate, and turning numbers into checks, verdict and announcement. | App, ChecksPanel, regression tests (which run the measure plugin in PHP 8.3). |
| `src/lib/page-review.js` | Reads one page's HTML for accessibility and security problems, without running it. | `src/lib/checks.js` (`measurePage`), `scripts/page-review.test.mjs`. |
| `src/lib/saved-recipes.js` | Parse, validate, upsert, rename-replace, serialize and reconcile saved recipe writes against current storage (Web Locks where supported). | Recipe library. |
| `src/lib/recipe-library.js` | In-memory record identities, per-record save/remove/resolve queues, external-change checks and storage-event refresh. | App and handler regression tests. |
| `src/lib/spinup-history.js` | Safe history normalization, cap, persisted-environment deduplication, read-error state and guarded mutation persistence. | App. |
| `src/lib/plugin-preferences.js` | Local-package search and recently-selected ordering. | App for plugins and themes. |
| `src/lib/playground-persistence.js` | Unload warning rule, one-time default migration, site ID, history persistence label. | App and history. |
| `src/styles.css` | Tailwind import/theme, body defaults, selection color, license-popover positioning/animation, Checks panel slide-in, its two views, the "i", rolling numbers and the delayed spinner, reduced motion. | `src/main.jsx`. |
| `worker.js` | Serve `dist` through asset binding and add security headers; answer 404 for the removed `/northstar` address. | Cloudflare Workers. |
| `scripts/sync-wordpress-release.mjs` | Detect a new WordPress release branch and prepare fallback/version/changelog edits. | npm script and scheduled workflow. |
| `scripts/private-runner.mjs` | On-demand TOOLS-411 proof: fixed local queue, headless browser Playground, private reports. | Run by hand only; not imported by the launcher. |
| `scripts/design-runner.mjs` | TOOLS-417 fixed Gutenberg sample, signed-in Codex generation, saved native readback, visual captures and standalone report. | Separate CLI; reuses private-runner, never imported by the launcher. |
| `scripts/design-report.mjs`, `scripts/design-report.css`, `scripts/design-report-assets/` | TOOLS-450 report finalization, server-rendered page, comparison controls, styles and embedded local fonts. | Used by the design CLI only; no launcher bundle dependency. |
| `scripts/design-report-check.mjs` | Offline report browser check with public pixel-difference fixtures, injected tester data, and focused slider-end screenshots and hit tests. | Explicit diagnostic CLI; no AI, WordPress or hosted service. |
| `scripts/design-runner-heading-check.mjs` | Real browser regression replay with a saved AI response and an H2 title; requires captures and both real testers. | Explicit diagnostic CLI; never calls AI or the launcher. |
| `scripts/configure-cloudflare-deploy.ps1` | Securely configure GitHub deployment secret/variables and trigger workflow. | One-time maintainer action. |

All `*.test.js` and `*.test.mjs` files are direct Node tests for their sibling module.

## State ownership

`App` owns the active recipe and orchestration state. Derived views use `useMemo`; persistent data uses narrow library functions. There is no state context or reducer. `recipe-library.js` gives each observed row an in-memory identity that follows its resulting ID across renames. Save, Remove, Select, Edit and Start for that identity queue behind its pending operations; unrelated recipes remain usable. The library rereads storage inside each write, under a Web Lock where available. A changed record at the same ID invalidates the old identity instead of allowing an older action to overwrite or remove the replacement. Failed writes leave the identity unchanged and the queue can be retried.

The library chooses a row by full name inside the lock. A different name can use a numbered suffix. The launcher selects the ID returned by the save. A matching name that would replace another row requires confirmation outside the lock and a fresh version check inside it.

The upload queue tracks the draft number separately from the edit session. Saving can end an edit without changing which draft receives queued ZIPs.

A draft revision and an edit session remain separate. An accepted import clears the previous selection/edit identity and starts its own session. A save completion from another session cannot change the current edit; a newer field revision retains its draft and follows the saved identity. Only the unchanged initiating revision completes selection and leaves editing. Select/Edit/Start resolve the latest record after pending operations and capture both the draft revision and launch counter; a newer edit or launch cancels their deferred application. Start checks the launch counter again before starting the runtime. Export snapshots the current draft immediately; it never dereferences a saved ID. Copying uses Select, a changed name and Save; there is no Duplicate or Clear library control.

The actual storage listener queues a fresh read after operations already in flight and writes nothing back. External clearing immediately invalidates old identities, including an unsaved first save waiting for a lock. A removed target cannot be recreated by an already queued save. Reconciliation clears missing selection/edit IDs while leaving draft fields intact. History IDs belong to `spinup-history.js`, so choosing/removing a history entry does not mutate the saved-recipe library.

Both saved-list parsers distinguish a missing key from an unreadable whole list and retain per-record filtering within readable arrays. The recipe library's `read()` and history's `readSpinupHistory()` expose `{ records, error }` for the UI without writing. Notices remain beside the setup controls across tabs; damaged lists do not show a misleading empty-list message. Saved-recipe writes reparse under the existing lock; history uses `updateSpinupHistory` only on append/removal, never from a persistence effect. Failed history persistence stays local to its notice so a ready Playground remains open. See [TOOLS-437 evidence](changes/2026-11-23-preserve-unreadable-saved-lists.md).

`App` keeps license metadata in `licenseStorage` (`{ records: null, error: '', loading: true }`), mirrored to `licenseStorageRef`, and guarded by a monotonic `licenseReadIdRef` plus a 10-second read timeout (`LICENSE_READ_TIMEOUT_MS`) so hung or out-of-order `listLicenseMetadata()` calls cannot stall or overwrite newer state. A read failure preserves the previous `records` value (staying `null` on initial failure rather than coercing to `[]`), sets a plain-language read error shown with a **Try again** button (`aria-disabled` while retrying, `any-pointer-coarse:min-h-11` for touchscreen laptops and phones, distinct message if a retry fails again) in the setup notice block (plus a short pause alert in `LaunchSummary` when uploaded plugins are selected), and blocks Launch/Start only for setups with uploaded plugins (`keysBlockLaunch`) while the list is unloaded, loading, or errored. `startSavedRecipe` invokes `launchRef.current` and `launch` reads `licenseStorageRef.current` so a deferred Start waiting on a save lock always checks current license readiness and saved-key metadata. Setups without uploaded plugins remain launchable; `installLiveUploads` also reads `licenseStorageRef.current`, reporting one notice per upload batch (copy from Licenses or restart) and keeping checks waiting without probing Freemius when license keys are unavailable or still loading, and filling matching keys from fresh metadata when available. A later successful refresh clears the error and updates `records`. Vault encryption, storage and key format remain unchanged. See [TOOLS-438 evidence](changes/2026-11-23-preserve-licence-list-on-read-error.md).

Directory-plugin display metadata is cached in an in-memory `Map` as featured and search results arrive. Selected directory rows survive an empty or changed search, and the launch summary resolves selected plugin names from this cache or local vault metadata. Public slugs/IDs are display fallbacks when metadata is unavailable. Featured cards avoid duplicate rows at empty search. This cache is not persisted and does not alter recipes, Blueprint setup, or OPFS site identity. See [the selected-plugin regression record](changes/2026-10-17-selected-directory-plugins.md).

Important refs are intentionally not state:

- `clientRef`: the ready Playground client.
- `launchIdRef`: invalidates stale asynchronous work after close/relaunch.
- `iframeRef`: runtime host and explicit blanking on close/failure. Close and failure also replace the frame element (`playgroundFrameKey`), so a start still running on the old frame cannot attach to the next launch.
- Vault session (`src/lib/vault-session.js`, module state read with `useSyncExternalStore`): the unlocked `CryptoKey` for the page session, excluded from rendering and persistence. Lock clears it; closing the manager does not.
- License manager session ref: AbortController shared by the manager's vault operations; lock starts a fresh one, while close/unmount abort it. Async continuations cannot restore cleared UI state.
- `unlockResolveRef`, `launchAbortRef`, `launchedRecipeRef`: the pending launch unlock, cancellation of the automatic key fill on close, and the recipe the running site was launched from (for Checks).
- File input refs: enable styled buttons to trigger native file selection.

## Launch data flow

```text
Recipe + local package IDs
  -> validateRecipe and confirm external setup sources when present
  -> resolve `latest` to exact WordPress version
  -> claimSite for browser storage (check the full name and versions under a Web Lock when available)
  -> buildPlaygroundBlueprint
  -> startPlaygroundWeb
       -> verify running WordPress version with PHP
       -> establish/resume OPFS mount
       -> install local plugin ZIPs, activate them, and verify activation in a separate request
       -> install and verify local theme
       -> fill saved licence keys
       -> update plugins and themes (networking allowed only)
       -> navigate to landing page
  -> append safe spin-up metadata
  -> run the checks once when checks are in the setup and every needed licence is active
```

The checks and the updates write only to their own state (`checksRun`, `pluginUpdates`); a result that arrives after the site closed or relaunched is dropped (`launchIdRef` for the updates, the client in `clientRef` for a check run). `licensedPackageIds` keeps which plugins needed a licence at launch (saved-key plugins, then premium Freemius plugins that cannot use their premium code; every uploaded plugin when the probe failed), so the gate stays closed after Start without keys. `siteLicensedIds` keeps which of them WordPress already reports as licensed, so a saved site with an active licence does not wait.

Directory packages are included as Blueprint resource steps. Before those steps, a PHP step deactivates only competing editions of testers selected in the resolved setup, including on resumed sites; testers activated separately inside WordPress and absent from the setup are left alone. The site’s `techies_launcher_testers` option records only selected editions confirmed active after installation, so a later Turn off can deactivate launcher-owned testers on resume. Sites without that ownership record keep unselected testers. Local packages cannot be embedded in a serializable recipe, so they are installed after the client is ready using their IndexedDB `File` objects.

### Uploaded plugins in a running site

The sequential queue, shared by drops and the ZIP picker, saves the ZIPs and then installs uploaded plugins into the captured ready client through `src/lib/uploaded-plugins.js`. Closing a launch stops the queue waiting for WordPress, even when the frame never replies. Pending ZIPs still reach the local library in order. Installation uses the Blueprint installer without activation, followed by quiet PHP activation and a separate active-state probe. The probe stores failed plugin basenames only in a WordPress option; a must-use plugin shows the failure on the corresponding Plugins row. Vendor output is never copied into launcher state. The launch id and client identity discard stale continuations. Upload/storage and installation failures are returned separately from activation and post-install setup/navigation problems. The latter keep an Added with problems headline and the installed result, with the reason beside the control, unless another ZIP in the same batch failed, in which case Upload failed lists both reasons. Adding a tester installs the measurement helpers and registers the page watcher once per client; the existing licence fill and probe keep the licence gate current.

## Preview tabs

Each launch receives a short random `launcher-<12 hex>` runtime scope (see `createLauncherScope`); the stable OPFS site identity is unchanged and is not part of the scope. Playground places the scope in every WordPress URL, and plugins such as Elementor IDNA-encode whole URLs by splitting on dots, so `net/scope:<scope>/wp-admin/admin` must stay under the 63-character DNS label limit. After readiness, App writes `techies-preview.php` into WordPress's mu-plugins directory on every launch, including resumes. Its admin/frontend script handles Ctrl/Cmd/Shift-click, middle-click, `_blank` links and direct `window.open(scopedUrl)` calls for the current scope. Ordinary navigation, downloads and external links keep their behavior.

### Saved keys filled in at launch

When uploaded plugins of the launched recipe have a saved key, the launch asks for one vault unlock per page session, installs the plugins (recording each installed folder from `installPlugin`'s `assetPath`), decrypts the newest key per plugin and runs `LICENSE_FILL_CODE` once through `client.run` with the keys as the POST body. The PHP loads WordPress as user 1, finds each folder's Freemius instance and calls its public `activate_migrated_license`, which opts the site in with the key or activates it on a registered install; an already active valid licence is left alone, and any message that repeats the key has it replaced with `[key]`. The key leaves the browser only as the SDK's own request to Freemius, through the CORS proxy below when the browser blocks it. Results reach the Licenses button and the manager, never a log or history.

### Freemius licence calls

Every Blueprint writes `techies-freemius.php` into WordPress's mu-plugins directory (a `writeFile` step before any package installs, on new and resumed sites alike). For requests to `api.freemius.com`, `sandbox-api.freemius.com` and `wp.freemius.com` only, its `pre_http_request` filter copies the `Date` header into the `auth_date` query parameter (browsers never send `Date` from `fetch()`, and Freemius signs with it), adds `X-Cors-Proxy-Allowed-Request-Headers: authorization` (the proxy forwards the signature only on that opt-in) and sends the request straight to the CORS proxy, `/cors-proxy.php?<url>` on the site's own scheme, host and port. The proxy is needed: the Freemius SDK rejects any API answer whose `X-API-Server` header it cannot read, which Freemius never exposes to browsers, and a PUT with a body fails the browser's CORS check on `Content-MD5`. Going straight to it, rather than letting Playground retry through it after a failed direct attempt, keeps the request body in Firefox: Playground's retry (`fetchWithCorsProxy` in `@php-wasm/web-service-worker`) resends `Request.body`, which Firefox does not expose, because its streamed-upload probe passes in Firefox (Firefox turns the stream into the text `[object ReadableStream]`). Our build of Playground now fixes that retry for every plugin (`playground-host/playground-core.patch`, applied by the deploy workflow before the build; see [the core patch record](changes/2026-11-20-playground-core-request-body-firefox.md)), but the direct route stays: it skips a failing first attempt and does not depend on the patch. A call to the site's own host succeeds on the first attempt, so the retry never runs. Without a usable site address the plugin still stamps and opts in, and sends to Freemius directly. Licence systems that sign differently, such as WooCommerce.com-style updaters, are not covered. See [the change record](changes/2026-11-14-freemius-licence-activation.md) and [the Firefox follow-up](changes/2026-11-15-freemius-activation-firefox.md).

New tabs open the launcher origin with `#preview=<encoded scoped URL>`. Preview mounts only the scoped content iframe, never another WordPress runtime or OPFS mount. Keeping the same top-level site preserves the remote service worker's storage partition. An origin-local BroadcastChannel probes the original launcher every three seconds; the iframe mounts after a reply. Explicit close/failure removes it immediately; missing replies show an unavailable message after roughly 15–18 seconds, subject to background timer throttling. A later reply can restore a timed-out view.

The original launcher must remain open. Native context-menu navigation and plugins that open an empty window then assign its location are not covered by the click/direct-window interception. See [the investigation and browser evidence](changes/2026-09-09-preview-tabs.md).

## Persistence lifecycle

The launcher asks about an ambiguous earlier folder before requesting the saved-site lock. Under the lock it checks the latest site IDs and owners before recording the owner. An unreadable list stops a browser-saved launch. Temporary launches skip those lists.

Where Web Locks are available, the launcher takes a lock for the host and site ID before starting WordPress. A second launcher can ask for a handover over a BroadcastChannel. It can start only after the browser gives it the lock. The ten-second timeout ends as soon as the holder answers. Close and handover send a final PHP request and await `unmountOpfs('/wordpress')`, which drains the file journal before detaching. A failed save keeps the lock and offers a running site the option to stay open. An unfinished launch shows its error with a way to close.

When the browser cancels a queued request, that tab sends `stopped` with its request ID. The holder remembers that reply during the save. After a failed save or **Close without saving**, the holder sends `failed` unless the requester already stopped. Before releasing a discarded site, it waits for the matching `stopped` reply or ten seconds if the requester disappeared.

After saving, the original tab queues behind the requester before releasing the lock. The requester confirms the grant with an `acquired` message. The original tab then withdraws from the queue. If the requester cancels or disappears before confirming, the browser returns the lock to the original tab. It reconnects the same directory with `opfs-to-memfs` before restoring the client and preview replies.

Before a resume, the launcher asks a hidden `remote.html#saved-site` frame to read the saved preview session name. The host stops before starting WordPress. It answers only its parent on an allowed launcher origin. A reply to a ping on the saved preview channel identifies an older tab that still has the site open. Older versions can miss a ping, so users should close those tabs before upgrading.

For a new browser-saved site, the Blueprint performs WordPress installation and one-time setup. After readiness, `mountOpfs` synchronizes `/wordpress` from memory into `private-playground-launcher/sites/<site-id>` and the site ID is remembered.

For a known site, `startPlaygroundWeb` receives the mount with `opfs-to-memfs`, `shouldInstallWordPress: false`, and a Blueprint with one-time Multisite/WXR setup omitted. Normal safe configuration steps and package installation can still run.

History labels use the remembered-site list. On launch the host checks the actual folder without creating it. Only a missing or empty folder prompts the user to start again. **Start a new site** runs the recipe from scratch and checks the folder again before copying files. **Not now** has focus and leaves storage alone. An unreadable folder stops the launch. A nonempty folder always follows the normal resume path, even if WordPress later fails.

## External integrations

| Integration | URL/host | Purpose | Failure behavior |
| --- | --- | --- | --- |
| WordPress core version API | `api.wordpress.org/core/version-check/1.7/` | Runtime selector and exact latest resolution. | Page load keeps fallback; launch with `latest` fails closed. |
| Plugin directory API | `api.wordpress.org/plugins/info/1.2/` | Featured and searched plugins. | Non-blocking unavailable/empty message. |
| Theme directory API | `api.wordpress.org/themes/info/1.2/` | Searched themes. | Non-blocking unavailable/empty message. |
| Playground host | `wp.techies.tools` (preview: `preview-wp.techies.tools`), `playground-host/` | Our build of Playground's website, without its pages: `client/index.js`, `remote.html` (and the `wordpress-bridge.html` and `wordpress-popup.html` it opens), PHP and WordPress builds. The newest six WordPress releases are complete; beta and older releases keep their archive, static ZIP, asset list and first-page files, and Playground loads the rest from the ZIP. The public website pages (`index.html`, `api.html`, the builder, demos and the other start pages) are left out, because they start a Playground from their URL on the origin that holds saved sites and filled licence keys; CI refuses to deploy a host folder with any other page and checks the host answers 404 for `index.html`. The prepared `remote.html` starts with a small script, ahead of Playground's own: Playground starts only inside a launcher's frame on another origin, so `remote.html` opened as its own window, or framed by a page of the host origin (such as a copy of the old website a browser still has cached, which Playground's service worker would serve until the next Playground release), stops loading and shows nothing (the browser check is in the change record); the script also deletes such cached pages from Playground's caches. The launcher imports the client from here because `startPlaygroundWeb` only accepts a `remote.html` from the client's own origin. Only the origins in `deploy-site.yml`'s `launcher_origins` may frame the host (`frame-ancestors`): in production the launcher, the whole `https://techies.review` origin (for the cybersecurity course at `techies.review/learn/cybersecurity/`, source in `techies-reviews/learn/cybersecurity`; `frame-ancestors` cannot narrow to a path, and browsers keep the host's storage separate per top-level site, so a techies.review page sees no saved sites from play.techies.tools), and the course's old address `csm.techies.review`, which is being turned into a forwarder to the new address, on the preview the preview launcher and local servers on port 4173. | A client that cannot load fails at once with a readable error; a runtime that is not running WordPress within two minutes fails with "WordPress Playground did not start within 2 minutes…". Blueprint steps after that (WordPress.org installs) have no deadline. |
| Playground CORS proxy | `/cors-proxy.php` on the Playground host (`playground-host/cors-proxy.js`; the `.php` ending keeps Playground's service worker from caching proxied answers, which it would otherwise match ignoring the query string; it caches any URL containing `wordpress-static.zip`, so the proxy refuses those) | Exact WordPress releases outside the bundled builds and WordPress's own outgoing requests that browsers block (tried directly first, then retried here). Calls to `api.`, `sandbox-api.` and `wp.freemius.com` come here straight from the Freemius must-use plugin, without a direct attempt (see Freemius licence calls). Authorization is forwarded only on opt-in, HEAD requests ask the target for uncompressed bytes, and a GET range is cut by the proxy from the whole file, so compressed targets give the file's own bytes and size (a range later in an uncompressed file with a strong ETag is taken from the target's own answer when it proves to be exactly those bytes of the same file; see `docs/changes/2026-11-20-cors-proxy-ranges-cut-from-whole-file.md`), answers never carry `Clear-Site-Data`, `NEL`, `Report-To` or `Set-Login` (they would act on the Playground host's own origin, which holds saved sites), and a redirect to another origin is followed inside the Worker without it (an authorized POST, PUT, PATCH or DELETE redirected elsewhere is refused). GET, HEAD and POST pass for any public target; PUT, PATCH and DELETE only for the Freemius licence API hosts (`api.freemius.com`, `sandbox-api.freemius.com`), which Freemius-based plugins use to activate and sync licences. Browsers on other sites are refused (`Sec-Fetch-Site`), and so is anything but a `fetch()` or XHR (`Sec-Fetch-Dest: empty`, what Playground and the Freemius plugin's requests send): an outside file loaded through the proxy as a page, frame, script, worker or image would act with the Playground host's origin, and a service worker registered that way would outlive the site; because any non-browser client can still call it, it is rate-limited per visitor (300 a minute, counted per Cloudflare location), and it keeps no logs. The public `wordpress-playground-cors-proxy.net` only answers `playground.wordpress.net`. | A refused or failed proxy request surfaces as Playground's runtime error. |
| Plugin artwork | `ps.w.org` | Official icons only. | Invalid host becomes no image. |
| Theme artwork | `ts.w.org` | Official screenshots only. | Invalid host becomes no image. |
| GitHub repository API | `api.github.com` and `github.com` | Load the public repository star count and link to the repository's star action. | The site-styled repository link remains usable without a count if the API request fails. |
| User WXR/extension URLs | HTTPS or localhost HTTP | Trusted advanced setup input. | Validation rejects other schemes. |

The WordPress selector fallback includes the exact WordPress 7.1.3 release alongside branches 6.3 through 7.2. Its `latest` option has no resolved version; only the live API resolves it, and a `latest` launch fails closed if that resolution fails. Saved-version preservation and OPFS site identity remain unchanged.

Archive availability and selector support do not establish runtime availability. On 2026-10-13, a WordPress 7.1.3 worker download failed in both the launcher and official Playground while the same archive was readable from a top-level remote page's main thread. No local remediation or precise upstream/browser cause was established. See [the investigation](changes/2026-10-13-playground-download-failure.md).

A later standalone Firefox 157.0 comparison successfully boots official WordPress 7.1.3 and reads the archive from a dedicated worker. The original T3 Chromium failure's cause remains unestablished; identical network paths across those environments were not verified. See [the comparison](changes/2026-10-13-playground-firefox-comparison.md).

Standalone Chrome 155.0.8059.39 subsequently boots the same official release with its sandbox enabled and reads the exact archive in a dedicated worker. The observed failure is therefore not universal across Chromium environments; no launcher remedy has been verified. See [the standalone Chromium comparison](changes/2026-10-13-playground-standalone-chromium.md).

The same comparison also verifies a live temporary launcher environment in a fresh Chrome 155 context: `latest` starts WordPress 7.1.3 and reaches its PHP-verified ready state. This is a working basic setup; it does not identify or repair the original failing environment, and browser-saved persistence or package setup was not tested.

## Build and delivery

Vite produces `dist`. `wrangler.jsonc` binds that directory as `ASSETS`, uses SPA fallback, runs `worker.js` first, keeps observability off (Workers Logs add cost), and maps the custom domain `play.techies.tools`.

The Worker adds:

- CSP restricting frames to Playground, artwork to WordPress.org image hosts, and executable scripts to the app itself.
- `Permissions-Policy` disabling camera, microphone, geolocation, payment, and USB.
- `Referrer-Policy: no-referrer`.
- `X-Content-Type-Options: nosniff`.
- `X-Frame-Options: SAMEORIGIN`.

### Old Northstar address

`/northstar` and every path under `/northstar/` answer 404 ("Not found", with the usual security headers), straight from `worker.js` before the asset binding, so the SPA fallback never serves the launcher there. The address does not exist any more: the course lives on `techies.review/learn/cybersecurity/` (`csm.techies.review` is being turned into a forwarder there) ([2026-12-02-northstar-address-gone.md](changes/2026-12-02-northstar-address-gone.md)). The practice page that used to live at that address (`public/northstar/`) and its public lab Blueprint were removed on 2026-12-02: the course now opens the lab in our own Playground host. See [the removal record](changes/2026-12-02-northstar-page-removed.md), which supersedes [the page's record](changes/2026-11-30-northstar-practice-page.md).

The production workflow runs only in `techiesreviews/techies-playground`, for actor `techiesreviews`, with repository variable `CLOUDFLARE_DEPLOY_ENABLED` explicitly set to `true`. It requires the `CLOUDFLARE_ACCOUNT_ID` repository variable and a non-empty `CLOUDFLARE_API_TOKEN` Actions secret. It installs with `npm ci` and tests in its own job, runs the security checks (`npm audit --audit-level=high` and the Playground advisory check) in another, alongside the upstream Playground build; the Playground host and launcher deploy jobs both need the test and security jobs, so failing tests or an open high advisory deploy nothing (`scripts/deploy-workflow.test.mjs` checks this). The upstream build reaches the host deploy job as an artifact of the same run (kept one day), never through the Actions cache, so every deploy builds Playground afresh (about five minutes). The deploy jobs then run Wrangler through the pinned Cloudflare action. Keep the deployment gate disabled when credentials are unavailable; a missing token allows tests/build to pass but makes the Cloudflare action fail before upload.

The launcher is released in two steps, because Cloudflare does not switch every server at the same moment and a missing file answers 200 with the page itself. The `launcher-build` job has no secrets. It builds the new launcher, reads the live commit from `/release.json` (while the launcher still answers with its own page there: `live_commit` of a manual run, or else the commit before the push), refuses one that is not this commit or an earlier one, refuses a release that changes `worker.js` or `wrangler.jsonc`, because this release's Worker also serves the old page, rebuilds the live commit and compares it with the live files. Each workflow releases its own branch only, also when started by hand. The Playground host job waits for that comparison too, so a live launcher that cannot be rebuilt changes nothing. The `launcher` job waits for the new host pages. It deploys the live page with the named files of both versions, compares every file by content and type for five minutes, deploys the new page with the same named files and checks again. If that last check fails, it puts the old page back. Nothing downloaded from the live site is deployed ([record](changes/2026-12-29-two-step-launcher-release.md)).

The first 2026-10-17 attempt to publish 0.8.3 passed GitHub installation/tests/build, but Cloudflare rejected the deployment token with codes 10000 and 9109 and production stayed at 0.8.0. See [that failed attempt](changes/2026-10-17-release-0.8.3-deployment.md). After the user replaced the token, [the retry](changes/2026-10-17-release-0.8.3-token-retry.md) deployed commit `2b65d41` successfully. Public assets identify live release 0.8.3, and a fresh production browser session verifies selected-plugin visibility, summary names/counts and removal. This does not establish a repair for the original Vivaldi runtime hiccup.

The daily WordPress release workflow checks the official API. A new release branch causes a minor app-version bump, fallback entry, lockfile update, and changelog entry on a reviewable automation branch. It tests/builds before opening or refreshing a pull request. The workflow tracks major/minor branches, so patch releases within an existing branch do not trigger these edits; exact patch fallbacks such as 7.1.3 are maintained manually.

One WordPress Playground version drives the launcher's `@wp-playground/*` and `@php-wasm/*` packages, the client it loads from the Playground host, and the host itself (`deploy-site.yml` builds it from tag `v<@wp-playground/blueprints pin>`, after applying the hash-checked `playground-host/playground-core.patch`; the build fails if the tag no longer takes the patch). The daily Playground release workflow (`sync-playground-release.yml`, from `dev`) moves all of them at once when npm has every pinned package at the new version and the upstream tag exists: a patch app-version bump, a changelog entry, the lockfile, and dropping package overrides the release no longer needs. Before it opens or refreshes the single `automation/playground-<version>` PR into `dev` (closing any older one), it runs the tests, the build, `npm audit --audit-level=high`, the Playground advisory check and a boot of the new release with the launcher's default setup, WP-CLI and Query Monitor (`scripts/playground-boot-check.mjs`), and checks that `playground-host/playground-core.patch` still applies to the new tag (stopping without a PR if it doesn't). That work runs in a job with a read-only token, no git credentials and no cache. It saves the update as a patch before any newly published code runs, and runs that code (tests, build, boot test) only in a throwaway container that sees the working tree but not `.git`, the runner's action files or its tokens, so the new packages cannot plant cache entries or change the artifact. A second job, which runs no package code, applies the patch (only `package.json`, `package-lock.json` and `src/App.jsx`), pushes the branch and opens the PR. It does not reopen an update someone closed, leaves the branch and the PR text alone once someone else has pushed to it or changed the bot's commit, deletes an older update's branch only when the bot made its newest commit (PRs from forks are left alone, even under the update's branch name), and stops rather than push when it cannot read the branch. Its push replaces only the branch tip it checked, so a fix pushed in between makes the push fail instead of being overwritten. Merging updates the previews only; releasing to `main` needs Lex's approval every time. See [the change record](changes/2026-11-20-playground-release-sync-and-security-checks.md).

The daily `security-checks.yml` workflow (also on each push to `dev`; every deploy runs its first two checks too) runs `npm audit --audit-level=high`, checks the installed Playground packages, plus the ones the Playground host ships (`@wp-playground/client`, `@wp-playground/remote`, `@php-wasm/web` with `@php-wasm/fs-journal` and one `@php-wasm/web-<php>` build per PHP version) at the pinned version, against the Playground repository's advisories and the GitHub advisory database, and, outside pushes, fails on open high or critical Dependabot alerts (read with the workflow token, or the `DEPENDABOT_ALERTS_TOKEN` secret if GitHub refuses it). Wrangler’s local runtime Miniflare uses the [ws 8.23.4 override](changes/2027-01-02-ws-override.md). Remove it only when Miniflare installs 8.23.4 or newer on its own and the high severity audit still passes.

WP-CLI comes from the Playground host: the host build points every hosted script that names `playground.wordpress.net/wp-cli.phar` at the host's own `/wp-cli.phar` (and refuses a host that would link to it without shipping it), and the Vite plugin `wpCliFromHostPlugin` does the same for the launcher bundle with its `VITE_PLAYGROUND_ORIGIN`.

## Architectural constraints and known coupling

- `src/App.jsx` contains UI and orchestration in one 2,500-line module. A rebuild may split components, but observable state transitions and focus behavior must remain identical.
- The release sync script edits source text using stable markers. Renaming `CHANGELOG_ENTRIES` or the fallback marker requires updating and testing the script.
- Site identity intentionally excludes most recipe settings. Changing name, exact WordPress version, or PHP creates a different saved site; changing packages/settings reuses the same site.
- WordPress update automation is inline PHP in `src/lib/plugin-updates.js`; it is executed only in the local Playground runtime.
- `@wp-playground/blueprints` is pinned to 3.1.72, the release CI builds the self-hosted Playground from; the client is no longer an npm dependency (it loads from the Playground host). The development-only `@php-wasm/node-8-3` and `@php-wasm/universal` are pinned to the same version so the Freemius plugin's tests run it in real PHP. Other dependencies retain existing semver ranges. The lockfile provides reproducible installed versions and CI uses `npm ci`. fast-uri resolves to patched 3.1.7. A temporary Sharp 0.35.4 override fixes the Miniflare tooling dependency until its upstream pin catches up.

Recipe autosave uses validated serialization; invalid form input removes the stored draft rather than writing raw values. Import confirmation precedes applying/saving external setup recipes, and every launch with external sources asks again. Advanced settings open automatically when those sources are present.

## Page-wide package drops

App registers capture-phase window drag listeners with cleanup and a nested-entry counter. File drags show a fixed upload overlay above launcher dialogs and the runtime frame; text/link drags retain native behavior. Drop copies FileList immediately and queues sequential imports. Each file is independently classified and persisted, then both libraries refresh. Detection inspects root or single-folder PHP/style.css headers, ignores metadata/hidden paths, limits candidate header files to 2 MiB, and rejects unknown or mixed-type archives. ZIP contents stay local; zip.js workers are disabled. A drag that begins directly inside the cross-origin WordPress iframe cannot be observed by the launcher until it crosses the parent page; once visible, the overlay covers that frame.


## TOOLS-623: uploaded theme license keys

ThemeRow reuses AddKeyForm with `kind="theme"` and separate inline-form state. Selection closes the form. AddKeyForm captures the opening metadata and passes a namespaced identity, expected record IDs and an explicit replacement record to the encrypted vault. The transaction verifies the current vault and expected records, checks the chosen record ID, package, name and creation time, then replaces only that record atomically. Add never removes another record. Multiple named keys require an explicit choice, and stale saves fail without changing data. All recipe theme changes, including uploads and imports, close the form. The manager measures its visible trigger, clamps its fixed position to the viewport, and restores trigger focus on close. Licenses handles manual copy/delete. The plugin-only automatic activation pipeline never receives theme keys. See [change evidence](changes/2026-12-15-theme-license-keys.md).


### TOOLS-623 follow-up

The replacement chooser renders saved names only while the vault session is unlocked. Multiple entries require unlocking before choosing a replacement. Duplicate names use the same saved timestamp and stable entry number in the chooser and license manager, without key material. The manager measures its rendered width, wraps deletion confirmation text and preserves outside-click focus. Escape and explicit Close restore the trigger. Regression checks inspect the actual snapshot Blob and ZIP entries using the pinned PHP runtime and test pointer access at narrow and desktop widths with CSS anchors disabled.

TOOLS-623 session lifecycle: an open replacement follows the shared unlock, validates its captured record membership before showing names, and closes on any Lock or Reset notification, including an already locked vault. Late metadata reads cannot restore choices. Duplicate labels put the stable entry number first, including the closed chooser at 320px. See `src/theme-license-lifecycle.test.js` and the 15 December R3 change record.
