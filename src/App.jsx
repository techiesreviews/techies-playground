import { licenseRecordLabel } from './lib/license-list'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowDownTrayIcon,
  ArrowLeftIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  BookmarkIcon,
  ChartBarIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleStackIcon,
  ClockIcon,
  ClipboardDocumentIcon,
  EyeIcon,
  EyeSlashIcon,
  FolderOpenIcon,
  KeyIcon,
  LockClosedIcon,
  LockOpenIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  PlayIcon,
  PlusIcon,
  ShieldCheckIcon,
  StarIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/16/solid'
import { installTheme, zipWpContent } from '@wp-playground/blueprints'
import { createPackageUploadQueue, detectPackageType, liveUploadOutcome, registerPackageDrop, uploadControlLabel } from './lib/package-upload'
import { installUploadedPlugin, uploadedPluginLicenses } from './lib/uploaded-plugins'
import { buildPreviewPlugin, createLauncherScope, hostPreviewSession } from './lib/playground-preview'
import { PLAYGROUND_ORIGIN, PLAYGROUND_READY_TIMEOUT_MS, PLAYGROUND_REMOTE_URL, startPlaygroundWithin } from './lib/playground-host'
import {
  DEFAULT_RECIPE,
  buildPlaygroundBlueprint,
  downloadRecipe,
  extractVersionHint,
  externalSetupMessage,
  serializeRecipeDraft,
  normalizePluginId,
  pluginLabelFromFilename,
  validateRecipe,
} from './lib/recipe'
import {
  fetchWordPressVersionOptions,
  getLatestStableWordPressVersion,
  preserveSelectedWordPressVersion,
  WORDPRESS_VERSION_FALLBACK_OPTIONS,
} from './lib/wordpress-versions'
import { fetchFeaturedWordPressOrgPlugins, searchWordPressOrgPlugins } from './lib/wordpress-org-plugins'
import { searchWordPressOrgThemes } from './lib/wordpress-org-themes'
import { fetchGitHubRepositoryStars } from './lib/github-repository'
import { SAVED_RECIPES_KEY, SAVED_RECIPES_READ_ERROR } from './lib/saved-recipes'
import { createRecipeLibrary } from './lib/recipe-library'
import {
  forgetPluginRecency,
  markPluginSelected,
  parsePluginRecency,
  PLUGIN_RECENCY_KEY,
  sortAndFilterPlugins,
  THEME_RECENCY_KEY,
} from './lib/plugin-preferences'
import {
  appendSpinup,
  readSpinupHistory,
  SPINUP_HISTORY_READ_ERROR,
  updateSpinupHistory,
} from './lib/spinup-history'
import {
  migrateStorageDefault,
  persistedSiteId,
  persistedSitesKey,
  requestPersistentStorage,
  shouldWarnBeforeUnload,
  spinupPersistenceLabel,
} from './lib/playground-persistence'
import {
  addLicense,
  copyLicenseToClipboard,
  createLicenseVault,
  deleteLicense,
  getLicenseVaultStatus,
  listLicenseMetadata,
  readLicenseKeysForPackages,
  resetLicenseVault,
  unlockLicenseVault,
} from './lib/license-vault'
import {
  getVaultSessionKey,
  isVaultSessionUnlocked,
  lockVaultSession,
  startVaultSession,
  saveIfCurrent,
  subscribeVaultSession,
  unlockVaultSessionIfCurrent,
  waitForVaultUnlock,
} from './lib/vault-session'
import {
  fillResultRecordId,
  fillSavedLicenseKeys,
  readFreemiusLicenses,
  licenseFillLabel,
  licenseFillSummary,
  licensesNeeded,
  activeInSite,
  packagesWithSavedKeys,
} from './lib/license-fill'
import {
  LICENSE_LIST_READ_ERROR,
  LICENSE_LIST_RETRY_ERROR,
  LICENSE_READ_TIMEOUT_MS,
  UNREAD_LICENSE_LIST,
  keyCounts,
  licenseListBlocksLaunch,
  licenseListUnavailable,
} from './lib/license-list'
import {
  CHECKS,
  CHECKS_PLUGIN,
  CHECKS_PLUGIN_PATH,
  MEASURE_PLUGIN,
  MEASURE_PLUGIN_PATH,
  addCheckToSetup,
  removeCheckFromSetup,
  resolveCheckPlugins,
  selectUploadedPlugin,
  checkResultsPath,
  checksAnnouncement,
  checksGate,
  checkedPagePath,
  checksInSetup,
  rememberCheckPluginsCode,
  checksQuiet,
  createCheckQueue,
  evaluateChecks,
  measurePage,
  watchCheckPages,
} from './lib/checks'
import { runPluginUpdates, updatesAnnouncement } from './lib/plugin-updates'
import { readMarkerLine } from './lib/output-marker'
import { UpdatesControl } from './UpdatesControl'
import { UploadControl } from './UploadControl'
import { ChecksButton, ChecksPanel } from './ChecksPanel'
import {
  assertZipFile,
  getPlugin,
  getTheme,
  listPlugins,
  listThemes,
  removePlugin,
  removeTheme,
  savePlugin,
  saveTheme,
} from './lib/vault'

const DRAFT_KEY = 'private-playground-launcher:draft'
const PERSISTED_SITES_KEY = persistedSitesKey(PLAYGROUND_ORIGIN)
const STORAGE_DEFAULT_MIGRATION_KEY = 'private-playground-launcher:browser-storage-default-v1'
const CHANGELOG_SEEN_VERSION_KEY = 'private-playground-launcher:changelog-seen-version'
const CHANGELOG_ENTRIES = [
  {
    version: '0.15.0',
    date: 'December 19, 2026',
    title: 'WordPress 7.2 support',
    summary: 'The latest stable WordPress release is ready to launch.',
    changes: [
      'Latest stable now resolves to WordPress 7.2.',
      'WordPress 7.2 is available when the version API is offline.',
      'The pinned release list was synchronized automatically from WordPress.org.',
    ],
  },
  {
    version: '0.14.10',
    date: 'December 15, 2026',
    title: 'Keep storage errors visible',
    summary: 'You can see when a save fails even if the browser cannot reload your saved keys.',
    changes: ['Closing an outdated form leaves keyboard focus in Licenses while it is open.'],
  },
  {
    version: '0.14.9',
    date: 'December 15, 2026',
    title: 'Unlock and save a key',
    summary: 'If another tab saves first, you can still see why your key was not saved when you unlock and save together.',
    changes: ['Keyboard focus stays in Licenses when you unlock the vault there.'],
  },
  {
    version: '0.14.8',
    date: 'December 15, 2026',
    title: 'Keep failed saves visible',
    summary: 'If another tab changes your saved keys, the form tells you to reopen it.',
    changes: ['Key entry gets keyboard focus after verification. Unlocking in Licenses clears the old password warning.'],
  },
  {
    version: '0.14.7',
    date: 'December 15, 2026',
    title: 'Keep every saved theme key safe',
    summary: 'Choose which named key to replace. Other keys stay saved.',
    changes: ['Unlock once across Licenses and replacement forms. Reset clears old choices. Duplicate names show entry numbers first.', 'Stale saves stop safely. Copy and Delete stay reachable on narrow screens and with larger text.'],
  },
  {
    version: '0.14.4',
    date: 'December 15, 2026',
    title: 'Save license keys for uploaded themes',
    summary: 'Add or replace an encrypted key beside an uploaded theme.',
    changes: ['Use Licenses to copy or remove a theme key, then enter it in WordPress. Theme keys stay separate from plugin keys.'],
  },
  {
    version: '0.14.3',
    date: 'December 2, 2026',
    title: 'The old practice address is gone',
    summary: 'play.techies.tools/northstar no longer exists. The Melapress course lives only on csm.techies.review.',
    changes: [
      'play.techies.tools/northstar now shows "Not found" instead of sending you on to the course.',
    ],
  },
  {
    version: '0.14.2',
    date: 'December 2, 2026',
    title: 'The practice site moved to the course',
    summary: 'play.techies.tools/northstar now opens the Melapress course, where the practice site lives.',
    changes: [
      'Old links from the Melapress videos land on the course at csm.techies.review.',
      'The separate practice page on this site is gone.',
    ],
  },
  {
    version: '0.14.1',
    date: 'November 30, 2026',
    title: 'Practice logins stay as they are',
    summary: 'The logins on play.techies.tools/northstar are easier to copy and are never translated.',
    changes: [
      'A browser translating the page leaves the usernames and passwords exactly as written.',
      'One tap selects the whole login on older Safari too, without the column name.',
      'Screen readers on Safari hear the four challenges as a numbered list again.',
    ],
  },
  {
    version: '0.14.0',
    date: 'November 30, 2026',
    title: 'One link to the Melapress practice site',
    summary: 'play.techies.tools/northstar opens the free Northstar Computer Repair practice site from the Melapress videos.',
    changes: [
      'One button opens the practice site in the public WordPress Playground, with nothing to install and no sign-up.',
      'The page lists the four challenges, how to start one, the practice logins and where the site\'s emails go.',
    ],
  },
  {
    version: '0.13.8',
    date: 'November 24, 2026',
    title: 'More accurate design comparisons',
    summary: 'Local design reports keep visible layout problems visible and comparison handles easy to grab.',
    changes: [
      'Margin, sizing and phone-layout problems no longer appear as invisible notes.',
      'Picture scores below the 99% pass mark no longer round up to 99%.',
      'The comparison handle and its keyboard focus ring stay fully visible at both ends of the slider.',
    ],
  },
  {
    version: '0.13.7',
    date: 'November 24, 2026',
    title: 'Clearer design test results',
    summary: 'Local design reports now lead with the result, picture comparison, and the run in numbers.',
    changes: [
      'Compare the original and Gutenberg copy with a slider or side by side, on desktop and phone.',
      'See plain-word differences, page speed, plugin timings, and block totals in a report that follows your light or dark setting.',
      'Saved reports include their fonts and work offline, with reduced motion respected.',
    ],
  },
  {
    version: '0.13.6',
    date: 'November 23, 2026',
    title: 'License read errors keep your list and pause launch',
    summary: 'If Playground cannot read saved license keys, it keeps the list and warns instead of launching without them.',
    changes: [
      'A read error keeps the previously loaded license list instead of hiding saved keys.',
      'A clear error notice with a Try again action appears, and launch pauses for setups with uploaded plugins while saved license keys cannot be read, so launches do not silently skip saved keys.',
      'Dropping a plugin into an open site while saved license keys cannot be read installs the plugin, fills no key, and warns you to copy the key from Licenses or restart.',
    ],
  },
  {
    version: '0.13.5',
    date: 'November 23, 2026',
    title: 'Damaged saved lists stay in your browser',
    summary: 'Unreadable recipes and past spin-ups show a notice and keep their stored data.',
    changes: [
      'Opening Playground no longer rewrites launch history. Unreadable saved lists stay untouched, including when saving or importing a recipe or recording a launch.',
      'A short notice distinguishes an unreadable saved list from an empty one. Valid entries in readable lists still load when an individual entry is invalid.',
      'Older past spin-ups without an ID can still be removed in one click.',
    ],
  },
  {
    version: '0.13.4',
    date: 'November 23, 2026',
    title: 'Recipe saves keep changes from other tabs',
    summary: 'Saving or removing a recipe uses the latest library, so another open tab cannot erase newer recipes.',
    changes: [
      'Recipe saves, renames and removals read the current browser library before writing. Other open tabs refresh their lists automatically.',
      'A save that finishes late keeps your current edit. Opening, editing, starting or removing a recipe follows a pending rename. Imports keep their own identity, and changes made in another tab are protected.',
      'A newer launch cancels a saved recipe start or selection that was waiting for a save.',
    ],
  },
  {
    version: '0.13.3',
    date: 'November 22, 2026',
    title: 'Saved uploads leave room for Close',
    summary: 'Saved uploads stay compact on medium-width bars. Problems after installation keep an accurate Added with problems headline.',
    changes: [
      'Upload controls show their icons without labels below 1041 px, so Close stays on screen in idle, busy, added and saved states.',
      'When a plugin installs but activation, checks, licence setup or opening the plugin list has a problem, the control says Added with problems and keeps the reason beside it.',
    ],
  },
  {
    version: '0.13.2',
    date: 'November 22, 2026',
    title: 'ZIP uploads and tester selections',
    summary: 'Both ZIP pickers detect plugins and themes. Upload progress keeps Close on screen on narrow bars.',
    changes: [
      'Both Add ZIPs pickers share the upload queue and detect plugins and themes from their headers.',
      'Upload progress uses the existing spinner on narrow bars, and the upload button keeps keyboard focus while busy.',
      'Starting a saved setup switches off competing editions and testers previously activated by the launcher that you turned off. Testers activated separately inside WordPress stay on.',
      'Failures after installation keep the installed plugin status and report when checks or licence setup fails, or the plugin list cannot be opened.',
    ],
  },
  {
    version: '0.13.1',
    date: 'November 22, 2026',
    title: 'WordPress Playground 3.1.65',
    summary: 'Playground runs on its newest release.',
    changes: [
      'Playground is updated to 3.1.65.',
    ],
  },
  {
    version: '0.13.0',
    date: 'November 22, 2026',
    title: 'Uploaded plugins activate, and testers can be switched off',
    summary: 'Drop a plugin ZIP into an open site to install and activate it right away. Turn testers off or upload their Pro versions.',
    changes: [
      'Add key and Add license show a key icon with a small plus. Saved keys keep the existing key icon.',
      'Uploaded plugins install and activate at start or when dropped onto a running site. Failed activation appears on the plugin row and keeps the site open. Add ZIPs in the site bar also accepts uploads and shows progress or failures on its control.',
      'Query Monitor and Code Profiler have a Turn off button. Uploading query-monitor-pro.zip or code-profiler-pro.zip replaces the free selection; add its key through the existing encrypted vault.',
    ],
  },
  {
    version: '0.12.2',
    date: 'November 22, 2026',
    title: 'Big text on small phones fits cleanly',
    summary: 'At 320 px with 200% text, the Playground top bar and close confirmation wrap onto their own lines so Close, Keep open and Discard and close stay on screen, and the start page no longer scrolls sideways.',
    changes: [
      'On a 320 px phone with 200% text (or other narrow enlarged-text views), the Playground bar wraps onto a second line so Close stays fully on screen and tappable without overlapping neighbours.',
      'In the close confirmation, "Discard this temporary site?", Keep open and Discard and close wrap cleanly inside the 320 px screen while keeping 44 px tap areas that do not overlap.',
      'Removed the 20 rem body minimum width and allowed header controls, form inputs, featured plugin cards and setup cards to wrap so a 320 px window does not scroll sideways at 100% or 200% text.',
    ],
  },
  {
    version: '0.12.1',
    date: 'November 21, 2026',
    title: 'Quick checks no longer flash a spinner',
    summary: 'The Checks spinner now waits 200 ms before appearing.',
    changes: ['Fixed the spinner delay in the Checks button, overview and detail view.'],
  },
  {
    version: '0.12.0',
    date: 'November 21, 2026',
    title: 'Checks that follow the page you open, and explain their scores',
    summary: 'The Checks panel now checks whichever WordPress page you open, says which page it checked, explains what each score means, and shows what needs fixing first.',
    changes: [
      'Checks now run on the page you have open in WordPress, every time you go to another page, even with the Checks panel closed. The Checks button in the top bar always shows the result for the latest page.',
      'The panel says which page it checked, when, and how long it took.',
      'The panel opens on an overview of all eight checks, with what needs fixing first. Click a check to see its number, its limits, what it found and where the number came from; All checks takes you back. If you go to another page while a check is open, it stays open and updates.',
      'The results now say Passed, Warning or Improve. Click the i next to the result to see the Good, Medium and Bad limits for every check, with a More information link to the article that explains them.',
      'The numbers come from Query Monitor on the page you opened whenever it can report them, and the panel says so; when it cannot, the panel says the Playground measured them instead.',
      'Numbers roll to their new value when a new result arrives, and stand still with reduce motion turned on. The spinner waits a moment, so quick checks do not flash it.',
      'On a 320 px phone with 200% text, the Checks title no longer hides behind Run again, Close stays on screen, Keep open and Discard and close are easier to tap, and the start page no longer scrolls a few pixels sideways.',
    ],
  },
  {
    version: '0.11.1',
    date: 'November 21, 2026',
    title: 'Clearer update notes and a Close button that fits small phones',
    summary: 'The Updates note says when every update failed, the top bar fits on the smallest phones, and the Checks numbers stay readable with larger text.',
    changes: [
      'When every plugin and theme update fails at start, the Updates note now says Updates failed at start instead of Updated at start.',
      'On small phones (narrower than 384 px), the top bar is a little tighter, so the Close button is fully on screen and easy to tap.',
      'In the Checks panel, the four numbers move to two columns when the panel is narrow or your text is larger, or to one column with very large text on a phone, so each number stays inside its box.',
      'With reduce motion turned on in your system settings, the spinners for updates and checks stand still instead of turning slowly.',
    ],
  },
  {
    version: '0.11.0',
    date: 'November 20, 2026',
    title: 'Automatic plugin updates and a new Checks panel',
    summary: 'Test sites now update plugins and themes as they start, run checks automatically once ready, and show results in a Checks panel next to WordPress.',
    changes: [
      'Plugins and themes update automatically while your test site starts, and active plugins stay active afterward. The Updates button in the top bar shows what changed (from old to new version) and how many could not update; click it to see every update, anything that could not update or an update check that failed, and what was already up to date. Setups with networking turned off skip updates and say so on the button.',
      'When your setup includes Query Monitor or Code Profiler, checks run automatically once the site is ready. If a plugin in your setup still needs its license activated, checks wait and the Checks button asks you to activate licenses first; once you activate them in WordPress, click Run checks in the panel.',
      'Click Checks in the top bar to open the Checks panel beside WordPress. It shows one verdict and four numbers (page time, memory, database queries, and PHP errors). Failed checks and warnings appear first, while passed checks fold into one line.',
      'Click any check row to see what it measured, then use Open in Query Monitor or Open in Code Profiler for full details. Click Run again to measure the page currently open in WordPress. When that page just ran an action, such as an update, Run again and Open in Query Monitor use the dashboard instead.',
      'Automatic updates at start and the Checks panel replace the old Update all button and Checks menu.',
    ],
  },
  {
    version: '0.10.5',
    date: 'November 20, 2026',
    title: 'Plugin requests in Firefox keep their details',
    summary: 'In Firefox, plugin requests sent to other sites now arrive with all their data intact, as they already did in Chrome.',
    changes: [
      'In Firefox, when a plugin sends data to another site through the proxy (such as a license activation or form submission), the request now arrives complete instead of empty. This fixes every plugin, not just Freemius ones.',
    ],
  },
  {
    version: '0.10.4',
    date: 'November 18, 2026',
    title: 'Easier-to-tap theme buttons and Add key',
    summary: 'Uploaded theme buttons and the Add key button are bigger and easier to tap on phones and touchscreen laptops.',
    changes: [
      'In Choose themes, the replace and remove buttons for uploaded themes are larger and spaced apart on touchscreens so you will not tap the wrong one by mistake. They stay visible on touchscreen laptops and move onto their own line on narrow phones.',
      'In Choose plugins, the Add key button is taller on touchscreens and responds only within its own edges. With only a mouse, both the theme buttons and Add key keep their smaller size.',
    ],
  },
  {
    version: '0.10.3',
    date: 'November 18, 2026',
    title: 'Easier-to-tap plugin replace and remove buttons',
    summary: 'Uploaded plugin buttons are bigger and spaced apart on touchscreens so tapping replace will not accidentally remove a plugin.',
    changes: [
      'In Choose plugins, the replace and remove buttons on uploaded plugins have larger, separated tap targets on phones and touchscreen laptops.',
      'On narrow phones, the buttons move onto their own line; with only a mouse, they keep their smaller size.',
    ],
  },
  {
    version: '0.10.2',
    date: 'November 18, 2026',
    title: 'Cleaner uploaded plugin rows',
    summary: 'Saved license keys now appear as a small key icon next to the replace and remove buttons.',
    changes: [
      'In Choose plugins, the Key saved badge is now a compact key icon next to replace and remove. With a mouse, all three icons appear on hover or keyboard focus; on touchscreens, they stay visible.',
    ],
  },
  {
    version: '0.10.1',
    date: 'November 15, 2026',
    title: 'Freemius licenses activate in Firefox',
    summary: 'Freemius-based plugins, such as Menu Image or WP Activity Log, now activate their license in Firefox as they already did in Chrome.',
    changes: [
      'In Firefox, activating a Freemius license no longer fails with "Your server is blocking the access to Freemius\' API": the activation now reaches Freemius with its details, and a wrong key gets Freemius\'s own answer, such as "Invalid license key."',
    ],
  },
  {
    version: '0.10.0',
    date: 'November 14, 2026',
    title: 'One-click start, saved keys and Checks',
    summary: 'Start a saved recipe with one click, let saved license keys go into Freemius plugins by themselves, and add Query Monitor or Code Profiler as Checks.',
    changes: [
      'Each saved recipe has a Start button that launches it with its WordPress and PHP versions and its plugins.',
      'Choose plugins shows Key saved or Add key for every uploaded plugin. Unlock the vault once per session and saved keys go into Freemius-based plugins, such as WP Activity Log, by themselves, or start without keys; the Licenses button shows how many are active.',
      'A new Checks section adds Query Monitor or Code Profiler to the setup, and a Checks menu in the Playground bar opens their results inside WordPress.',
      'In Firefox, launching a site saved in the browser no longer stalls on a blank screen before WordPress and your plugins are installed.',
    ],
  },
  {
    version: '0.9.1',
    date: 'November 14, 2026',
    title: 'Freemius licence calls get through',
    summary: 'Plugins that sell licences through Freemius, such as WP Activity Log, can now reach Freemius from Playground to activate their licence.',
    changes: [
      'Licence activation for Freemius-based plugins no longer fails with "You must provide valid formatted date stamp".',
      'Their licence calls go through the Playground host, which now passes licence updates on to Freemius and to no other site.',
      'Other licence systems that sign their requests, such as WooCommerce.com updates, are not covered.',
    ],
  },
  {
    version: '0.9.0',
    date: 'November 14, 2026',
    title: 'Playground runs from our own copy',
    summary: 'WordPress Playground now loads from wp.techies.tools instead of playground.wordpress.net.',
    changes: [
      'Playground starts from our own copy at wp.techies.tools. The public playground.wordpress.net bot check had stopped it for some browsers and networks.',
      'If Playground does not start within two minutes, the launcher closes it and says so below the Launch button.',
      'Sites saved in this browser before this update belong to playground.wordpress.net and start fresh here.',
      'Playground is updated to 3.1.64.',
    ],
  },
  {
    version: '0.8.3',
    date: 'October 17, 2026',
    title: 'Keep selected plugins visible',
    summary: 'See which plugins are selected before launching WordPress.',
    changes: [
      'Selected WordPress.org plugins stay visible and removable when you clear or change your search.',
      'Plugin names stay recognizable across searches during the session. Refreshed or imported recipes can show public slugs until names are available.',
      'The launch summary lists selected uploaded and WordPress.org plugin names alongside the package count.',
      'Plugin and theme tabs show selected counts, including WordPress.org choices.',
    ],
  },
  {
    version: '0.8.2',
    date: 'October 11, 2026',
    title: 'WordPress 7.1.3 selection',
    summary: 'Choose WordPress 7.1.3 even when the version list cannot refresh.',
    changes: [
      'Add WordPress 7.1.3 to the fallback version list shown before a refresh or when the version API is unavailable.',
      'Keep WordPress 7.1 and older release branches available in the fallback list.',
    ],
  },
  {
    version: '0.8.1',
    date: 'September 29, 2026',
    title: 'Elementor launches fixed',
    summary: 'Sites with Elementor start again instead of failing during setup.',
    changes: [
      'Use shorter internal site addresses so Elementor no longer stops WordPress with a "string is too long" error.',
    ],
  },
  {
    version: '0.8.0',
    date: 'September 16, 2026',
    title: 'Drop plugins and themes anywhere',
    summary: 'Add mixed batches of WordPress ZIPs directly from your desktop.',
    changes: [
      'Drag files over the launcher to reveal a page-wide upload box, then drop any number of ZIPs.',
      'Automatically identify plugins and themes and save each to the correct browser-local library.',
      'Follow upload progress and individual errors while remaining packages continue importing.',
      'Select uploaded plugins and the last uploaded theme, keeping theme choices exclusive.',
    ],
  },
  {
    version: '0.7.1',
    date: 'September 10, 2026',
    title: 'Safer recipes and license locking',
    summary: 'Security fixes for saved recipes, external setup sources, and the encrypted license vault.',
    changes: [
      'Reject credential-bearing recipe URLs and keep invalid drafts out of browser storage.',
      'Show external setup sources and ask before importing or launching recipes that use them.',
      'Cancel pending license copies and discard late unlock results when the vault closes or locks.',
      'Update vulnerable dependencies and pin the WordPress Playground packages for reviewed updates.',
    ],
  },
  {
    version: '0.7.0',
    date: 'September 9, 2026',
    title: 'WordPress previews in separate tabs',
    summary: 'Open your running WordPress site in another tab while keeping admin in place.',
    changes: [
      'Ctrl/Cmd-click and middle-click internal WordPress links to open a separate preview tab.',
      'The WordPress site-name and View links open the same running site without starting another environment.',
      'Preview tabs show a compact reminder to keep the original Playground open and explain when it becomes unavailable.',
    ],
  },
  {
    version: '0.6.0',
    date: 'August 28, 2026',
    title: 'Plugin selection and repository stars',
    summary: 'Plugin discovery and selection now share one clearer visual language.',
    changes: [
      'A site-styled GitHub Star link shows the repository’s public star count when available.',
      'Featured WordPress.org plugins appear before uploaded plugins until a search begins.',
      'Featured, searched, and uploaded plugins use matching selected cards and round check-circles.',
      'Uploaded plugin metadata now sits on a clean second line without exposing the internal vault ID.',
    ],
  },
  {
    version: '0.5.0',
    date: 'August 28, 2026',
    title: 'Release tracking and plugin discovery',
    summary: 'Stable WordPress releases stay current and featured plugins are easier to discover.',
    changes: [
      'Latest stable is refreshed from WordPress.org at page load and launch.',
      'A daily release check prepares offline fallback and changelog updates.',
      'New release branches open a tested, reviewable update pull request.',
      'Featured WordPress.org plugins appear before you start a search.',
      'Plugin directory names now render encoded punctuation correctly.',
      'Project documentation now records architecture, rebuild requirements, tests, and experiment outcomes.',
    ],
  },
  {
    version: '0.4.0',
    date: 'August 25, 2026',
    title: 'Interface refinements',
    summary: 'A clearer environment setup and a versioned changelog.',
    changes: [
      'Added release drill-downs and an unread changelog indicator.',
      'Reorganized networking and browser-storage controls.',
      'Refined alignment across environment and saved-recipe rows.',
    ],
  },
  {
    version: '0.3.0',
    date: 'August 25, 2026',
    title: 'WordPress 7.1 support',
    summary: 'The latest stable WordPress release is ready to launch.',
    changes: [
      'Latest stable now resolves to WordPress 7.1.',
      'Two-part stable releases are recognized alongside patch releases.',
      'WordPress 7.1 is available when the version API is offline.',
    ],
  },
  {
    version: '0.2.0',
    date: 'August 17, 2026',
    title: 'Persistent playgrounds',
    summary: 'Browser-saved sites can resume after a refresh.',
    changes: [
      'Playgrounds can resume from browser storage after a refresh.',
      'Site snapshots can be exported from the Playground header.',
      'Temporary sites warn before their data is discarded.',
    ],
  },
  {
    version: '0.1.0',
    date: 'August 12, 2026',
    title: 'Package search and recipes',
    summary: 'The first browser-local package and recipe workflow.',
    changes: [
      'Plugins and themes can be searched directly from WordPress.org.',
      'Premium ZIPs stay in the browser-local package vault.',
      'Safe recipes can be saved, imported, and exported.',
    ],
  },
]
const CURRENT_CHANGELOG_VERSION = CHANGELOG_ENTRIES[0].version

function readPersistedSites() {
  try {
    const value = JSON.parse(localStorage.getItem(PERSISTED_SITES_KEY))
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function rememberPersistedSite(id) {
  const sites = readPersistedSites()
  sites.add(id)
  localStorage.setItem(PERSISTED_SITES_KEY, JSON.stringify([...sites]))
}

function Select({ id, label, value, onChange, children }) {
  return (
    <label htmlFor={id} className="grid min-w-0 grid-cols-1 gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
      {label}
      <span className="inline-grid min-w-0 grid-cols-[minmax(0,1fr)_--spacing(8)]">
        <select
          id={id}
          name={id}
          value={value}
          onChange={onChange}
          className="col-span-full row-start-1 min-w-0 w-full appearance-none rounded-lg bg-white py-2.5 pr-8 pl-3 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6"
        >
          {children}
        </select>
        <ChevronDownIcon className="pointer-events-none col-start-2 row-start-1 size-4 shrink-0 place-self-center fill-neutral-500" />
      </span>
    </label>
  )
}

function TextField({ id, label, value, onChange, type = 'text', placeholder = '', description = '' }) {
  return (
    <label htmlFor={id} className="grid min-w-0 grid-cols-1 gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
      {label}
      <input
        id={id}
        name={id}
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="min-w-0 w-full rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none placeholder:text-neutral-400 focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6"
      />
      {description && <span className="font-normal text-neutral-500">{description}</span>}
    </label>
  )
}

function Checkbox({ id, checked, onChange, label, description, indicator = 'square' }) {
  return (
    <label htmlFor={id} className={`flex min-w-0 cursor-pointer gap-3 ${indicator === 'plugin' ? 'items-start' : 'items-center'}`}>
      <span className="flex h-lh shrink-0 items-center text-base sm:text-sm">
        {indicator === 'plugin' ? (
          <span className="inline-grid size-5 grid-cols-1 sm:size-4">
            <input
              id={id}
              name={id}
              type="checkbox"
              checked={checked}
              onChange={onChange}
              className="peer col-start-1 row-start-1 appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 forced-colors:appearance-auto"
            />
            <span className="pointer-events-none col-start-1 row-start-1 rounded-full border border-neutral-300 bg-white peer-checked:opacity-0" aria-hidden="true" />
            <CheckCircleIcon className="pointer-events-none col-start-1 row-start-1 size-full shrink-0 fill-teal-700 opacity-0 peer-checked:opacity-100" aria-hidden="true" />
          </span>
        ) : (
          <span className="group inline-grid size-5 grid-cols-1 sm:size-4">
            <input
              id={id}
              name={id}
              type="checkbox"
              checked={checked}
              onChange={onChange}
              className="col-start-1 row-start-1 appearance-none rounded-sm border border-neutral-300 bg-white checked:border-teal-700 checked:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 forced-colors:appearance-auto"
            />
            <svg viewBox="0 0 14 14" fill="none" className="pointer-events-none col-start-1 row-start-1 size-7/8 self-center justify-self-center stroke-white group-not-has-checked:opacity-0">
              <path d="M3 8L6 11L11 3.5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        )}
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className={`font-medium text-neutral-900 ${indicator === 'plugin' ? 'block' : ''}`}>{label}</span>
        {description && (
          <span className={`text-neutral-600 ${indicator === 'plugin' ? 'block' : ''}`}>
            {indicator === 'plugin' ? description : ` — ${description}`}
          </span>
        )}
      </span>
    </label>
  )
}

function Radio({ id, name, checked, onChange, label, description }) {
  return (
    <label htmlFor={id} className="flex min-w-0 cursor-pointer items-start gap-3">
      <span className="flex h-lh shrink-0 items-center text-base sm:text-sm">
        <span className="group inline-grid size-5 grid-cols-1 sm:size-4">
          <input
            id={id}
            name={name}
            type="radio"
            checked={checked}
            onChange={onChange}
            className="col-start-1 row-start-1 appearance-none rounded-full border border-neutral-300 bg-white checked:border-teal-700 checked:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 forced-colors:appearance-auto"
          />
          <span className="pointer-events-none col-start-1 row-start-1 size-2/5 self-center justify-self-center rounded-full bg-white group-not-has-checked:opacity-0" />
        </span>
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="font-medium text-neutral-900">{label}</span>
        {description && <span className="text-neutral-600"> — {description}</span>}
      </span>
    </label>
  )
}

function GitHubStarButton() {
  const [stars, setStars] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchGitHubRepositoryStars({ signal: controller.signal }).then(setStars).catch(() => {})
    return () => controller.abort()
  }, [])

  return (
    <a
      href="https://github.com/techiesreviews/techies-playground"
      target="_blank"
      rel="noreferrer"
      aria-label={`Star Techies Playground on GitHub${stars === null ? '' : ` — ${stars.toLocaleString()} stars`}`}
      className="relative inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white py-1.5 pr-2.5 pl-1.5 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
    >
      <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
      <StarIcon className="size-4 shrink-0 fill-neutral-500" />
      <span className="max-sm:hidden">Star</span>
      {stars !== null && <span className="border-l border-neutral-950/10 pl-1.5 tabular-nums text-neutral-500">{stars.toLocaleString()}</span>}
    </a>
  )
}

function AppHeader({ onImportRecipe }) {
  const recipeInput = useRef(null)
  const changelogButton = useRef(null)
  const changelogPanel = useRef(null)
  const changelogCloseButton = useRef(null)
  const [showChangelog, setShowChangelog] = useState(false)
  const [selectedChangelogVersion, setSelectedChangelogVersion] = useState('')
  const [hasUnreadChangelog, setHasUnreadChangelog] = useState(() => (
    localStorage.getItem(CHANGELOG_SEEN_VERSION_KEY) !== CURRENT_CHANGELOG_VERSION
  ))
  const selectedChangelog = CHANGELOG_ENTRIES.find(({ version }) => version === selectedChangelogVersion)

  function openChangelog() {
    setSelectedChangelogVersion('')
    setShowChangelog(true)
    localStorage.setItem(CHANGELOG_SEEN_VERSION_KEY, CURRENT_CHANGELOG_VERSION)
    setHasUnreadChangelog(false)
  }

  function closeChangelog({ restoreFocus = true } = {}) {
    setShowChangelog(false)
    setSelectedChangelogVersion('')
    if (restoreFocus) changelogButton.current?.focus()
  }

  useEffect(() => {
    if (!showChangelog) return undefined

    changelogCloseButton.current?.focus()
    function handlePointerDown(event) {
      if (changelogPanel.current?.contains(event.target) || changelogButton.current?.contains(event.target)) return
      closeChangelog({ restoreFocus: false })
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [showChangelog])

  useEffect(() => {
    if (!showChangelog) return undefined
    function handleKeyDown(event) {
      if (event.key !== 'Escape') return
      if (selectedChangelogVersion) {
        setSelectedChangelogVersion('')
      } else {
        closeChangelog()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [showChangelog, selectedChangelogVersion])

  return (
    <header className="border-b border-neutral-950/10 bg-white">
      <div className="relative mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 sm:px-8 lg:px-10">
        <a href="/" aria-label="Homepage" className="flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">
          <CircleStackIcon className="size-4 shrink-0 fill-teal-700" />
          <span className="truncate font-semibold text-neutral-950">Techies Playground</span>
        </a>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <p className="hidden items-center gap-1.5 text-sm/6 text-neutral-600 sm:flex">
            <LockClosedIcon className="size-4 shrink-0 fill-teal-700" />
            Browser-local vault
          </p>
          <GitHubStarButton />
          <button
            ref={changelogButton}
            type="button"
            aria-label="View changelog"
            aria-haspopup="dialog"
            aria-expanded={showChangelog}
            title={hasUnreadChangelog ? 'Changelog — new changes' : 'Changelog'}
            onClick={() => showChangelog ? closeChangelog() : openChangelog()}
            className="relative shrink-0 rounded-lg bg-white p-2 text-neutral-600 ring-1 ring-neutral-950/10 hover:bg-neutral-50 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
            <ClockIcon className="size-4 shrink-0 fill-current" />
            {hasUnreadChangelog && (
              <>
                <span className="absolute top-1 right-1 size-2 rounded-full bg-teal-600 ring-2 ring-white" aria-hidden="true" />
                <span className="sr-only">New changes available</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => recipeInput.current?.click()}
            className="relative inline-flex items-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
            <ArrowUpTrayIcon className="size-4 shrink-0 fill-neutral-500" />
            <span className="max-sm:hidden">Import recipe</span>
            <span className="sm:hidden">Import</span>
          </button>
          <input ref={recipeInput} type="file" name="recipe" accept="application/json,.json" className="hidden" onChange={onImportRecipe} />
        </div>
        {showChangelog && (
          <section
            ref={changelogPanel}
            role="dialog"
            aria-labelledby="changelog-title"
            className="absolute top-[calc(100%+0.5rem)] right-5 z-40 grid max-h-[min(38rem,calc(100dvh-5rem))] w-[min(26rem,calc(100vw-2.5rem))] grid-rows-[auto_1fr] overflow-hidden rounded-[min(2vw,var(--radius-xl))] bg-white shadow-xl ring-1 ring-neutral-950/10 sm:right-8 lg:right-10"
          >
            <div className="flex min-w-0 items-center gap-2 border-b border-neutral-950/10 px-4 py-3">
              {selectedChangelog ? (
                <button
                  type="button"
                  aria-label="Back to all releases"
                  onClick={() => setSelectedChangelogVersion('')}
                  className="relative shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                >
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                  <ArrowLeftIcon className="size-4 shrink-0 fill-current" />
                </button>
              ) : (
                <ClockIcon className="size-4 shrink-0 fill-teal-700" />
              )}
              <h2 id="changelog-title" className="min-w-0 flex-1 text-lg font-semibold text-balance text-neutral-950">{selectedChangelog ? `Release ${selectedChangelog.version}` : 'Changelog'}</h2>
              <button
                ref={changelogCloseButton}
                type="button"
                aria-label="Close changelog"
                onClick={() => closeChangelog()}
                className="relative shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                <XMarkIcon className="size-4 shrink-0 fill-current" />
              </button>
            </div>
            {selectedChangelog ? (
              <article className="grid content-start gap-5 overflow-y-auto p-4">
                <div className="grid gap-2">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <p className="w-fit rounded-md bg-teal-50 px-2 py-1 font-mono text-base/7 font-medium tabular-nums text-teal-800 sm:text-sm/6">v{selectedChangelog.version}</p>
                    <p className="tabular-nums text-base/7 text-neutral-500 sm:text-sm/6">{selectedChangelog.date}</p>
                  </div>
                  <h3 className="text-xl font-semibold text-balance text-neutral-950">{selectedChangelog.title}</h3>
                  <p className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">{selectedChangelog.summary}</p>
                </div>
                <ul role="list" className="grid gap-3 border-t border-neutral-950/8 pt-4">
                  {selectedChangelog.changes.map((change) => (
                    <li key={change} className="flex min-w-0 items-start gap-2 text-base/7 text-neutral-700 sm:text-sm/6">
                      <CheckIcon className="size-4 h-lh shrink-0 fill-teal-700" />
                      <span className="min-w-0">{change}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ) : (
              <ol role="list" className="overflow-y-auto px-2 py-2">
                {CHANGELOG_ENTRIES.map((entry) => (
                  <li key={entry.version}>
                    <button
                      type="button"
                      onClick={() => setSelectedChangelogVersion(entry.version)}
                      className="flex w-full min-w-0 items-center gap-3 rounded-lg py-3 pr-2 pl-3 text-left text-base/7 hover:bg-neutral-50 focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:text-sm/6"
                    >
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span className="font-mono font-medium tabular-nums text-teal-800">v{entry.version}</span>
                          <span className="font-semibold text-neutral-950">{entry.title}</span>
                        </span>
                        <span className="text-neutral-600">{entry.summary}</span>
                        <span className="tabular-nums text-neutral-500">{entry.date}</span>
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 fill-neutral-400" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </header>
  )
}

function SavedRecipeRow({ record, active, editing, missingCount, keyCounts, starting, onChoose, onStart, onEdit, onRemove }) {
  const pluginCount = record.recipe.plugins.length + record.recipe.repositoryPlugins.length
  const themeCount = record.recipe.theme || record.recipe.repositoryTheme ? 1 : 0
  const packageSummary = [
    `${pluginCount} plugin${pluginCount === 1 ? '' : 's'}`,
    themeCount ? '1 theme' : '',
  ].filter(Boolean).join(', ')
  return (
    <div className={`group flex min-w-0 flex-wrap items-center justify-end gap-2 border-t border-neutral-950/8 py-4 first:border-t-0 first:pt-0 last:pb-0 ${active || editing ? 'text-neutral-950' : 'text-neutral-700'}`}>
      <div className="relative min-w-0 flex-1 basis-56">
        <button
          type="button"
          onClick={() => onChoose(record)}
          className={`w-full min-w-0 rounded-lg p-2 pr-20 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${active || editing ? 'bg-teal-50' : 'hover:bg-neutral-50'}`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <BookmarkIcon className={`size-4 h-lh shrink-0 ${active ? 'fill-teal-700' : 'fill-neutral-400'}`} />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-medium">{record.recipe.name}</span>
              <span className="text-neutral-600"> — {packageSummary}, WP {record.recipe.wordpress}, PHP {record.recipe.php}</span>
              {missingCount > 0 && <span className="text-amber-700"> — {missingCount} local ZIP{missingCount === 1 ? '' : 's'} missing</span>}
              {keyCounts.total > 0 && keyCounts.saved !== null && (keyCounts.saved === keyCounts.total
                ? <span className="text-teal-700"> — keys ready</span>
                : <span className="text-neutral-500"> — {keyCounts.total - keyCounts.saved} key{keyCounts.total - keyCounts.saved === 1 ? '' : 's'} missing</span>)}
            </span>
          </span>
        </button>
        <button
          type="button"
          aria-label={`Edit ${record.recipe.name}`}
          onClick={() => onEdit(record)}
          className="absolute top-1/2 right-10 -translate-y-1/2 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-teal-700 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100"
        >
          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
          <PencilSquareIcon className="size-4 shrink-0 fill-current" />
        </button>
        <button
          type="button"
          aria-label={`Remove ${record.recipe.name} from saved recipes`}
          onClick={() => onRemove(record.id, record)}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-red-700 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100"
        >
          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
          <TrashIcon className="size-4 shrink-0 fill-current" />
        </button>
      </div>
      <button
        type="button"
        disabled={starting || missingCount > 0}
        onClick={() => onStart(record)}
        aria-label={`Start ${record.recipe.name}`}
        className="relative inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 py-2 pr-3 pl-2 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
        <PlayIcon className="size-4 shrink-0 fill-white" />
        Start
      </button>
    </div>
  )
}

const compactNumberFormatter = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })

function PackageArtwork({ src = '', label, kind }) {
  return src ? (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      className={`shrink-0 rounded-lg bg-neutral-100 object-cover ring-1 ring-neutral-950/8 ${kind === 'theme' ? 'h-16 w-24' : 'size-12'}`}
    />
  ) : (
    <span className={`grid shrink-0 place-items-center rounded-lg bg-neutral-100 font-semibold text-neutral-500 ring-1 ring-neutral-950/8 ${kind === 'theme' ? 'h-16 w-24' : 'size-12'}`} aria-hidden="true">
      {kind === 'theme' ? <FolderOpenIcon className="size-5 fill-neutral-400" /> : label.slice(0, 1).toUpperCase()}
    </span>
  )
}

function pluginSelectionSurface(selected) {
  return selected
    ? 'bg-teal-50 text-teal-950 ring-teal-700/30'
    : 'bg-white text-neutral-950 ring-neutral-950/8 hover:bg-neutral-50'
}

function RepositoryPluginRow({ plugin, selected, onToggle }) {
  return (
    <div className={`flex min-w-0 items-start gap-3 rounded-xl p-3 ring-1 ${pluginSelectionSurface(selected)}`}>
      <PackageArtwork src={plugin.image} label={plugin.name} kind="plugin" />
      <button
        type="button"
        onClick={() => onToggle(plugin.slug)}
        aria-pressed={selected}
        className="relative [margin-block-start:0.125rem] inline-grid size-5 shrink-0 place-items-center rounded-full active:bg-teal-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 sm:size-4"
      >
        <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
        {selected ? (
          <CheckCircleIcon className="size-full shrink-0 fill-teal-700" aria-hidden="true" />
        ) : (
          <span className="size-full rounded-full border border-neutral-300 bg-white hover:border-teal-700" aria-hidden="true" />
        )}
        <span className="sr-only">{selected ? 'Remove' : 'Add'} {plugin.name}</span>
      </button>
      <button type="button" onClick={() => onToggle(plugin.slug)} className="min-w-0 flex-1 text-start [overflow-wrap:break-word] active:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">
        <span className="block font-medium text-neutral-950">{plugin.name}</span>
        <span className="block text-neutral-600">
          {plugin.slug}{plugin.version ? ` — ${plugin.version}` : ''}{plugin.activeInstalls ? ` — ${compactNumberFormatter.format(plugin.activeInstalls)} active installs` : ''}
        </span>
        {(plugin.author || plugin.tested) && <span className="block text-neutral-500">{plugin.author}{plugin.author && plugin.tested ? ' — ' : ''}{plugin.tested ? `Tested through WordPress ${plugin.tested}` : ''}</span>}
      </button>
    </div>
  )
}

function RepositoryThemeRow({ theme, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(selected ? '' : theme.slug)}
      aria-pressed={selected}
      className={`flex w-full min-w-0 items-start gap-3 border-t border-neutral-950/8 py-4 text-left first:border-t-0 first:pt-0 last:pb-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${selected ? 'text-teal-900' : 'text-neutral-700'}`}
    >
      <PackageArtwork src={theme.image} label={theme.name} kind="theme" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium text-neutral-950">
          {theme.name}
          {selected && <CheckCircleIcon className="size-4 shrink-0 fill-teal-700" />}
        </span>
        <span className="block text-neutral-600">{theme.slug}{theme.version ? ` — ${theme.version}` : ''}{theme.rating ? ` — ${theme.rating}% rating` : ''}</span>
        {theme.author && <span className="block text-neutral-500">By {theme.author}</span>}
      </span>
    </button>
  )
}

const launchTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function SpinupHistoryRow({ record, active, missingCount, persistenceLabel, onChoose, onRemove }) {
  const pluginDetails = record.plugins.length
    ? record.plugins.map((plugin) => `${plugin.label}${plugin.version ? ` ${plugin.version}` : ''}`).join(', ')
    : 'No premium plugins'
  const themeDetails = record.theme ? `${record.theme.label}${record.theme.version ? ` ${record.theme.version}` : ''}` : 'Default theme'

  return (
    <div className="group relative min-w-0">
      <button
        type="button"
        onClick={() => onChoose(record)}
        className={`w-full rounded-lg p-3 pr-11 text-left text-base/7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 sm:text-sm/6 ${active ? 'bg-teal-50 text-neutral-950' : 'text-neutral-700 hover:bg-neutral-50'}`}
      >
        <span className="flex min-w-0 items-start gap-2">
          <ClockIcon className={`size-4 h-lh shrink-0 ${active ? 'fill-teal-700' : 'fill-neutral-400'}`} />
          <span className="grid min-w-0 flex-1 gap-1">
            <span>
              <span className="font-medium">{record.recipe.name}</span>
              <span className="text-neutral-600"> — WP {record.recipe.wordpress}, PHP {record.recipe.php}</span>
            </span>
            <span className="truncate text-neutral-500">{pluginDetails}</span>
            <span className="truncate text-neutral-500">Theme: {themeDetails}</span>
            <span className={record.recipe.storage === 'browser' && persistenceLabel.startsWith('Saved') ? 'text-teal-700' : 'text-neutral-500'}>{persistenceLabel}</span>
            <span className="tabular-nums text-neutral-500">
              <time dateTime={record.launchedAt}>{launchTimeFormatter.format(new Date(record.launchedAt))}</time>
              {missingCount > 0 && <span className="text-amber-700"> — {missingCount} local ZIP{missingCount === 1 ? '' : 's'} missing</span>}
            </span>
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`Remove ${record.recipe.name} from past spin-ups`}
        onClick={() => onRemove(record.id)}
        className="absolute top-2 right-2 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-red-700 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100"
      >
        <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
        <TrashIcon className="size-4 shrink-0 fill-current" />
      </button>
    </div>
  )
}

function LicenseManager({ packages, anchorRef, fillResults, onRecordsChange, onClose }) {
  const sessionRef = useRef(new AbortController())
  const closeTimerRef = useRef(null)
  const copyTimerRef = useRef(null)
  const panelRef = useRef(null)
  const [initialized, setInitialized] = useState(null)
  const unlocked = useSyncExternalStore(subscribeVaultSession, isVaultSessionUnlocked)
  const [records, setRecords] = useState([])
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [adding, setAdding] = useState(false)
  const [licenseName, setLicenseName] = useState('')
  const [packageId, setPackageId] = useState('')
  const [licenseKey, setLicenseKey] = useState('')
  const [showLicenseKey, setShowLicenseKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copiedId, setCopiedId] = useState('')
  const [confirmingDeleteId, setConfirmingDeleteId] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [closing, setClosing] = useState(false)
  const [anchorPosition, setAnchorPosition] = useState({ top: 40, right: 8 })

  useLayoutEffect(() => {
    function updateAnchorPosition() {
      const rect = anchorRef.current?.getBoundingClientRect()
      if (!rect || !rect.width || !rect.height) { setAnchorPosition({ top: 40, right: 8 }); return }
      setAnchorPosition({
        top: Math.max(8, Math.min(Math.round(rect.bottom + 6), window.innerHeight * 0.4)),
        right: Math.max(8, Math.min(Math.round(document.documentElement.clientWidth - rect.right), Math.max(8, document.documentElement.clientWidth - (panelRef.current?.offsetWidth || 0) - 8))),
      })
    }

    updateAnchorPosition()
    panelRef.current?.querySelector('button, input')?.focus()
    window.addEventListener('resize', updateAnchorPosition)
    window.addEventListener('scroll', updateAnchorPosition, true)
    return () => { window.removeEventListener('resize', updateAnchorPosition); window.removeEventListener('scroll', updateAnchorPosition, true) }
  }, [anchorRef])

  useLayoutEffect(() => {
    // Unlock removes the password field and the button that submitted it.
    if (unlocked && document.activeElement === document.body) {
      panelRef.current?.querySelector('button[aria-label="Close license manager"]')?.focus()
    }
  }, [unlocked])

  useEffect(() => {
    let active = true
    sessionRef.current = new AbortController()
    getLicenseVaultStatus()
      .then(({ initialized: vaultInitialized }) => {
        if (active) setInitialized(vaultInitialized)
      })
      .catch(() => {
        if (active) setMessage('The encrypted vault could not be opened in this browser.')
      })
    return () => {
      active = false
      sessionRef.current.abort()
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current)
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    function handleEscape(event) {
      if (event.key === 'Escape') closeManager()
    }

    function handleOutsidePointer(event) {
      if (panelRef.current?.contains(event.target) || anchorRef.current?.contains(event.target)) return
      closeManager(false)
    }

    window.addEventListener('keydown', handleEscape)
    document.addEventListener('pointerdown', handleOutsidePointer)
    return () => {
      window.removeEventListener('keydown', handleEscape)
      document.removeEventListener('pointerdown', handleOutsidePointer)
    }
  })

  useEffect(() => {
    if (!unlocked) return
    const { signal } = sessionRef.current
    listLicenseMetadata()
      .then((metadata) => {
        if (!signal.aborted) setRecords(metadata)
      })
      .catch(() => {
        if (!signal.aborted) setMessage('The encrypted vault could not be opened in this browser.')
      })
  }, [unlocked])

  function showsFillResult(record) {
    return fillResultRecordId(fillResults.get(record.pluginId), record.pluginId, records) === record.id
  }

  async function refreshRecords(signal) {
    const metadata = await listLicenseMetadata()
    onRecordsChange()
    if (!signal.aborted) setRecords(metadata)
  }

  async function handleCreateVault(event) {
    event.preventDefault()
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setMessage('')
    if (password !== passwordConfirmation) {
      setMessage('The master passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const key = await createLicenseVault(password)
      if (signal.aborted) return
      startVaultSession(key)
      setInitialized(true)
      setPassword('')
      setPasswordConfirmation('')
      await refreshRecords(signal)
      if (signal.aborted) return
    } catch (caught) {
      if (signal.aborted) return
      setMessage(caught instanceof Error ? caught.message : 'The encrypted vault could not be created.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  async function handleUnlock(event) {
    event.preventDefault()
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setBusy(true)
    setMessage('')
    try {
      const key = await unlockLicenseVault(password)
      if (signal.aborted) return
      startVaultSession(key)
      setPassword('')
    } catch (caught) {
      if (signal.aborted) return
      setMessage(caught instanceof Error ? caught.message : 'The encrypted vault could not be unlocked.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  function lockVault() {
    sessionRef.current.abort()
    sessionRef.current = new AbortController()
    lockVaultSession()
    setBusy(false)
    setPassword('')
    setPasswordConfirmation('')
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = null
    setRecords([])
    setAdding(false)
    setLicenseKey('')
    setCopiedId('')
    setConfirmingDeleteId('')
    setDeletingId('')
    setMessage('Vault locked.')
  }

  function closeManager(restoreFocus = true) {
    sessionRef.current.abort()
    setPassword('')
    setPasswordConfirmation('')
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = null
    setCopiedId('')
    setConfirmingDeleteId('')
    setLicenseKey('')
    if (closing) return
    setClosing(true)
    closeTimerRef.current = window.setTimeout(() => onClose(restoreFocus), 170)
  }

  function beginAdding() {
    const firstPackage = packages[0]
    setPackageId(firstPackage?.vaultId || '')
    setLicenseName(firstPackage ? pluginLabelFromFilename(firstPackage.filename) : '')
    setLicenseKey('')
    setShowLicenseKey(false)
    setAdding(true)
    setMessage('')
  }

  function chooseLicensePackage(nextPackageId) {
    const packageEntry = packages.find((candidate) => candidate.vaultId === nextPackageId)
    setPackageId(nextPackageId)
    setLicenseName(packageEntry ? pluginLabelFromFilename(packageEntry.filename) : '')
  }

  async function handleAddLicense(event) {
    event.preventDefault()
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setBusy(true)
    setMessage('')
    try {
      await addLicense(getVaultSessionKey(), { name: licenseName, pluginId: packageId, licenseKey })
      // The key is saved even if the manager closed meanwhile, so Key saved must update.
      onRecordsChange()
      if (signal.aborted) return
      setLicenseKey('')
      setShowLicenseKey(false)
      setAdding(false)
      await refreshRecords(signal)
      if (signal.aborted) return
      setMessage('License encrypted and saved locally.')
    } catch (caught) {
      if (signal.aborted) return
      if (caught?.name === 'VaultChangedError') {
        lockVault()
        setMessage(caught.message)
        return
      }
      setMessage(caught instanceof Error ? caught.message : 'The license could not be saved.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  async function handleCopyLicense(id) {
    const { signal } = sessionRef.current
    if (signal.aborted) return
    setMessage('')
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    try {
      await copyLicenseToClipboard(getVaultSessionKey(), id, signal)
      if (signal.aborted) return
      setCopiedId(id)
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId((currentId) => currentId === id ? '' : currentId)
        copyTimerRef.current = null
      }, 1600)
    } catch (caught) {
      if (signal.aborted) return
      setCopiedId('')
      setMessage(caught instanceof Error ? caught.message : 'The license could not be copied.')
    }
  }

  async function handleDeleteLicense(record) {
    const { signal } = sessionRef.current
    if (signal.aborted) return
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = null
    setDeletingId(record.id)
    setMessage('')
    try {
      await deleteLicense(record.id)
      onRecordsChange()
      if (signal.aborted) return
      await refreshRecords(signal)
      if (signal.aborted) return
      setCopiedId('')
      setConfirmingDeleteId('')
      setMessage(`${licenseRecordLabel(record, records)} removed from the vault.`)
    } catch (caught) {
      if (signal.aborted) return
      setMessage(caught instanceof Error ? caught.message : 'The license could not be deleted.')
    } finally {
      if (!signal.aborted) setDeletingId('')
    }
  }

  async function handleResetVault() {
    if (sessionRef.current.signal.aborted) return
    if (!window.confirm('Reset the encrypted vault? Every saved license will be permanently deleted.')) return
    lockVault()
    const { signal } = sessionRef.current
    setBusy(true)
    try {
      await resetLicenseVault()
      // The keys are gone even if the manager closed meanwhile, so Key saved must update.
      onRecordsChange()
      if (signal.aborted) return
      setInitialized(false)
      setRecords([])
      setPassword('')
      setMessage('Create a new encrypted vault.')
    } catch (caught) {
      if (signal.aborted) return
      setMessage(caught instanceof Error ? caught.message : 'The vault could not be reset.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  return (
    <div className="contents">
      <section
        ref={panelRef}
        role="dialog"
        aria-labelledby="license-manager-title"
        style={{
          '--license-popover-top': `${anchorPosition.top}px`,
          '--license-popover-right': `${anchorPosition.right}px`,
        }}
        className={`fixed z-60 [inset-block-start:var(--license-popover-top)] [inset-inline-end:var(--license-popover-right)] grid [max-height:calc(100dvh-var(--license-popover-top)-0.5rem)] w-[min(26rem,calc(100%-1rem))] grid-rows-[auto_1fr] overflow-hidden rounded-[min(2vw,var(--radius-xl))] bg-white shadow-2xl ring-1 ring-neutral-950/10 ${closing ? 'license-popover-exit' : 'license-popover-enter'}`}
      >
        <div className="flex min-w-0 items-center gap-2 border-b border-white/10 bg-[#1d2327] px-3 py-2 text-white">
          <KeyIcon className="size-4 shrink-0 fill-teal-300" />
          <h2 id="license-manager-title" className="min-w-0 flex-1 truncate text-base/7 font-semibold text-balance text-white sm:text-sm/6">Encrypted license vault</h2>
          {unlocked && (
            <button type="button" onClick={lockVault} className="relative inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white/5 py-1.5 pr-2.5 pl-1.5 text-sm/5 font-medium text-white ring-1 ring-white/15 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white">
              <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
              <LockClosedIcon className="size-4 shrink-0 fill-neutral-300" />
              Lock
            </button>
          )}
          <button type="button" aria-label="Close license manager" onClick={() => closeManager()} className="relative shrink-0 rounded-md p-1.5 text-neutral-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white">
            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
            <XMarkIcon className="size-4 shrink-0 fill-current" />
          </button>
        </div>

        <div className="overflow-y-auto p-4">
          {initialized === null ? (
            <p className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Opening the encrypted vault.</p>
          ) : !initialized ? (
            <form className="grid gap-5" onSubmit={handleCreateVault}>
              <div className="grid gap-1">
                <h3 className="text-lg font-semibold text-balance">Create a master password</h3>
                <p className="max-w-[58ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">It encrypts every license with AES-GCM and is never stored. There is no password recovery, so keep it in your password manager.</p>
              </div>
              <label htmlFor="new-vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                Master password
                <input id="new-vault-password" name="new-vault-password" type="password" autoComplete="new-password" minLength="12" required value={password} onChange={(event) => setPassword(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              <label htmlFor="confirm-vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                Confirm master password
                <input id="confirm-vault-password" name="confirm-vault-password" type="password" autoComplete="new-password" minLength="12" required value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
              <button type="submit" disabled={busy} className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                <LockOpenIcon className="size-4 shrink-0 fill-white" />
                {busy ? 'Creating…' : 'Create encrypted vault'}
              </button>
            </form>
          ) : !unlocked ? (
            <form className="grid gap-5" onSubmit={handleUnlock}>
              <div className="grid gap-1">
                <h3 className="text-lg font-semibold text-balance">Unlock your licenses</h3>
                <p className="max-w-[58ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Once per session. Your saved keys then go into Freemius plugins by themselves. The password is never stored; Lock or close the tab to forget it.</p>
              </div>
              <label htmlFor="vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                Master password
                <input id="vault-password" name="vault-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                  <LockOpenIcon className="size-4 shrink-0 fill-white" />
                  {busy ? 'Unlocking…' : 'Unlock vault'}
                </button>
                <button type="button" disabled={busy} onClick={handleResetVault} className="relative rounded-lg px-3 py-2 text-sm/5 font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50">
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                  Reset vault
                </button>
              </div>
            </form>
          ) : adding ? (
            <form className="grid gap-5" onSubmit={handleAddLicense}>
              <div className="grid gap-1">
                <h3 className="text-lg font-semibold text-balance">Add a license</h3>
                <p className="max-w-[58ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Choose an uploaded plugin or theme, rename the entry if needed, then enter the key. The plaintext field is cleared immediately after encryption.</p>
              </div>
              <Select id="license-package" label="Package" value={packageId} onChange={(event) => chooseLicensePackage(event.target.value)}>
                {packages.map((packageEntry) => <option key={packageEntry.vaultId} value={packageEntry.vaultId}>{pluginLabelFromFilename(packageEntry.filename)} — {packageEntry.kind}</option>)}
              </Select>
              <label htmlFor="license-name" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                License name
                <input id="license-name" name="license-name" type="text" required value={licenseName} onChange={(event) => setLicenseName(event.target.value)} className="rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
              </label>
              <label htmlFor="license-key" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
                License key
                <span className="relative">
                  <input id="license-key" name="license-key" type={showLicenseKey ? 'text' : 'password'} autoComplete="off" spellCheck="false" required value={licenseKey} onChange={(event) => setLicenseKey(event.target.value)} className="w-full rounded-lg bg-white py-2.5 pr-10 pl-3 font-mono text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6" />
                  <button type="button" aria-label={showLicenseKey ? 'Hide license key' : 'Show license key'} onClick={() => setShowLicenseKey((current) => !current)} className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">
                    <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                    {showLicenseKey ? <EyeSlashIcon className="size-4 shrink-0 fill-current" /> : <EyeIcon className="size-4 shrink-0 fill-current" />}
                  </button>
                </span>
              </label>
              {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy || !packages.length} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                  <LockClosedIcon className="size-4 shrink-0 fill-white" />
                  {busy ? 'Encrypting…' : 'Encrypt and save'}
                </button>
                <button type="button" onClick={() => { setAdding(false); setLicenseKey(''); setMessage('') }} className="relative rounded-lg px-3 py-2 text-sm/5 font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="grid gap-5">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 max-w-[52ch] flex-1 text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Names are visible after unlocking; keys stay encrypted until you press Copy or a launch fills them in.</p>
                <button type="button" disabled={!packages.length} onClick={beginAdding} className="relative inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                  <KeyPlusIcon />
                  Add license
                </button>
              </div>
              {message && <p aria-live="polite" className="text-pretty text-base/7 text-teal-800 sm:text-sm/6">{message}</p>}
              {records.length ? (
                <ul role="list" className="divide-y divide-neutral-950/8">
                  {records.map((record) => (
                    <li key={record.id} className="group relative min-w-0 py-1">
                      {confirmingDeleteId === record.id ? (
                        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-red-50 py-1.5 pr-1.5 pl-2">
                          <p className="min-w-0 basis-full text-pretty [overflow-wrap:anywhere] text-base/7 font-medium text-neutral-900 sm:text-sm/6">Delete {licenseRecordLabel(record, records)} ({record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'})?</p>
                          <button type="button" disabled={deletingId === record.id} onClick={() => handleDeleteLicense(record)} className="relative shrink-0 rounded-md px-2 py-1 text-base/7 font-medium text-red-700 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-wait disabled:opacity-60 sm:text-sm/6">
                            {deletingId === record.id ? 'Deleting…' : 'Delete'}
                          </button>
                          <button type="button" disabled={deletingId === record.id} onClick={() => setConfirmingDeleteId('')} className="relative shrink-0 rounded-md px-2 py-1 text-base/7 font-medium text-neutral-600 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-60 sm:text-sm/6">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            aria-label={copiedId === record.id ? `${licenseRecordLabel(record, records)} (${record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'}) license copied` : `Copy ${licenseRecordLabel(record, records)} (${record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'}) license key`}
                            aria-describedby={showsFillResult(record) ? `license-fill-${record.id}` : undefined}
                            onClick={() => handleCopyLicense(record.id)}
                            className={`w-full min-w-0 rounded-lg py-2 pr-20 pl-2 text-left text-base/7 font-medium hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 sm:text-sm/6 ${copiedId === record.id ? 'text-teal-700' : 'text-neutral-900'}`}
                          >
                            {copiedId === record.id ? (
                              <span className="flex min-w-0 items-center gap-1.5">
                                <CheckIcon className="size-4 shrink-0 fill-teal-700" />
                                <span className="truncate">Copied</span>
                              </span>
                            ) : (
                              <>
                                <span className="block [overflow-wrap:anywhere]">{licenseRecordLabel(record, records)}{record.pluginId?.startsWith('theme:') ? ' (Theme)' : ''}</span>
                                <ClipboardDocumentIcon className="pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 pointer-fine:opacity-0 absolute top-4.5 right-9 size-4 shrink-0 fill-neutral-500 sm:top-4" />
                              </>
                            )}
                          </button>
                          <button type="button" aria-label={`Delete ${licenseRecordLabel(record, records)} (${record.pluginId.startsWith('theme:') ? 'Theme' : 'Plugin'}) license`} onClick={() => { setConfirmingDeleteId(record.id); setMessage('') }} className="absolute top-3 right-1 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-red-700 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100 sm:top-2.5">
                            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                            <TrashIcon className="size-4 shrink-0 fill-current" />
                          </button>
                          {showsFillResult(record) && <LicenseFillLine id={`license-fill-${record.id}`} result={fillResults.get(record.pluginId)} />}
                        </>
                      )}
                      <span className="sr-only" aria-live="polite">{copiedId === record.id ? `${licenseRecordLabel(record, records)} copied.` : ''}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg bg-neutral-100 p-4">
                  <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">No licenses saved.</p>
                  <p className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Add one when you are ready. A key leaves this browser only when a launch fills it into a Freemius plugin, which sends it to Freemius.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function LicenseFillLine({ id, result }) {
  const { tone, text } = licenseFillLabel(result)
  return <span id={id} className={`block px-2 pb-1 text-base/7 font-normal [overflow-wrap:anywhere] sm:text-sm/6 ${tone === 'ok' ? 'text-teal-700' : tone === 'warn' ? 'text-amber-700' : 'text-neutral-500'}`}>{text}</span>
}

// Stays at 16 px on every screen: iOS Safari zooms the page into a smaller field on focus.
const inputClassName = 'w-full rounded-lg bg-white px-3 py-2.5 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2'

// Lives inside the launch form, so it is a group of fields with its own Save button
// instead of a nested <form>; Enter in a field saves instead of launching. No HTML
// validation attributes either: they would block the launch form (createLicenseVault
// checks the 12-character minimum on Save).
function AddKeyForm({ plugin, kind = 'plugin', keyRecords, onSaved, onSavedElsewhere, onCancel }) {
  const sessionKey = useSyncExternalStore(subscribeVaultSession, getVaultSessionKey)
  const sessionUnlocked = Boolean(sessionKey)
  const [verifiedKey, setVerifiedKey] = useState(null)
  const [vaultState, setVaultState] = useState(() => (isVaultSessionUnlocked() ? 'unlocked' : 'checking'))
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [licenseKey, setLicenseKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const firstFieldRef = useRef(null)
  const openRef = useRef(true)
  const [openingRecords] = useState(() => keyRecords)
  const [replacementId, setReplacementId] = useState(() => keyRecords?.length === 1 ? keyRecords[0].id : '')
  const [saveFailure, setSaveFailure] = useState('')
  const fieldId = `add-key-${kind}-${plugin.id}`
  useEffect(() => {
    // Set again on every mount: React's StrictMode runs this cleanup once before the real mount.
    openRef.current = true
    return () => {
      openRef.current = false
    }
  }, [])

  useEffect(() => subscribeVaultSession(() => {
    // Invalidate immediately, before any pending operation can update this form.
    if (!getVaultSessionKey()) {
      setPassword('')
      setConfirmation('')
      setLicenseKey('')
      setVerifiedKey(null)
      if (openingRecords?.length) {
        openRef.current = false
        onCancel()
      } else setVaultState('checking')
    }
  }), [openingRecords, onCancel])

  useEffect(() => {
    if (!sessionKey) return
    setMessage('')
    setPassword('')
    setConfirmation('')
  }, [sessionKey])

  useEffect(() => {
    // An inline unlock starts a write. Let that write report any conflict first.
    if (!sessionKey || saveFailure || busy) return undefined
    let active = true
    setVaultState('unlocked')
    listLicenseMetadata().then(records => {
      if (!active || !openRef.current || getVaultSessionKey() !== sessionKey) return
      const current = records.filter(record => record.pluginId === `${kind}:${plugin.id}`)
      const matches = current.length === (openingRecords?.length || 0) && current.every(record =>
        openingRecords?.some(old => old.id === record.id && old.name === record.name && old.createdAt === record.createdAt))
      if (!matches) {
        openRef.current = false
        onSavedElsewhere()
        onCancel()
        return
      }
      setVerifiedKey(sessionKey)
    }).catch(() => {
      if (!active || !openRef.current) return
      openRef.current = false
      onSavedElsewhere()
      onCancel()
    })
    return () => { active = false }
  }, [sessionKey, saveFailure, busy, openingRecords, kind, plugin.id, onCancel, onSavedElsewhere])

  useEffect(() => {
    if (vaultState !== 'checking') return undefined
    let active = true
    getLicenseVaultStatus()
      .then(({ initialized }) => {
        if (active) setVaultState(getVaultSessionKey() ? 'unlocked' : initialized ? 'locked' : 'none')
      })
      .catch(() => {
        if (!active) return
        setVaultState('locked')
        setMessage('The encrypted vault could not be opened in this browser.')
      })
    return () => {
      active = false
    }
  }, [vaultState])

  useEffect(() => {
    if (document.getElementById('license-manager-title')) return
    if (vaultState !== 'checking' && (!sessionKey || verifiedKey === sessionKey)) firstFieldRef.current?.focus()
  }, [vaultState, sessionKey, verifiedKey])

  async function unlockForChoice() {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      if (await unlockVaultSessionIfCurrent(() => unlockLicenseVault(password), () => openRef.current)) {
        setPassword('')
        setVaultState('unlocked')
      } else if (openRef.current) setMessage('The vault was locked or reset meanwhile. Try again.')
    } catch (caught) {
      if (openRef.current) setMessage(caught instanceof Error ? caught.message : 'The vault could not be unlocked.')
    } finally { if (openRef.current) setBusy(false) }
  }

  async function save() {
    if (busy || vaultState === 'checking' || !openRef.current) return
    if (sessionUnlocked && verifiedKey !== sessionKey) return
    if (openingRecords?.length > 1 && !sessionUnlocked) { await unlockForChoice(); return }
    if (vaultState === 'unlocked' && !isVaultSessionUnlocked()) {
      setMessage('The vault was locked. Enter your master password to save the key.')
      setVaultState('checking')
      return
    }
    setMessage('')
    if (vaultState === 'none' && password !== confirmation) {
      setMessage('The master passwords do not match.')
      return
    }
    if (!licenseKey.trim()) {
      setMessage('Enter a license key.')
      return
    }
    if (openingRecords?.length && !replacementId) {
      setMessage('Choose which saved key to replace.')
      return
    }
    let writing = false
    setBusy(true)
    try {
      const replaceRecord = openingRecords?.find((record) => record.id === replacementId)
      if (!getVaultSessionKey()) {
        const unlock = () => (vaultState === 'none' ? createLicenseVault(password) : unlockLicenseVault(password))
        if (!await unlockVaultSessionIfCurrent(unlock, () => openRef.current)) {
          if (!openRef.current) return
          setMessage('The vault was locked or reset meanwhile. Try again.')
          setVaultState('checking')
          setBusy(false)
          return
        }
      }
      writing = true
      const stillOpen = await saveIfCurrent(
        () => addLicense(getVaultSessionKey(), { name: replaceRecord?.name || plugin.label, pluginId: `${kind}:${plugin.id}`, licenseKey, replaceRecord, expectedPackageRecordIds: openingRecords?.map((record) => record.id) }),
        () => openRef.current,
      )
      if (!stillOpen) {
        onSavedElsewhere()
        return
      }
      setLicenseKey('')
      setPassword('')
      setConfirmation('')
      onSaved()
    } catch (caught) {
      if (!openRef.current) return
      if (writing && caught?.name !== 'VaultChangedError') {
        const conflict = caught?.name === 'LicenseChangedError'
        setSaveFailure(conflict
          ? 'Saved keys changed. Your key was not saved. Close this form and try again.'
          : 'Your key was not saved. Check browser storage, then close this form and try again.')
        setLicenseKey('')
        setBusy(false)
        if (conflict) onSavedElsewhere()
        return
      }
      setMessage(caught instanceof Error ? caught.message : 'The license could not be saved.')
      if (caught?.name === 'VaultChangedError') {
        lockVaultSession()
        setVaultState('checking')
      }
      setBusy(false)
    }
  }

  function saveOnEnter(event) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    save()
  }

  function cancelOnEscape(event) {
    if (event.key !== 'Escape' || busy) return
    event.preventDefault()
    onCancel()
  }

  if (!openRef.current) return null
  if (saveFailure) return (
    <div role="group" aria-label={`Save failed for ${plugin.label}`} onKeyDown={cancelOnEscape}>
      <p role="alert" className="text-base/7 text-red-700 sm:text-sm/6">{saveFailure}</p>
      <button type="button" className="min-h-11 rounded-lg px-3 text-neutral-800" onClick={onCancel}>Cancel</button>
    </div>
  )
  if (vaultState === 'checking' || (sessionUnlocked && verifiedKey !== sessionKey)) return <p className="text-base/7 text-neutral-600 sm:text-sm/6">Opening the encrypted vault.</p>
  const locked = !sessionUnlocked
  return (
    <div role="group" aria-label={`Add a license key for ${plugin.label}`} onKeyDown={cancelOnEscape} className="grid gap-3 rounded-lg bg-white p-3 ring-1 ring-neutral-950/10">
      {!locked && openingRecords?.length > 1 && <Select id={`${fieldId}-replacement`} label="Key to replace" value={replacementId} onChange={(event) => setReplacementId(event.target.value)}>
        <option value="">Choose a saved key</option>
        {openingRecords.map((record) => <option key={record.id} value={record.id}>{licenseRecordLabel(record, openingRecords)}</option>)}
      </Select>}
      <div className="grid gap-3 sm:grid-cols-2">
        {locked && (
          <label htmlFor={`${fieldId}-password`} className="grid gap-1.5 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
            {vaultState === 'none' ? 'New master password' : 'Master password'}
            <input ref={firstFieldRef} id={`${fieldId}-password`} type="password" autoComplete={vaultState === 'none' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} onKeyDown={saveOnEnter} className={inputClassName} />
          </label>
        )}
        {vaultState === 'none' && (
          <label htmlFor={`${fieldId}-confirm`} className="grid gap-1.5 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
            Confirm master password
            <input id={`${fieldId}-confirm`} type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} onKeyDown={saveOnEnter} className={inputClassName} />
          </label>
        )}
        {!(locked && openingRecords?.length > 1) && <label htmlFor={`${fieldId}-key`} className="grid gap-1.5 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
          License key
          <input ref={locked ? undefined : firstFieldRef} id={`${fieldId}-key`} type="password" autoComplete="off" spellCheck="false" value={licenseKey} onChange={(event) => setLicenseKey(event.target.value)} onKeyDown={saveOnEnter} className={`${inputClassName} font-mono`} />
        </label>}
      </div>
      {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={save} className="relative inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-teal-700 py-2 pr-3 pl-2 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
          <LockClosedIcon className="size-4 shrink-0 fill-white" />
          {busy ? 'Saving…' : locked && openingRecords?.length > 1 ? 'Unlock vault' : 'Save key'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="relative rounded-lg px-3 py-2 text-sm/5 font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50">
          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
          Cancel
        </button>
      </div>
    </div>
  )
}

function KeyPlusIcon() {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5 text-neutral-500">
      <KeyIcon className="size-4 fill-current" />
      <PlusIcon className="size-3 fill-current" />
    </span>
  )
}

function PluginRow({ plugin, selected, installResult, keysLoaded = true, keySaved, addingKey, onToggle, onReplace, onRemove, onAddKey, onCancelKey, onKeySaved, onKeysChanged }) {
  const size = `${(plugin.size / 1024 / 1024).toFixed(1)} MB`
  const versionHint = plugin.versionHint || extractVersionHint(plugin.filename)
  const packageDetails = [versionHint && `version ${versionHint}`, size, 'stored only in this browser'].filter(Boolean).join(', ')
  return (
    <div className={`group flex min-w-0 flex-wrap items-start gap-3 rounded-xl p-3 ring-1 ${pluginSelectionSurface(selected)}`}>
      <PackageArtwork label={plugin.label} kind="plugin" />
      <div className="min-w-0 flex-1 basis-40 text-base/7 sm:text-sm/6">
        <Checkbox
          id={`plugin-${plugin.id}`}
          checked={selected}
          onChange={() => onToggle(plugin.id)}
          label={plugin.label}
          description={packageDetails}
          indicator="plugin"
        />
        {installResult && <p role="status" className={`text-pretty text-sm/6 ${installResult.status === 'active' ? 'text-teal-800' : 'text-red-700'}`}>{installResult.message}</p>}
      </div>
      {keysLoaded && !keySaved && !addingKey && (
        <button
          id={`add-key-button-${plugin.id}`}
          type="button"
          onClick={() => onAddKey(plugin.id)}
          aria-label={`Add a license key for ${plugin.label}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white py-1 pr-2.5 pl-1.5 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 any-pointer-coarse:min-h-11 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <KeyPlusIcon />
          Add key
        </button>
      )}
      <div className="flex shrink-0 items-center gap-1 pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100 any-pointer-coarse:pointer-events-auto any-pointer-coarse:opacity-100">
        {keySaved && (
          <span role="img" aria-label={`License key saved for ${plugin.label}`} title={`License key saved for ${plugin.label}`} className="shrink-0 p-1.5 text-teal-700">
            <KeyIcon className="size-4 shrink-0 fill-current" />
          </span>
        )}
        <button
          type="button"
          aria-label={`Replace ${plugin.label} ZIP with a newer version`}
          onClick={() => onReplace(plugin.id)}
          className="shrink-0 rounded-md p-1.5 text-neutral-500 any-pointer-coarse:p-3.5 hover:bg-neutral-100 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <ArrowPathIcon className="size-4 shrink-0 fill-current" />
        </button>
        <button
          type="button"
          aria-label={`Remove ${plugin.label} from the vault`}
          onClick={() => onRemove(plugin.id)}
          className="shrink-0 rounded-md p-1.5 text-neutral-500 any-pointer-coarse:p-3.5 hover:bg-neutral-100 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <TrashIcon className="size-4 shrink-0 fill-current" />
        </button>
      </div>
      {addingKey && (
        <div className="basis-full">
          <AddKeyForm plugin={plugin} onSaved={onKeySaved} onSavedElsewhere={onKeysChanged} onCancel={onCancelKey} />
        </div>
      )}
    </div>
  )
}

function ThemeRow({ theme, selected, keysLoaded, keySaved, keyRecords, addingKey, onAddKey, onCancelKey, onKeySaved, onKeysChanged, onManageKeys, onSelect, onReplace, onRemove }) {
  const size = `${(theme.size / 1024 / 1024).toFixed(1)} MB`
  const versionHint = theme.versionHint || extractVersionHint(theme.filename)
  const packageDetails = [versionHint && `version ${versionHint}`, size, 'stored only in this browser'].filter(Boolean).join(', ')
  return (
    <>
    <div className="group flex min-w-0 items-start gap-3 border-t border-neutral-950/8 py-4 first:border-t-0 first:pt-0 last:pb-0 flex-wrap">
      <PackageArtwork label={theme.label} kind="theme" />
      <div className="min-w-0 flex-1 basis-40 text-base/7 sm:text-sm/6">
        <Radio
          id={`theme-${theme.id}`}
          name="premium-theme"
          checked={selected}
          onChange={() => onSelect(theme.id)}
          label={theme.label}
          description={packageDetails}
        />
        <p className="truncate pl-8 font-mono text-base/7 text-neutral-500 sm:pl-7 sm:text-sm/6">{theme.id}</p>
      </div>
      {keysLoaded && !addingKey && (
        <button type="button" id={`add-theme-key-button-${theme.id}`} onClick={() => onAddKey(theme.id)} aria-label={`${keySaved ? 'Replace' : 'Add'} a license key for ${theme.label}`} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-white px-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">
          {keySaved ? <KeyIcon className="size-4 fill-teal-700" /> : <KeyPlusIcon />}
          {keySaved ? 'Replace key' : 'Add key'}
        </button>
      )}
      <div className="flex shrink-0 items-center gap-1 pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100 any-pointer-coarse:pointer-events-auto any-pointer-coarse:opacity-100">
        <button
          type="button"
          aria-label={`Replace ${theme.label} theme ZIP with a newer version`}
          onClick={() => onReplace(theme.id)}
          className="shrink-0 rounded-md p-1.5 text-neutral-500 any-pointer-coarse:p-3.5 hover:bg-neutral-100 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <ArrowPathIcon className="size-4 shrink-0 fill-current" />
        </button>
        <button
          type="button"
          aria-label={`Remove ${theme.label} theme from the vault`}
          onClick={() => onRemove(theme.id)}
          className="shrink-0 rounded-md p-1.5 text-neutral-500 any-pointer-coarse:p-3.5 hover:bg-neutral-100 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <TrashIcon className="size-4 shrink-0 fill-current" />
        </button>
      </div>
    </div>
    {addingKey && <AddKeyForm key={`theme:${theme.id}`} plugin={theme} kind="theme" keyRecords={keyRecords} onSaved={onKeySaved} onSavedElsewhere={onKeysChanged} onCancel={onCancelKey} />}
    {keySaved && <button type="button" onClick={onManageKeys} className="min-h-11 rounded-lg px-3 text-left text-sm/6 text-teal-800 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-teal-600">Copy key in Licenses; enter it in WordPress</button>}
    </>
  )
}

function LaunchSummary({ recipe, selectedPackageLabel, selectedPluginLabels, keyCounts, checks, status, launchReady, error, licenseError = '', onLaunch }) {
  const stages = [
    ['Preparing WordPress', status.step > 0],
    ['Installing selected packages', status.step > 1],
    ['Activating licenses', status.step > 2],
    ['Updating plugins', status.step > 3],
  ]

  return (
    <aside className="overflow-hidden rounded-[min(1vw,var(--radius-xl))] bg-linear-to-b from-teal-50/90 via-white to-emerald-50/70 text-neutral-950 shadow-sm ring-1 ring-neutral-950/10 lg:sticky lg:top-6">
      <div className="p-6">
        <h2 className="truncate text-2xl font-semibold tracking-tight text-balance text-neutral-950">{recipe.name}</h2>

        <dl className="grid grid-cols-1 gap-3 pt-5 text-base/7 sm:text-sm/6">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <dt className="shrink-0 font-medium text-neutral-900">Environment</dt>
            <dd className="flex-1 min-w-[min(100%,8rem)] text-right text-neutral-600 [overflow-wrap:anywhere]">WordPress {recipe.wordpress}<br />PHP {recipe.php}</dd>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <dt className="shrink-0 font-medium text-neutral-900">Packages</dt>
            <dd className="flex-1 min-w-[min(100%,8rem)] text-end text-neutral-600 [overflow-wrap:anywhere]">
              {selectedPackageLabel || 'WordPress only'}
              {selectedPluginLabels.length > 0 && <span className="block">{selectedPluginLabels.join(', ')}</span>}
            </dd>
          </div>
          {keyCounts.total > 0 && (
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <dt className="shrink-0 font-medium text-neutral-900">Licenses</dt>
              <dd className="flex-1 min-w-[min(100%,8rem)] text-right text-neutral-600 [overflow-wrap:anywhere]">
                {keyCounts.saved === null
                  ? (licenseError ? <span className="text-red-700">Could not be read</span> : 'Checking…')
                  : `${keyCounts.saved} of ${keyCounts.total} keys saved`}
              </dd>
            </div>
          )}
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <dt className="shrink-0 font-medium text-neutral-900">Checks</dt>
            <dd className="flex-1 min-w-[min(100%,8rem)] text-right text-neutral-600 [overflow-wrap:anywhere]">{checks.length ? checks.map((check) => check.name).join(' + ') : 'None'}</dd>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <dt className="shrink-0 font-medium text-neutral-900">Storage</dt>
            <dd className="flex-1 min-w-[min(100%,8rem)] text-right text-neutral-600 [overflow-wrap:anywhere]">{recipe.storage === 'browser' ? 'Saved in this browser' : 'Temporary'}</dd>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <dt className="shrink-0 font-medium text-neutral-900">Networking</dt>
            <dd className="flex-1 min-w-[min(100%,8rem)] text-right text-neutral-600 [overflow-wrap:anywhere]">{recipe.networking ? 'Allowed' : 'Blocked'}</dd>
          </div>
        </dl>

        <div className="mt-6">
          <button
            type="button"
            disabled={status.running || !launchReady}
            onClick={onLaunch}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-semibold text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlayIcon className="size-4 shrink-0 fill-white" />
            Launch {selectedPackageLabel || 'WordPress'}
          </button>
        </div>
      </div>

      {status.running && (
        <ol role="list" className="grid gap-3 bg-white/65 px-6 py-5">
          {stages.map(([label, complete], index) => (
            <li key={label} className="flex items-center gap-2 text-base/7 sm:text-sm/6">
              <CheckCircleIcon className={`size-4 shrink-0 ${complete ? 'fill-teal-700' : 'fill-neutral-300'}`} />
              <span className={complete ? 'text-neutral-950' : 'text-neutral-500'}>{index + 1}. {label}</span>
            </li>
          ))}
          <li className="text-base/7 text-neutral-600 sm:text-sm/6" aria-live="polite">{status.message}</li>
        </ol>
      )}

      {(error || licenseError) && (
        <div role="alert" className="mx-6 mb-5 grid gap-2 rounded-lg bg-red-50 p-3 text-base/7 text-red-800 ring-1 ring-red-700/15 sm:text-sm/6">
          {error && <p>{error}</p>}
          {licenseError && licenseError !== error && <p>{licenseError}</p>}
        </div>
      )}

      <div className="grid gap-3 px-6 pb-6 text-base/7 sm:text-sm/6">
        <div className="flex items-start gap-2">
          <ShieldCheckIcon className="size-4 h-lh shrink-0 fill-teal-700" />
          <p className="text-pretty text-neutral-600"><span className="font-medium text-neutral-900">Runs locally.</span> Packages and site data stay in this browser.</p>
        </div>
        <div className="flex items-start gap-2">
          <LockClosedIcon className="size-4 h-lh shrink-0 fill-teal-700" />
          <p className="text-pretty text-neutral-600"><span className="font-medium text-neutral-900">License-safe.</span> Recipes never contain license keys.</p>
        </div>
        <div className="flex items-start gap-2">
          <CheckCircleIcon className="size-4 h-lh shrink-0 fill-teal-700" />
          <p className="text-pretty text-neutral-600"><span className="font-medium text-neutral-900">Official runtime.</span> WordPress starts on the Playground stack.</p>
        </div>
      </div>
    </aside>
  )
}

function FeaturedPluginCard({ plugin, selected, onToggle }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(plugin.slug)}
      aria-pressed={selected}
      className={`relative flex min-w-0 items-center gap-3 rounded-xl p-3 text-left ring-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${pluginSelectionSurface(selected)}`}
    >
      <PackageArtwork src={plugin.image} label={plugin.name} kind="plugin" />
      <span className="line-clamp-2 min-w-0 flex-1 pr-3 text-base/6 font-medium sm:text-sm/5" title={plugin.name}>{plugin.name}</span>
      {selected && <CheckCircleIcon className="absolute top-2 right-2 size-4 shrink-0 fill-teal-700" />}
    </button>
  )
}

function VaultUnlockPrompt({ onUnlocked, onSkip, onCancel }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const openRef = useRef(true)
  useEffect(() => {
    // Set again on every mount: React's StrictMode runs this cleanup once before the real mount.
    openRef.current = true
    return () => {
      openRef.current = false
    }
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      if (!await unlockVaultSessionIfCurrent(() => unlockLicenseVault(password), () => openRef.current)) {
        if (!openRef.current) return
        setMessage('The vault was locked or reset meanwhile. Unlock again, or start without keys.')
        setBusy(false)
        return
      }
      setPassword('')
      onUnlocked()
    } catch (caught) {
      if (!openRef.current) return
      setMessage(caught instanceof Error ? caught.message : 'The encrypted vault could not be unlocked.')
      setBusy(false)
    }
  }

  return (
    <div className="absolute inset-0 z-10 grid justify-items-center overflow-y-auto bg-neutral-950/40 p-4">
      <form role="dialog" aria-labelledby="vault-unlock-title" aria-describedby="vault-unlock-description" onSubmit={handleSubmit} onKeyDown={(event) => { if (event.key === 'Escape') onCancel() }} className="my-auto grid w-full max-w-md gap-4 rounded-[min(2vw,var(--radius-xl))] bg-white p-5 shadow-2xl ring-1 ring-neutral-950/10">
        <div className="grid gap-1">
          <h2 id="vault-unlock-title" className="text-lg font-semibold text-balance">Unlock your license vault</h2>
          <p id="vault-unlock-description" className="text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Once per session. Your saved keys then go in by themselves.</p>
        </div>
        <label htmlFor="launch-vault-password" className="grid gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
          Master password
          <input id="launch-vault-password" name="launch-vault-password" type="password" autoComplete="current-password" required autoFocus value={password} onChange={(event) => setPassword(event.target.value)} className={inputClassName} />
        </label>
        {message && <p role="alert" className="text-pretty text-base/7 text-red-700 sm:text-sm/6">{message}</p>}
        <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50">
          <LockOpenIcon className="size-4 shrink-0 fill-white" />
          {busy ? 'Unlocking…' : 'Unlock and start'}
        </button>
        <button type="button" disabled={busy} onClick={onSkip} className="relative w-fit rounded-lg px-3 py-2 text-sm/5 font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50">
          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
          Start without keys
        </button>
        </div>
      </form>
    </div>
  )
}

export default function App() {
  const [isDraggingPackages, setIsDraggingPackages] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')
  const [pluginInstallResults, setPluginInstallResults] = useState({})
  const [liveUpload, setLiveUpload] = useState({ state: 'idle', message: '' })
  const importDroppedPackagesRef = useRef(null)
  importDroppedPackagesRef.current = importDroppedPackages
  const uploadQueueRef = useRef(null)
  uploadQueueRef.current ??= createPackageUploadQueue(() => importDroppedPackagesRef.current, (caught) => {
    if (caught?.name === 'AbortError') return
    const message = 'The upload was saved, but could not be applied to the open site. Start the setup again to retry.'
    setLiveUpload({ state: 'failed', message })
    setError(message)
  })
  useEffect(() => registerPackageDrop(window, {
    onActive: setIsDraggingPackages,
    onFiles: uploadQueueRef.current,
  }), [])
  const iframeRef = useRef(null)
  // A new frame element per launch: a start still waiting on an old frame (closed, or
  // past its deadline) can never attach to the next launch's Playground.
  const [playgroundFrameKey, setPlaygroundFrameKey] = useState(0)
  const launchButtonRef = useRef(null)
  const licenseButtonRef = useRef(null)
  const licenseManagerAnchorRef = useRef(null)
  const zipInputRef = useRef(null)
  const replacementZipInputRef = useRef(null)
  const themeZipInputRef = useRef(null)
  const replacementThemeZipInputRef = useRef(null)
  const clientRef = useRef(null)
  const stopPreviewSessionRef = useRef(null)
  useEffect(() => () => stopPreviewSessionRef.current?.(), [])
  const launchIdRef = useRef(0)
  const [plugins, setPlugins] = useState([])
  const [pluginSearch, setPluginSearch] = useState('')
  const [featuredPlugins, setFeaturedPlugins] = useState([])
  const [featuredPluginState, setFeaturedPluginState] = useState({ loading: true, message: '' })
  const [repositoryPluginResults, setRepositoryPluginResults] = useState([])
  const [repositoryPluginMetadata, setRepositoryPluginMetadata] = useState(() => new Map())
  const [repositoryPluginSearchState, setRepositoryPluginSearchState] = useState({ loading: false, message: '' })
  const [pluginRecency, setPluginRecency] = useState(() => parsePluginRecency(localStorage.getItem(PLUGIN_RECENCY_KEY)))
  const [themes, setThemes] = useState([])
  const [themeSearch, setThemeSearch] = useState('')
  const [repositoryThemeResults, setRepositoryThemeResults] = useState([])
  const [repositoryThemeSearchState, setRepositoryThemeSearchState] = useState({ loading: false, message: '' })
  const [themeRecency, setThemeRecency] = useState(() => parsePluginRecency(localStorage.getItem(THEME_RECENCY_KEY)))
  const [recipe, setRecipe] = useState(() => {
    let initialRecipe
    try {
      initialRecipe = validateRecipe(JSON.parse(localStorage.getItem(DRAFT_KEY)))
    } catch {
      initialRecipe = DEFAULT_RECIPE
    }
    const migratedRecipe = migrateStorageDefault(initialRecipe, localStorage.getItem(STORAGE_DEFAULT_MIGRATION_KEY) === '1')
    localStorage.setItem(STORAGE_DEFAULT_MIGRATION_KEY, '1')
    return migratedRecipe
  })
  const recipeLibraryRef = useRef(null)
  recipeLibraryRef.current ??= createRecipeLibrary(localStorage)
  const [savedRecipeStorage, setSavedRecipeStorage] = useState(() => recipeLibraryRef.current.read())
  const savedRecipes = savedRecipeStorage.records
  const [historyStorage, setHistoryStorage] = useState(() => readSpinupHistory(localStorage))
  const spinupHistory = historyStorage.records
  const historyUnreadable = historyStorage.error === SPINUP_HISTORY_READ_ERROR
  const [selectionMode, setSelectionMode] = useState(() => savedRecipes.length ? 'recipes' : 'plugins')
  const [activeSavedId, setActiveSavedId] = useState(() => (
    savedRecipes.find((record) => JSON.stringify(record.recipe) === JSON.stringify(recipe))?.id || ''
  ))
  const [editingSavedId, setEditingSavedId] = useState('')
  const recipeEditRef = useRef(0)
  const recipeSessionRef = useRef({ entry: { id: '' } })
  const [activeSpinupId, setActiveSpinupId] = useState('')
  const [replacementPluginId, setReplacementPluginId] = useState('')
  const [replacementThemeId, setReplacementThemeId] = useState('')
  const [status, setStatus] = useState({ running: false, step: 0, message: '' })
  const [barMessage, setBarMessage] = useState('')
  const [showLicenseManager, setShowLicenseManager] = useState(false)
  const [showPlayground, setShowPlayground] = useState(false)
  const [confirmingPlaygroundClose, setConfirmingPlaygroundClose] = useState(false)
  const [snapshotExporting, setSnapshotExporting] = useState(false)
  const [error, setError] = useState('')
  const [wordpressVersionOptions, setWordPressVersionOptions] = useState(WORDPRESS_VERSION_FALLBACK_OPTIONS)
  // records stay null until the vault's key list has been read, so a launch never misses saved keys.
  const [licenseStorage, setLicenseStorage] = useState(UNREAD_LICENSE_LIST)
  const licenseStorageRef = useRef(licenseStorage)
  const licenseRecords = licenseStorage.records
  const licenseRecordsError = licenseStorage.error
  const keysBlockLaunch = (candidate, current = licenseStorage) => licenseListBlocksLaunch(candidate, current)
  const licenseReadIdRef = useRef(0)
  const retryLicenseButtonRef = useRef(null)
  const activeSetupTabRef = useRef(null)
  const launchRef = useRef(null)
  const [addingKeyFor, setAddingKeyFor] = useState('')
  const [addingThemeKeyFor, setAddingThemeKeyFor] = useState('')
  useEffect(() => { setAddingThemeKeyFor('') }, [recipe.theme, recipe.repositoryTheme])
  const [unlockPending, setUnlockPending] = useState(false)
  const unlockResolveRef = useRef(null)
  const [licenseFill, setLicenseFill] = useState([])
  const [launchedChecks, setLaunchedChecks] = useState([])
  // The launched plugins whose licences the checks wait for: saved-key plugins, then premium
  // Freemius plugins that cannot use their premium code (every uploaded plugin when the
  // licence probe failed). siteLicensedIds: those WordPress already reports as active.
  const [licensedPackageIds, setLicensedPackageIds] = useState([])
  const [siteLicensedIds, setSiteLicensedIds] = useState([])
  const [pluginUpdates, setPluginUpdates] = useState({ state: 'idle' })
  const [checksRun, setChecksRun] = useState({ state: 'idle' })
  const [showUpdates, setShowUpdates] = useState(false)
  const [showChecksPanel, setShowChecksPanel] = useState(false)
  const checksButtonRef = useRef(null)
  const updatesButtonRef = useRef(null)
  const launchedRecipeRef = useRef(null)
  const checksWatchedClientRef = useRef(null)
  // The page each site measures now and the one that waits, so a site never measures twice at once.
  const checksQueueRef = useRef(null)
  checksQueueRef.current ??= createCheckQueue()
  // For the page watcher, which outlives renders: the latest gate and runChecks, and the site
  // the checks last ran on.
  const checksGateRef = useRef(null)
  const runChecksRef = useRef(null)
  const checksRanOnRef = useRef(null)
  const checksActiveRunRef = useRef(null)
  const checksManualNextRef = useRef(null)
  const checksPanelOpenRef = useRef(false)
  const checksEscapeRef = useRef(null)
  const launchAbortRef = useRef(null)
  const savedKeyPackages = useMemo(() => packagesWithSavedKeys(licenseRecords || []), [licenseRecords])
  const keyCountsFor = (candidate) => keyCounts(candidate, licenseRecords === null ? null : savedKeyPackages)
  const activeChecks = useMemo(() => checksInSetup(recipe), [recipe])
  const fillResults = useMemo(() => new Map(licenseFill.map((result) => [result.vaultId, result])), [licenseFill])
  const checksLicenseGate = useMemo(() => checksGate(licensedPackageIds, licenseFill, siteLicensedIds), [licensedPackageIds, licenseFill, siteLicensedIds])

  const selectedCount = recipe.plugins.length + recipe.repositoryPlugins.length
  const selectedPackageCount = selectedCount + (recipe.theme || recipe.repositoryTheme ? 1 : 0)
  const selectedPackageLabel = [
    selectedCount ? `${selectedCount} plugin${selectedCount === 1 ? '' : 's'}` : '',
    recipe.theme || recipe.repositoryTheme ? '1 theme' : '',
  ].filter(Boolean).join(' + ')
  const selectedPluginLabels = [
    ...recipe.plugins.map((id) => plugins.find((plugin) => plugin.id === id)?.label || id),
    ...recipe.repositoryPlugins.map((slug) => repositoryPluginMetadata.get(slug)?.name || slug),
  ]
  const visiblePlugins = useMemo(
    () => sortAndFilterPlugins(plugins, pluginRecency, pluginSearch),
    [plugins, pluginRecency, pluginSearch],
  )
  const visibleThemes = useMemo(
    () => sortAndFilterPlugins(themes, themeRecency, themeSearch),
    [themes, themeRecency, themeSearch],
  )
  const licensePackages = useMemo(() => [
    ...plugins.map((plugin) => ({ ...plugin, vaultId: `plugin:${plugin.id}`, kind: 'Plugin' })),
    ...themes.map((theme) => ({ ...theme, vaultId: `theme:${theme.id}`, kind: 'Theme' })),
  ], [plugins, themes])
  const visibleWordPressVersionOptions = useMemo(
    () => preserveSelectedWordPressVersion(wordpressVersionOptions, recipe.wordpress),
    [wordpressVersionOptions, recipe.wordpress],
  )
  const visibleRepositoryPlugins = useMemo(() => {
    const searching = Boolean(pluginSearch.trim())
    const bySlug = new Map((searching ? repositoryPluginResults : []).map((plugin) => [plugin.slug, plugin]))
    for (const slug of recipe.repositoryPlugins) {
      if (!searching && featuredPlugins.some((plugin) => plugin.slug === slug)) continue
      if (!bySlug.has(slug)) bySlug.set(slug, repositoryPluginMetadata.get(slug) || { slug, name: slug, version: '', author: '', activeInstalls: 0, tested: '', image: '' })
    }
    return [...bySlug.values()]
  }, [pluginSearch, repositoryPluginResults, recipe.repositoryPlugins, repositoryPluginMetadata, featuredPlugins])
  const visibleRepositoryThemes = useMemo(() => {
    const bySlug = new Map(repositoryThemeResults.map((theme) => [theme.slug, theme]))
    if (recipe.repositoryTheme && !bySlug.has(recipe.repositoryTheme)) {
      bySlug.set(recipe.repositoryTheme, { slug: recipe.repositoryTheme, name: recipe.repositoryTheme, version: '', author: '', rating: 0, image: '' })
    }
    return [...bySlug.values()]
  }, [repositoryThemeResults, recipe.repositoryTheme])

  useEffect(() => {
    listPlugins().then(setPlugins).catch((caught) => setError(caught.message))
    listThemes().then(setThemes).catch((caught) => setError(caught.message))
    refreshLicenseRecords()
  }, [])

  function refreshLicenseRecords({ retry = false } = {}) {
    const readId = licenseReadIdRef.current + 1
    licenseReadIdRef.current = readId
    const applyLicenseStorage = (update) => {
      const next = typeof update === 'function' ? update(licenseStorageRef.current) : update
      licenseStorageRef.current = next
      setLicenseStorage(next)
    }
    const failMessage = retry ? LICENSE_LIST_RETRY_ERROR : LICENSE_LIST_READ_ERROR
    applyLicenseStorage((current) => ({ ...current, loading: true }))
    const timer = setTimeout(() => {
      if (readId !== licenseReadIdRef.current) return
      licenseReadIdRef.current += 1
      applyLicenseStorage((current) => ({ ...current, error: failMessage, loading: false }))
    }, LICENSE_READ_TIMEOUT_MS)
    return listLicenseMetadata()
      .then((records) => {
        clearTimeout(timer)
        if (readId !== licenseReadIdRef.current) return null
        const hadRetryFocus = typeof document !== 'undefined' && retryLicenseButtonRef.current && document.activeElement === retryLicenseButtonRef.current
        applyLicenseStorage({ records, error: '', loading: false })
        if (hadRetryFocus) window.requestAnimationFrame(() => activeSetupTabRef.current?.focus())
        return records
      })
      .catch(() => {
        clearTimeout(timer)
        if (readId !== licenseReadIdRef.current) return null
        applyLicenseStorage((current) => ({ ...current, error: failMessage, loading: false }))
        return null
      })
  }

  useEffect(() => {
    const controller = new AbortController()
    fetchFeaturedWordPressOrgPlugins({ signal: controller.signal })
      .then((results) => {
        setFeaturedPlugins(results)
        setRepositoryPluginMetadata((current) => new Map([...current, ...results.map((plugin) => [plugin.slug, plugin])]))
        setFeaturedPluginState({ loading: false, message: results.length ? '' : 'No featured plugins are available right now.' })
      })
      .catch((caught) => {
        if (caught.name !== 'AbortError') setFeaturedPluginState({ loading: false, message: 'Featured plugins are temporarily unavailable.' })
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchWordPressVersionOptions({ signal: controller.signal })
      .then(setWordPressVersionOptions)
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const query = pluginSearch.trim()
    if (query.length < 2) {
      setRepositoryPluginResults([])
      setRepositoryPluginSearchState({ loading: false, message: '' })
      return undefined
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => {
      setRepositoryPluginSearchState({ loading: true, message: '' })
      searchWordPressOrgPlugins(query, { signal: controller.signal })
        .then((results) => {
          setRepositoryPluginResults(results)
          setRepositoryPluginMetadata((current) => new Map([...current, ...results.map((plugin) => [plugin.slug, plugin])]))
          setRepositoryPluginSearchState({ loading: false, message: results.length ? '' : 'No WordPress.org plugins matched your search.' })
        })
        .catch((caught) => {
          if (caught.name !== 'AbortError') setRepositoryPluginSearchState({ loading: false, message: 'WordPress.org search is temporarily unavailable.' })
        })
    }, 350)

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [pluginSearch])

  useEffect(() => {
    const query = themeSearch.trim()
    if (query.length < 2) {
      setRepositoryThemeResults([])
      setRepositoryThemeSearchState({ loading: false, message: '' })
      return undefined
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => {
      setRepositoryThemeSearchState({ loading: true, message: '' })
      searchWordPressOrgThemes(query, { signal: controller.signal })
        .then((results) => {
          setRepositoryThemeResults(results)
          setRepositoryThemeSearchState({ loading: false, message: results.length ? '' : 'No WordPress.org themes matched your search.' })
        })
        .catch((caught) => {
          if (caught.name !== 'AbortError') setRepositoryThemeSearchState({ loading: false, message: 'WordPress.org theme search is temporarily unavailable.' })
        })
    }, 350)
    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [themeSearch])

  useEffect(() => {
    const serialized = serializeRecipeDraft(recipe)
    if (serialized === null) localStorage.removeItem(DRAFT_KEY)
    else localStorage.setItem(DRAFT_KEY, serialized)
  }, [recipe])

  useEffect(() => {
    window.addEventListener('storage', refreshSavedRecipes)
    return () => window.removeEventListener('storage', refreshSavedRecipes)
  }, [])

  useEffect(() => {
    localStorage.setItem(PLUGIN_RECENCY_KEY, JSON.stringify(pluginRecency))
  }, [pluginRecency])

  useEffect(() => {
    localStorage.setItem(THEME_RECENCY_KEY, JSON.stringify(themeRecency))
  }, [themeRecency])

  useEffect(() => {
    if (!shouldWarnBeforeUnload({ playgroundOpen: showPlayground, running: status.running, storage: recipe.storage })) return undefined

    function warnBeforeUnload(event) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [recipe.storage, showPlayground, status.running])

  function updateRecipe(patch) {
    recipeEditRef.current += 1
    setActiveSavedId('')
    setActiveSpinupId('')
    setRecipe((current) => ({ ...current, ...patch }))
  }

  function applySavedRecipes(records, error = '') {
    setSavedRecipeStorage({ records, error })
    const ids = new Set(records.map((record) => record.id))
    setActiveSavedId((id) => ids.has(id) ? id : '')
    setEditingSavedId((id) => ids.has(id) ? id : '')
    const entry = recipeSessionRef.current.entry
    if (recipeLibraryRef.current.isRemoved(entry) || (entry.id && !ids.has(entry.id))) {
      recipeSessionRef.current = { entry: { id: '' } }
      setEditingSavedId('')
    }
  }

  function reloadSavedRecipes() {
    const { records, error } = recipeLibraryRef.current.read()
    applySavedRecipes(records, error)
  }

  async function refreshSavedRecipes(event) {
    if (event.storageArea !== localStorage || (event.key !== SAVED_RECIPES_KEY && event.key !== null)) return
    try {
      applySavedRecipes(await recipeLibraryRef.current.refresh(event.key === null))
    } catch {
      reloadSavedRecipes()
    }
  }

  async function saveRecipeToLibrary(candidate, replaceId = '', session = { entry: { id: replaceId } }) {
    const edit = recipeEditRef.current
    const safeRecipe = validateRecipe(candidate)
    const id = normalizePluginId(safeRecipe.name) || 'recipe'
    const records = await recipeLibraryRef.current.save(safeRecipe, session.entry)
    applySavedRecipes(records)
    if (recipeSessionRef.current !== session) return
    if (recipeEditRef.current !== edit) {
      setEditingSavedId(session.entry.id)
      return
    }
    recipeEditRef.current += 1
    recipeSessionRef.current = { entry: { id: '' } }
    setActiveSavedId(id)
    setEditingSavedId('')
    setSelectionMode('recipes')
  }

  async function handleSaveRecipe() {
    try {
      setError('')
      await saveRecipeToLibrary(recipe, editingSavedId, recipeSessionRef.current)
    } catch (caught) {
      reloadSavedRecipes()
      setError(caught.message === SAVED_RECIPES_READ_ERROR ? 'Recipe not saved. Saved recipes could not be read.' : caught instanceof Error ? caught.message : 'Review the recipe settings before saving.')
    }
  }

  function handleRecipeExport() {
    try {
      setError('')
      downloadRecipe(recipe)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Review the recipe settings before exporting.')
    }
  }

  async function importDroppedPackages(files) {
    const failures = []
    let pluginCount = 0
    let themeCount = 0
    const uploadedPlugins = []
    const uploadLaunchId = launchIdRef.current
    const uploadClient = status.step === 4 ? clientRef.current : null
    const inOpenSite = showPlayground
    setError('')
    for (const [index, file] of files.entries()) {
      const message = `Uploading ${index + 1} of ${files.length}: ${file.name}`
      if (inOpenSite) {
        if (uploadLaunchId === launchIdRef.current) setLiveUpload({ state: 'uploading', message })
      } else setUploadMessage(message)
      try {
        const type = await detectPackageType(file)
        const id = normalizePluginId(file.name)
        if (!id) throw new Error('Could not create a package ID.')
        const existing = await (type === 'theme' ? getTheme(id) : getPlugin(id))
        const record = {
          id, label: existing?.label || pluginLabelFromFilename(file.name),
          filename: file.name, size: file.size, file,
          versionHint: extractVersionHint(file.name), savedAt: Date.now(),
        }
        await (type === 'theme' ? saveTheme : savePlugin)(record)
        setActiveSavedId('')
        setActiveSpinupId('')
        if (type === 'theme') {
          themeCount += 1
          setThemeRecency((current) => markPluginSelected(current, id))
          recipeEditRef.current += 1
          setRecipe((current) => validateRecipe({ ...current, theme: id, repositoryTheme: '' }))
        } else {
          pluginCount += 1
          uploadedPlugins.push(record)
          setPluginRecency((current) => markPluginSelected(current, id))
          recipeEditRef.current += 1
          setRecipe((current) => validateRecipe(selectUploadedPlugin(current, id)))
        }
      } catch (caught) {
        failures.push(`${file.name}: ${caught.message}`)
      }
    }
    try {
      setPlugins(await listPlugins())
      setThemes(await listThemes())
    } catch (caught) {
      failures.push(caught.message)
    }
    const summary = `Uploaded ${pluginCount} plugin${pluginCount === 1 ? '' : 's'} and ${themeCount} theme${themeCount === 1 ? '' : 's'} to this browser.`
    if (!inOpenSite) setError(failures.join(' '))
    if (!inOpenSite) setUploadMessage(`${summary}${failures.length ? ` ${failures.join(' ')}` : ''}`)
    try {
      const { failures: installFailures, problems } = await installLiveUploads(uploadedPlugins, uploadClient, uploadLaunchId)
      if (inOpenSite && uploadLaunchId === launchIdRef.current) {
        failures.push(...installFailures)
        const messages = [...failures, ...problems]
        setLiveUpload({ state: liveUploadOutcome({ failures, problems, hasClient: Boolean(uploadClient), pluginCount }), message: messages.length ? messages.join(' ') : `${summary}${!uploadClient ? ' Start the setup again to apply these packages.' : themeCount ? ' Start the setup again to apply the theme.' : ''}` })
      }
    } catch (caught) {
      if (uploadLaunchId !== launchIdRef.current) return
      throw caught
    }
  }

  async function installLiveUploads(uploadedPlugins, client, launchId) {
    const outcome = { failures: [], problems: [] }
    const { failures, problems } = outcome
    let installedCount = 0
    let licenseNoticeAdded = false
    if (!client || client !== clientRef.current || launchId !== launchIdRef.current) return outcome
    const isCurrent = () => launchId === launchIdRef.current && client === clientRef.current
    for (const [index, plugin] of uploadedPlugins.entries()) {
      if (!isCurrent()) return outcome
      setLiveUpload({ state: 'installing', message: `Installing ${index + 1} of ${uploadedPlugins.length}: ${plugin.label}` })
      let result
      try {
        result = await installUploadedPlugin(client, plugin, { isCurrent })
      } catch {
        result = { status: 'failed', message: 'The uploaded plugin could not be installed. Try another ZIP.' }
      }
      if (!isCurrent()) return outcome
      setPluginInstallResults((current) => ({ ...current, [plugin.id]: result }))
      if (result.status === 'failed') {
        failures.push(`${plugin.label}: ${result.message}`)
        continue
      }
      if (result.status !== 'active') problems.push(`${plugin.label}: ${result.message}`)
      installedCount += 1
      try {
        launchedRecipeRef.current = selectUploadedPlugin(launchedRecipeRef.current, plugin.id)
        const checks = checksInSetup(launchedRecipeRef.current)
        setLaunchedChecks(checks)
        if (checks.some((check) => check.packageIds?.includes(plugin.id))) {
          await client.run({ code: rememberCheckPluginsCode(launchedRecipeRef.current) })
          if (!isCurrent()) return outcome
        }
        const folders = new Map(result.folder ? [[plugin.id, result.folder]] : [])
        const currentLicenses = licenseStorageRef.current
        const liveLicenseUnavailable = licenseListUnavailable(currentLicenses)
        const liveSavedKeyPackages = liveLicenseUnavailable ? new Set() : packagesWithSavedKeys(currentLicenses.records || [])
        if (liveLicenseUnavailable) {
          if (!licenseNoticeAdded) {
            licenseNoticeAdded = true
            problems.push(currentLicenses.loading && !currentLicenses.error
              ? 'Saved license keys are still loading, so no saved key was filled in. Copy the key from Licenses and activate it in WordPress, or start the setup again.'
              : 'Saved license keys could not be read, so no saved key was filled in. Copy the key from Licenses and activate it in WordPress, or start the setup again.')
          }
        } else if (liveSavedKeyPackages.has(`plugin:${plugin.id}`) && isVaultSessionUnlocked()) {
          const filled = await fillSavedLicenseKeys({
            client, getVaultKey: getVaultSessionKey, readKeys: readLicenseKeysForPackages,
            packages: [{ id: plugin.id, vaultId: `plugin:${plugin.id}`, label: plugin.label }],
            folders, signal: launchAbortRef.current?.signal,
          })
          if (!isCurrent()) return outcome
          setLicenseFill((current) => [...current.filter((entry) => entry.vaultId !== `plugin:${plugin.id}`), ...filled])
        }
        if (checks.length) {
          await client.writeFile(CHECKS_PLUGIN_PATH, CHECKS_PLUGIN)
          if (!isCurrent()) return outcome
          await client.writeFile(MEASURE_PLUGIN_PATH, MEASURE_PLUGIN)
          if (!isCurrent()) return outcome
          let needed = [plugin.id]
          let active = []
          if (!liveLicenseUnavailable) {
            try {
              const licenses = await readFreemiusLicenses({ client, signal: launchAbortRef.current?.signal })
              const state = uploadedPluginLicenses(plugin.id, liveSavedKeyPackages, licenses, folders)
              needed = state.needed
              active = state.active
            } catch {
              // Unknown licence state keeps checks waiting for activation.
            }
          }
          if (!isCurrent()) return outcome
          setLicensedPackageIds((current) => [...current.filter((id) => id !== plugin.id && launchedRecipeRef.current.plugins.includes(id)), ...needed])
          setSiteLicensedIds((current) => [...current.filter((id) => id !== plugin.id && launchedRecipeRef.current.plugins.includes(id)), ...active])
          watchPages(client)
        }
      } catch {
        if (!isCurrent()) return outcome
        problems.push(`${plugin.label}: Installed, but the checks or licence could not be set up. Start the setup again to retry.`)
      }
    }
    if (isCurrent() && installedCount) {
      try {
        await client.goTo('/wp-admin/plugins.php')
      } catch {
        if (isCurrent()) problems.push('Installed, but the plugin list could not be opened. Open Plugins in WordPress to check the result.')
      }
    }
    return outcome
  }

  async function handleZipImport(event) {
    const input = event.target
    try {
      await uploadQueueRef.current([...input.files])
    } finally {
      input.value = ''
    }
  }

  async function handleReplacementZip(event) {
    setError('')
    const file = event.target.files[0]
    try {
      if (!file || !replacementPluginId) return
      await assertZipFile(file)
      const existing = await getPlugin(replacementPluginId)
      if (!existing) throw new Error('The plugin to replace is no longer in the local vault.')
      await savePlugin({
        ...existing,
        label: pluginLabelFromFilename(file.name),
        filename: file.name,
        size: file.size,
        file,
        versionHint: extractVersionHint(file.name),
        savedAt: Date.now(),
      })
      setPlugins(await listPlugins())
    } catch (caught) {
      setError(caught.message)
    } finally {
      event.target.value = ''
      setReplacementPluginId('')
    }
  }


  async function handleReplacementThemeZip(event) {
    setError('')
    const file = event.target.files[0]
    try {
      if (!file || !replacementThemeId) return
      await assertZipFile(file)
      const existing = await getTheme(replacementThemeId)
      if (!existing) throw new Error('The theme to replace is no longer in the local vault.')
      await saveTheme({
        ...existing,
        label: pluginLabelFromFilename(file.name),
        filename: file.name,
        size: file.size,
        file,
        versionHint: extractVersionHint(file.name),
        savedAt: Date.now(),
      })
      setThemes(await listThemes())
    } catch (caught) {
      setError(caught.message)
    } finally {
      event.target.value = ''
      setReplacementThemeId('')
    }
  }

  async function handleRecipeImport(event) {
    setError('')
    try {
      const imported = validateRecipe(JSON.parse(await event.target.files[0].text()))
      const warning = externalSetupMessage(imported)
      if (warning && !window.confirm(`${warning}\n\nImport this recipe?`)) return
      recipeEditRef.current += 1
      recipeSessionRef.current = { entry: { id: '' } }
      setEditingSavedId('')
      setActiveSavedId('')
      setActiveSpinupId('')
      setRecipe(imported)
      await saveRecipeToLibrary(imported, '', recipeSessionRef.current)
    } catch (caught) {
      if (caught.message === SAVED_RECIPES_READ_ERROR) reloadSavedRecipes()
      setError(caught.message === SAVED_RECIPES_READ_ERROR ? 'Recipe not saved. Saved recipes could not be read.' : caught.message)
    } finally {
      event.target.value = ''
    }
  }

  async function loadSavedRecipe(record, editing = false) {
    const request = ++recipeEditRef.current
    const launchId = launchIdRef.current
    try {
      const resolved = await recipeLibraryRef.current.resolve(record)
      applySavedRecipes(resolved.records)
      if (recipeEditRef.current !== request || launchIdRef.current !== launchId || !resolved.record) return null
      recipeSessionRef.current = { entry: editing ? recipeLibraryRef.current.identity(resolved.record) : { id: '' } }
      setRecipe(validateRecipe(resolved.record.recipe))
      setActiveSavedId(resolved.record.id)
      setEditingSavedId(editing ? resolved.record.id : '')
      setActiveSpinupId('')
      return resolved.record
    } catch (caught) {
      setError(caught.message)
      return null
    }
  }

  function chooseSavedRecipe(record) {
    return loadSavedRecipe(record)
  }

  function editSavedRecipe(record) {
    return loadSavedRecipe(record, true)
  }

  function stopEditingRecipe() {
    recipeEditRef.current += 1
    recipeSessionRef.current = { entry: { id: '' } }
    setEditingSavedId('')
  }

  async function startSavedRecipe(record) {
    const request = recipeEditRef.current + 1
    const launchId = launchIdRef.current
    const selected = await chooseSavedRecipe(record)
    if (selected && recipeEditRef.current === request && launchIdRef.current === launchId) launchRef.current(validateRecipe(selected.recipe))
  }

  function addCheck(check) {
    const slug = check.slug
    setRepositoryPluginMetadata((current) => current.has(slug)
      ? current
      : new Map([...current, [slug, { slug, name: check.name, version: '', author: '', activeInstalls: 0, tested: '', image: '' }]]))
    updateRecipe({ repositoryPlugins: addCheckToSetup(recipe, check.id).repositoryPlugins })
  }

  const closeChecksPanel = useCallback(() => {
    setShowChecksPanel(false)
    checksButtonRef.current?.focus()
  }, [])

  // Escape closes the Updated note first, then the scores info and the open check inside the
  // Checks panel, then the panel. The Licenses manager handles its own Escape.
  useEffect(() => {
    if ((!showUpdates && !showChecksPanel) || showLicenseManager) return undefined
    function handleEscape(event) {
      if (event.key !== 'Escape') return
      if (showUpdates) {
        setShowUpdates(false)
        updatesButtonRef.current?.focus()
      } else if (!checksEscapeRef.current?.()) {
        closeChecksPanel()
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [showUpdates, showChecksPanel, showLicenseManager, closeChecksPanel])

  // Measures a page of the site: the one open in WordPress unless a path is given. The result
  // belongs to the client it ran on, so a run that finishes after the Playground closed or
  // relaunched is dropped, and so is one whose page was left while it ran: the page opened
  // since is measured next. auto: a page that opened, which is not measured twice in a row.
  async function runChecks(client = clientRef.current, { auto = false, path } = {}) {
    const checkIds = checksInSetup(launchedRecipeRef.current || recipe).map((check) => check.id)
    if (!client || !checkIds.length) return
    let currentPath = path
    if (currentPath === undefined) {
      try {
        currentPath = await client.getCurrentURL()
      } catch {
        currentPath = ''
      }
      if (client !== clientRef.current) return
    }
    const page = checkedPagePath(currentPath)
    if (checksQueueRef.current.request(client, page, { force: !auto }) !== 'start') {
      // Run again on the page already being measured joins that run and shows it at once; on a
      // page that waits behind another run, that page starts as Run again.
      if (!auto) {
        if (checksActiveRunRef.current?.page === page) checksActiveRunRef.current.join()
        else checksManualNextRef.current = page
      }
      return
    }
    checksRanOnRef.current = client
    const started = performance.now()
    // A run on a page change keeps the last result on screen for its first 0.6 s. Most take
    // about 0.3 s, so the bar and the panel do not blink on every page. Run again shows at once.
    let manual = !auto
    let runningTimer = 0
    const showRunning = () => {
      window.clearTimeout(runningTimer)
      if (client === clientRef.current) setChecksRun((current) => ({ ...current, state: 'running', path: page, auto: !manual }))
    }
    const active = { page, join: () => { manual = true; showRunning() } }
    checksActiveRunRef.current = active
    if (manual) showRunning()
    else runningTimer = window.setTimeout(showRunning, 600)
    try {
      const measurement = await measurePage(client, page)
      if (client !== clientRef.current || checksQueueRef.current.waiting(client)) return
      const report = evaluateChecks(measurement, checkIds)
      setChecksRun((current) => ({
        state: 'done',
        report,
        title: measurement.title,
        path: page,
        time: new Date(),
        took: (performance.now() - started) / 1000,
        quiet: checksQuiet({ auto: !manual, panelOpen: checksPanelOpenRef.current, previous: current.report, report }),
      }))
    } catch (caught) {
      if (client !== clientRef.current || checksQueueRef.current.waiting(client)) return
      setChecksRun({ state: 'error', path: page, message: caught instanceof Error ? caught.message : 'The checks could not measure this page.' })
    } finally {
      window.clearTimeout(runningTimer)
      if (checksActiveRunRef.current === active) checksActiveRunRef.current = null
      const next = checksQueueRef.current.finish(client)
      const manualNext = next !== null && checksManualNextRef.current === next
      checksManualNextRef.current = null
      if (next !== null && client === clientRef.current) runChecksRef.current(client, { auto: !manualNext, path: next })
    }
  }

  useEffect(() => {
    runChecksRef.current = runChecks
    checksGateRef.current = checksLicenseGate
    checksPanelOpenRef.current = showChecksPanel
  })

  // Measures every page that opens in WordPress, also with the panel closed, once the licenses
  // allow the checks (or they already ran on this site).
  function watchPages(client) {
    if (checksWatchedClientRef.current === client) return
    checksWatchedClientRef.current = client
    watchCheckPages(client, {
      isCurrent: () => client === clientRef.current,
      canRun: () => Boolean(checksGateRef.current?.ready || checksRanOnRef.current === client),
      run: (path) => runChecksRef.current(client, { auto: true, path }),
    })
  }

  async function openCheck(check) {
    if (!check) return
    // On a phone the panel covers the frame, so it steps aside for the tool's own screen.
    if (window.matchMedia('(max-width: 639px)').matches) closeChecksPanel()
    const client = clientRef.current
    if (!client || !launchedRecipeRef.current) return
    let currentPath = ''
    try {
      currentPath = await client.getCurrentURL()
    } catch {
      currentPath = ''
    }
    if (client !== clientRef.current) return
    await client.goTo(checkResultsPath(check, launchedRecipeRef.current, currentPath))
  }

  function chooseSpinup(record) {
    recipeEditRef.current += 1
    recipeSessionRef.current = { entry: { id: '' } }
    setRecipe(validateRecipe(record.recipe))
    setActiveSavedId('')
    setEditingSavedId('')
    setActiveSpinupId(record.id)
  }

  async function removeSavedRecipe(id, record = { id }) {
    try {
      applySavedRecipes(await recipeLibraryRef.current.remove(record))
    } catch (caught) {
      reloadSavedRecipes()
      setError(caught.message === SAVED_RECIPES_READ_ERROR ? 'Recipe not removed. Saved recipes could not be read.' : caught.message)
    }
  }

  function removeSpinup(id) {
    if (saveSpinupHistory((current) => current.filter((record) => record.id !== id)) && activeSpinupId === id) setActiveSpinupId('')
  }

  function saveSpinupHistory(update) {
    try {
      const records = updateSpinupHistory(localStorage, update)
      setHistoryStorage({ records, error: '' })
      return true
    } catch (caught) {
      setHistoryStorage((current) => ({ ...current, error: caught.message === SPINUP_HISTORY_READ_ERROR ? SPINUP_HISTORY_READ_ERROR : 'Past spin-ups could not be saved. Stored data was kept.' }))
      return false
    }
  }

  function replacePluginZip(id) {
    setReplacementPluginId(id)
    replacementZipInputRef.current?.click()
  }

  function replaceThemeZip(id) {
    setReplacementThemeId(id)
    replacementThemeZipInputRef.current?.click()
  }

  function togglePlugin(id) {
    if (!recipe.plugins.includes(id)) {
      setPluginRecency((current) => markPluginSelected(current, id))
    }
    updateRecipe(recipe.plugins.includes(id)
      ? { plugins: recipe.plugins.filter((pluginId) => pluginId !== id) }
      : selectUploadedPlugin(recipe, id))
  }

  function toggleRepositoryPlugin(slug) {
    if (recipe.repositoryPlugins.includes(slug)) {
      updateRecipe({ repositoryPlugins: recipe.repositoryPlugins.filter((id) => id !== slug) })
      return
    }
    const check = CHECKS.find((candidate) => candidate.packageIds.includes(slug))
    const next = check ? removeCheckFromSetup(recipe, check.id) : recipe
    updateRecipe({ ...next, repositoryPlugins: [...next.repositoryPlugins, slug] })
  }

  function chooseTheme(id) {
    setAddingThemeKeyFor('')
    if (id) setThemeRecency((current) => markPluginSelected(current, id))
    updateRecipe({ theme: id, repositoryTheme: '' })
  }

  function chooseRepositoryTheme(slug) {
    setAddingThemeKeyFor('')
    updateRecipe({ repositoryTheme: slug, theme: '' })
  }

  async function handleRemovePlugin(id) {
    await removePlugin(id)
    setPluginRecency((current) => forgetPluginRecency(current, id))
    updateRecipe({ plugins: recipe.plugins.filter((pluginId) => pluginId !== id) })
    setPlugins(await listPlugins())
  }

  async function handleRemoveTheme(id) {
    setAddingThemeKeyFor('')
    await removeTheme(id)
    setThemeRecency((current) => forgetPluginRecency(current, id))
    if (recipe.theme === id) updateRecipe({ theme: '' })
    setThemes(await listThemes())
  }

  function closePlayground() {
    unlockResolveRef.current?.('closed')
    unlockResolveRef.current = null
    setUnlockPending(false)
    launchAbortRef.current?.abort()
    setShowChecksPanel(false)
    setShowUpdates(false)
    setLaunchedChecks([])
    setLicenseFill([])
    setLicensedPackageIds([])
    setSiteLicensedIds([])
    setPluginUpdates({ state: 'idle' })
    setChecksRun({ state: 'idle' })
    stopPreviewSessionRef.current?.()
    stopPreviewSessionRef.current = null
    launchIdRef.current += 1
    setConfirmingPlaygroundClose(false)
    setShowLicenseManager(false)
    setShowPlayground(false)
    clientRef.current = null
    if (iframeRef.current) iframeRef.current.src = 'about:blank'
    setPlaygroundFrameKey((key) => key + 1)
    setStatus({ running: false, step: 0, message: '' })
    setBarMessage('')
    window.requestAnimationFrame(() => launchButtonRef.current?.focus())
  }

  function requestPlaygroundClose() {
    if (recipe.storage === 'temporary' && status.step > 0) {
      setShowLicenseManager(false)
      setConfirmingPlaygroundClose(true)
      return
    }
    closePlayground()
  }

  async function launch(candidate = recipe) {
    const currentLicenses = licenseStorageRef.current
    if (keysBlockLaunch(candidate, currentLicenses)) return
    const missingPlugins = candidate.plugins.filter((id) => !plugins.some((plugin) => plugin.id === id))
    if (missingPlugins.length) {
      setError(`Import the missing ZIP${missingPlugins.length === 1 ? '' : 's'} first: ${missingPlugins.join(', ')}`)
      return
    }
    if (candidate.theme && !themes.some((theme) => theme.id === candidate.theme)) {
      setError(`Import the missing theme ZIP first: ${candidate.theme}`)
      return
    }

    let launchedRecipe
    try {
      launchedRecipe = resolveCheckPlugins(validateRecipe(candidate))
      const warning = externalSetupMessage(launchedRecipe)
      if (warning && !window.confirm(`${warning}\n\nLaunch this recipe?`)) return
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Review the environment settings before launching.')
      return
    }
    const launchId = launchIdRef.current + 1
    launchIdRef.current = launchId
    setError('')
    setUploadMessage('')
    setLiveUpload({ state: 'idle', message: '' })
    setPluginInstallResults({})
    setConfirmingPlaygroundClose(false)
    setShowPlayground(true)
    setLicenseFill([])
    setShowChecksPanel(false)
    setShowUpdates(false)
    setPluginUpdates({ state: 'idle' })
    setChecksRun({ state: 'idle' })
    setBarMessage('')
    setLaunchedChecks(checksInSetup(launchedRecipe))
    launchedRecipeRef.current = launchedRecipe
    launchAbortRef.current?.abort()
    const launchAbort = new AbortController()
    launchAbortRef.current = launchAbort
    const currentSavedKeyPackages = packagesWithSavedKeys(currentLicenses.records || [])
    let keyPackageIds = launchedRecipe.plugins.filter((id) => currentSavedKeyPackages.has(`plugin:${id}`))
    // Captured before a skip: a skipped unlock leaves these licenses inactive, and the
    // checks wait for them.
    const neededLicenseIds = keyPackageIds
    setLicensedPackageIds(neededLicenseIds)
    setSiteLicensedIds([])
    if (keyPackageIds.length && !isVaultSessionUnlocked()) {
      setStatus({ running: true, step: 0, message: 'Unlock the license vault to fill in saved keys.' })
      // 'unlocked' from the prompt or an unlock in the Licenses manager, 'skip' to start
      // without keys, 'closed' when the Playground closes.
      const answer = await waitForVaultUnlock((resolve) => {
        unlockResolveRef.current = resolve
        setUnlockPending(true)
      })
      unlockResolveRef.current = null
      setUnlockPending(false)
      if (answer === 'closed' || launchId !== launchIdRef.current) return
      if (answer === 'skip') keyPackageIds = []
    }
    setStatus({ running: true, step: 0, message: launchedRecipe.wordpress === 'latest' ? 'Confirming the latest stable WordPress release…' : 'Starting the local WordPress runtime…' })

    let expectedLatestWordPressVersion = ''
    if (launchedRecipe.wordpress === 'latest') {
      try {
        const launchVersionOptions = await fetchWordPressVersionOptions()
        if (launchId !== launchIdRef.current) return
        expectedLatestWordPressVersion = getLatestStableWordPressVersion(launchVersionOptions)
        if (!expectedLatestWordPressVersion) throw new Error('WordPress did not return a latest stable release.')
        setWordPressVersionOptions(launchVersionOptions)
      } catch (caught) {
        if (launchId !== launchIdRef.current) return
        setShowPlayground(false)
        setStatus({ running: false, step: 0, message: '' })
        setError(caught instanceof Error ? `The latest WordPress release could not be confirmed: ${caught.message}` : 'The latest WordPress release could not be confirmed.')
        return
      }
    }

    const runtimeRecipe = expectedLatestWordPressVersion
      ? { ...launchedRecipe, wordpress: expectedLatestWordPressVersion }
      : launchedRecipe
    const siteId = persistedSiteId(runtimeRecipe)
    const scope = createLauncherScope()
    const usesBrowserStorage = launchedRecipe.storage === 'browser'
    const hasPersistedSite = usesBrowserStorage && readPersistedSites().has(siteId)
    const mountDescriptor = {
      device: { type: 'opfs', path: `private-playground-launcher/sites/${siteId}` },
      mountpoint: '/wordpress',
      initialSyncDirection: hasPersistedSite ? 'opfs-to-memfs' : 'memfs-to-opfs',
    }
    setStatus({ running: true, step: 0, message: 'Starting the local WordPress runtime…' })

    try {
      if (usesBrowserStorage) requestPersistentStorage(navigator.storage)
      const client = await startPlaygroundWithin({
        isCurrent: () => launchId === launchIdRef.current,
        milliseconds: PLAYGROUND_READY_TIMEOUT_MS,
        message: 'WordPress Playground did not start within 2 minutes. Check your connection, then launch again.',
        start: async ({ startPlaygroundWeb }, markRunning) => {
          const startedClient = await startPlaygroundWeb({
            iframe: iframeRef.current,
            remoteUrl: PLAYGROUND_REMOTE_URL,
            scope,
            onClientConnected: markRunning,
            blueprint: buildPlaygroundBlueprint(runtimeRecipe, { includeOneTimeSetup: !hasPersistedSite }),
            ...(launchedRecipe.phpExtensionManifestUrl ? {
              extensions: [{ source: { format: 'manifest', manifestUrl: launchedRecipe.phpExtensionManifestUrl } }],
            } : {}),
            ...(hasPersistedSite ? { mounts: [mountDescriptor], shouldInstallWordPress: false } : {}),
          })
          await startedClient.isReady()
          return startedClient
        },
      })
      if (launchId !== launchIdRef.current) return
      const wordpressVersionResponse = await client.run({
        code: `<?php
require '/wordpress/wp-load.php';
global $wp_version;
echo 'PLAYGROUND_WORDPRESS_VERSION:' . $wp_version;
`,
      })
      if (launchId !== launchIdRef.current) return
      const wordpressVersionMarker = 'PLAYGROUND_WORDPRESS_VERSION:'
      const launchedWordPressVersion = (readMarkerLine(wordpressVersionResponse.text, wordpressVersionMarker) ?? '').trim()
      if (!launchedWordPressVersion) throw new Error('The launched WordPress version could not be verified.')
      if (expectedLatestWordPressVersion && launchedWordPressVersion !== expectedLatestWordPressVersion) {
        throw new Error(`Playground started WordPress ${launchedWordPressVersion}, but the latest stable release is ${expectedLatestWordPressVersion}.`)
      }
      if (usesBrowserStorage && !hasPersistedSite) {
        await client.mountOpfs(mountDescriptor)
        if (launchId !== launchIdRef.current) return
        rememberPersistedSite(siteId)
      }
      clientRef.current = client
      await client.mkdir('/wordpress/wp-content/mu-plugins')
      await client.writeFile('/wordpress/wp-content/mu-plugins/techies-preview.php', buildPreviewPlugin(window.location.href, scope))
      if (checksInSetup(launchedRecipe).length) {
        await client.writeFile(CHECKS_PLUGIN_PATH, CHECKS_PLUGIN)
        await client.writeFile(MEASURE_PLUGIN_PATH, MEASURE_PLUGIN)
      }
      if (launchId !== launchIdRef.current) return
      stopPreviewSessionRef.current?.()
      stopPreviewSessionRef.current = hostPreviewSession(scope)
      setStatus({ running: true, step: 1, message: `WordPress ${launchedWordPressVersion} is ready.` })

      const installedPlugins = launchedRecipe.repositoryPlugins.map((slug) => {
        const metadata = repositoryPluginResults.find((plugin) => plugin.slug === slug)
        return {
          id: slug,
          label: metadata?.name || slug,
          version: metadata?.version || '',
        }
      })
      const pluginFolders = new Map()
      for (const [index, id] of launchedRecipe.plugins.entries()) {
        const plugin = await getPlugin(id)
        installedPlugins.push(plugin)
        setStatus({ running: true, step: 1, message: `Installing ${plugin.label} (${index + 1} of ${launchedRecipe.plugins.length})…` })
        const result = await installUploadedPlugin(client, plugin, { isCurrent: () => launchId === launchIdRef.current })
        if (launchId !== launchIdRef.current) return
        setPluginInstallResults((current) => ({ ...current, [id]: result }))
        if (result.folder) pluginFolders.set(id, result.folder)
      }

      if (checksInSetup({ ...launchedRecipe, repositoryPlugins: [] }).length) {
        await client.run({ code: rememberCheckPluginsCode(launchedRecipe) })
        if (launchId !== launchIdRef.current) return
      }

      let installedTheme = launchedRecipe.repositoryTheme ? (() => {
        const metadata = repositoryThemeResults.find((theme) => theme.slug === launchedRecipe.repositoryTheme)
        return { id: launchedRecipe.repositoryTheme, label: metadata?.name || launchedRecipe.repositoryTheme, version: metadata?.version || '' }
      })() : null
      if (launchedRecipe.theme) {
        installedTheme = await getTheme(launchedRecipe.theme)
        const themeFile = new File([installedTheme.file], installedTheme.filename, { type: 'application/zip' })
        setStatus({ running: true, step: 2, message: `Installing and activating ${installedTheme.label}…` })
        await installTheme(client, {
          themeData: themeFile,
          options: { activate: true, targetFolderName: launchedRecipe.theme },
          ifAlreadyInstalled: 'overwrite',
        })
        if (launchId !== launchIdRef.current) return
        const activeThemeResponse = await client.run({
          code: `<?php
require '/wordpress/wp-load.php';
echo 'PLAYGROUND_ACTIVE_THEME:' . get_option('stylesheet');
`,
        })
        if (launchId !== launchIdRef.current) return
        const activeThemeMarker = 'PLAYGROUND_ACTIVE_THEME:'
        const activeThemeId = (readMarkerLine(activeThemeResponse.text, activeThemeMarker) ?? '').trim()
        if (activeThemeId !== launchedRecipe.theme) throw new Error(`${installedTheme.label} was installed but could not be activated.`)
      } else {
        setStatus({ running: true, step: 2, message: 'Selected packages are installed.' })
      }

      let licenseResults = []
      if (keyPackageIds.length) {
        setStatus({ running: true, step: 2, message: 'Filling in saved license keys…' })
        licenseResults = await fillSavedLicenseKeys({
          client,
          getVaultKey: getVaultSessionKey,
          readKeys: readLicenseKeysForPackages,
          packages: keyPackageIds.map((id) => ({ id, vaultId: `plugin:${id}`, label: installedPlugins.find((plugin) => plugin.id === id)?.label || id })),
          folders: pluginFolders,
          signal: launchAbort.signal,
        })
        if (launchId !== launchIdRef.current) return
        setLicenseFill(licenseResults)
      }

      // A premium plugin without a saved key needs its licence before the checks too, and a
      // licence already active in the site counts without a fill.
      let checksLicenseIds = neededLicenseIds
      let siteActiveIds = []
      if (checksInSetup(launchedRecipe).length) {
        const licenses = await readFreemiusLicenses({ client, signal: launchAbort.signal })
        if (launchId !== launchIdRef.current) return
        checksLicenseIds = licensesNeeded(neededLicenseIds, licenses, pluginFolders)
        siteActiveIds = activeInSite(licenses, pluginFolders)
        setLicensedPackageIds(checksLicenseIds)
        setSiteLicensedIds(siteActiveIds)
      }

      // After the licenses, so premium plugins can reach their own update servers. A failed
      // update never fails the launch: the bar shows it instead.
      if (launchedRecipe.networking) {
        setStatus({ running: true, step: 3, message: 'Updating plugins and themes…' })
        setPluginUpdates({ state: 'running' })
        try {
          const result = await runPluginUpdates(client)
          if (launchId !== launchIdRef.current) return
          setPluginUpdates({ state: 'done', result, time: new Date() })
        } catch (caught) {
          if (launchId !== launchIdRef.current) return
          setPluginUpdates({ state: 'error', message: caught instanceof Error ? caught.message : 'The updates failed.', time: new Date() })
        }
      } else {
        setPluginUpdates({ state: 'skipped' })
      }

      setStatus({ running: true, step: 4, message: `Ready on WordPress ${launchedWordPressVersion}. Activate licenses inside WordPress when needed.` })
      await client.goTo(launchedRecipe.landingPage)
      if (launchId !== launchIdRef.current) return
      const historyRecipe = launchedRecipe.wordpress === 'latest'
        ? { ...launchedRecipe, wordpress: launchedWordPressVersion }
        : launchedRecipe
      saveSpinupHistory((current) => appendSpinup(current, { recipe: historyRecipe, plugins: installedPlugins, theme: installedTheme }))
      if (checksInSetup(launchedRecipe).length) {
        watchPages(client)
        if (checksGate(checksLicenseIds, licenseResults, siteActiveIds).ready) runChecks(client, { auto: true })
      }
    } catch (caught) {
      if (launchId !== launchIdRef.current) return
      stopPreviewSessionRef.current?.()
      stopPreviewSessionRef.current = null
      clientRef.current = null
      if (iframeRef.current) iframeRef.current.src = 'about:blank'
      setPlaygroundFrameKey((key) => key + 1)
      setShowPlayground(false)
      setError(caught instanceof Error ? caught.message : 'Playground failed to start.')
      setStatus((current) => ({ ...current, running: false }))
    }
  }
  launchRef.current = launch

  async function exportSiteSnapshot() {
    if (!clientRef.current) return
    setSnapshotExporting(true)
    setBarMessage('Preparing a browser-local site snapshot.')
    try {
      const archive = await zipWpContent(clientRef.current)
      const blob = new Blob([archive], { type: 'application/zip' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${normalizePluginId(recipe.name) || 'playground'}-wp-content.zip`
      anchor.click()
      URL.revokeObjectURL(url)
      setBarMessage('The wp-content snapshot was downloaded.')
    } catch (caught) {
      setBarMessage(caught instanceof Error ? caught.message : 'The site snapshot could not be exported.')
    } finally {
      setSnapshotExporting(false)
    }
  }

  return (
    <div className="isolate min-h-dvh bg-[#f7f8f6] text-neutral-950">
      {isDraggingPackages && (
        <div className="upload-box fixed inset-0 z-[1000] grid place-items-center bg-neutral-950/40 p-6 backdrop-blur-sm">
          <div className="pointer-events-none grid w-full max-w-xl justify-items-center gap-3 rounded-2xl border-2 border-dashed border-teal-600 bg-white p-10 text-center shadow-xl" role="status">
            <ArrowUpTrayIcon className="size-10 text-teal-700" aria-hidden="true" />
            <h2 className="text-2xl font-semibold">Drop plugin & theme ZIPs anywhere</h2>
            <p className="text-neutral-600">Drop as many as you need. We’ll put each package in the right place, privately in this browser.</p>
          </div>
        </div>
      )}
      {uploadMessage && !showPlayground && (
        <div role="status" className="fixed bottom-5 left-5 right-5 z-[1001] mx-auto flex max-w-xl items-start gap-4 rounded-xl border border-teal-200 bg-white p-4 shadow-lg">
          <p className="min-w-0 flex-1 break-words">{uploadMessage}</p>
          <button type="button" onClick={() => setUploadMessage('')} aria-label="Dismiss upload status"><XMarkIcon className="size-5" /></button>
        </div>
      )}
      <AppHeader onImportRecipe={handleRecipeImport} />
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10 lg:px-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[13fr_7fr] lg:items-start">
          <div className="min-w-0">
            <div>
              <p className="font-mono text-base/7 tracking-wide text-teal-700 sm:text-sm/6">PRIVATE, IN-BROWSER PLAYGROUND</p>
              <h1 className="max-w-[24ch] text-4xl font-semibold tracking-tight text-balance hyphens-auto [overflow-wrap:anywhere] sm:text-5xl">Test premium WordPress tools with ease</h1>
              <p className="max-w-[48ch] text-pretty text-lg text-neutral-600">
                Test your premium plugins and themes on the official WordPress Playground stack. Everything runs privately in your browser, with your packages and licenses kept under your control.
              </p>
            </div>

            <form className="grid grid-cols-1 gap-8 pt-10" onSubmit={(event) => { event.preventDefault(); launch() }}>
              <section aria-labelledby="environment-heading" className="border-t border-neutral-950/10 pt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 id="environment-heading" className="text-xl font-semibold text-balance">1. Environment</h2>
                  <p className="font-mono text-base/7 text-neutral-500 sm:text-sm/6">EPHEMERAL + SQLITE</p>
                </div>
                <div className="@container pt-5">
                  <div className="grid gap-4 @md:grid-cols-2 @md:items-start">
                    <Select
                      id="wordpress-version"
                      label="WordPress"
                      value={recipe.wordpress}
                      onChange={(event) => updateRecipe({ wordpress: event.target.value })}
                    >
                      <optgroup label="Stable releases">
                        {visibleWordPressVersionOptions.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Development builds">
                        <option value="beta">Beta / release candidate</option>
                        <option value="nightly">Nightly</option>
                      </optgroup>
                    </Select>
                    <Select id="php-version" label="PHP" value={recipe.php} onChange={(event) => updateRecipe({ php: event.target.value })}>
                      {['8.5', '8.4', '8.3', '8.2', '8.1', '8.0', '7.4'].map((version) => <option key={version} value={version}>{version}</option>)}
                    </Select>
                    <div className="flex justify-start text-base/7 @md:col-span-2 sm:text-sm/6">
                      <Checkbox
                        id="storage-mode"
                        checked={recipe.storage === 'browser'}
                        onChange={(event) => updateRecipe({ storage: event.target.checked ? 'browser' : 'temporary' })}
                        label="Save playground in browser"
                        description="Resume this site after closing or refreshing the page."
                      />
                    </div>
                  </div>
                </div>
                <details open={Boolean(recipe.wxrUrl || recipe.phpExtensionManifestUrl)} className="group @container mt-5 rounded-xl bg-white ring-1 ring-neutral-950/10 open:shadow-sm">
                  <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 text-base/7 font-medium text-neutral-900 outline-none marker:hidden hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 @lg:grid-cols-[minmax(0,1fr)_auto_auto] sm:text-sm/6 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 hyphens-auto [overflow-wrap:anywhere]">Advanced settings</span>
                    <span className="col-span-full row-start-2 min-w-0 font-normal text-neutral-500 [overflow-wrap:anywhere] @lg:col-span-1 @lg:col-start-2 @lg:row-start-1">Site, storage, debugging, and imports</span>
                    <ChevronDownIcon className="col-start-2 row-start-1 size-4 shrink-0 fill-neutral-500 transition-transform duration-200 group-open:rotate-180 @lg:col-start-3" />
                  </summary>
                  <div className="grid grid-cols-1 gap-6 border-t border-neutral-950/10 p-4">
                    <fieldset className="grid min-w-0 grid-cols-1 gap-4">
                      <legend className="text-base/7 font-semibold text-neutral-950 sm:text-sm/6">Site setup</legend>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Select id="site-language" label="Language" value={recipe.language} onChange={(event) => updateRecipe({ language: event.target.value })}>
                          <option value="en_US">English (United States)</option>
                          <option value="nl_NL">Nederlands</option>
                          <option value="de_DE">Deutsch</option>
                          <option value="fr_FR">Français</option>
                          <option value="es_ES">Español</option>
                          <option value="it_IT">Italiano</option>
                        </Select>
                        <Select id="landing-page" label="Open after launch" value={recipe.landingPage} onChange={(event) => updateRecipe({ landingPage: event.target.value })}>
                          <option value="/wp-admin/">Dashboard</option>
                          <option value="/wp-admin/plugins.php">Plugins</option>
                          <option value="/wp-admin/themes.php">Themes</option>
                          <option value="/wp-admin/site-editor.php">Site Editor</option>
                          <option value="/">Site front page</option>
                        </Select>
                        <TextField id="site-title" label="Site title" value={recipe.siteTitle} onChange={(event) => updateRecipe({ siteTitle: event.target.value })} />
                        <TextField id="site-tagline" label="Tagline" value={recipe.tagline} onChange={(event) => updateRecipe({ tagline: event.target.value })} placeholder="Optional" />
                        <Select id="permalink-structure" label="Permalinks" value={recipe.permalinkStructure} onChange={(event) => updateRecipe({ permalinkStructure: event.target.value })}>
                          <option value="/%postname%/">Post name</option>
                          <option value="/%year%/%monthnum%/%postname%/">Month and name</option>
                          <option value="">Plain</option>
                        </Select>
                      </div>
                    </fieldset>

                    <fieldset className="grid min-w-0 grid-cols-1 gap-3 border-t border-neutral-950/10 pt-5 text-base/7 sm:text-sm/6">
                      <legend className="mb-1 text-base/7 font-semibold text-neutral-950 sm:text-sm/6">Runtime features</legend>
                      <Checkbox
                        id="networking"
                        checked={recipe.networking}
                        onChange={(event) => updateRecipe({ networking: event.target.checked })}
                        label="Allow outbound networking"
                        description="Usually required when a plugin or theme contacts its license server."
                      />
                      <Checkbox id="multisite" checked={recipe.multisite} onChange={(event) => updateRecipe({ multisite: event.target.checked })} label="Enable Multisite" description="Configured when a new site is created." />
                      <Checkbox id="intl" checked={recipe.intl} onChange={(event) => updateRecipe({ intl: event.target.checked })} label="Enable PHP Intl" description="Adds locale-aware PHP formatting support." />
                      <Checkbox id="wp-cli" checked={recipe.wpCli} onChange={(event) => updateRecipe({ wpCli: event.target.checked })} label="Load WP-CLI" description="Makes WP-CLI available to Playground automation." />
                      <Checkbox id="wp-debug" checked={recipe.debug} onChange={(event) => updateRecipe({ debug: event.target.checked })} label="WordPress debug mode" description="Displays PHP and WordPress development errors." />
                      <div className="grid grid-cols-1 gap-3 pl-7">
                        <Checkbox id="wp-debug-log" checked={recipe.debugLog} onChange={(event) => updateRecipe({ debugLog: event.target.checked })} label="Write debug.log" description="Only active while debug mode is enabled." />
                        <Checkbox id="script-debug" checked={recipe.scriptDebug} onChange={(event) => updateRecipe({ scriptDebug: event.target.checked })} label="Use development scripts" description="Loads unminified WordPress CSS and JavaScript where available." />
                      </div>
                    </fieldset>

                    <fieldset className="grid min-w-0 grid-cols-1 gap-4 border-t border-amber-900/15 bg-amber-50/60 p-4">
                      <legend className="px-1 text-base/7 font-semibold text-amber-950 sm:text-sm/6">External setup</legend>
                      <p className="max-w-[70ch] text-pretty text-base/7 text-amber-900 sm:text-sm/6">These URLs download content or code into Playground. Use only public sources you trust. Do not include passwords, tokens or signatures. Recognized credential parameters are rejected; invalid drafts are not saved.</p>
                      <TextField id="wxr-url" type="url" label="WXR content URL" value={recipe.wxrUrl} onChange={(event) => updateRecipe({ wxrUrl: event.target.value })} placeholder="https://example.com/content.xml" description="Imported once when a new site is created. Requires networking." />
                      <TextField id="php-extension-manifest" type="url" label="PHP extension manifest" value={recipe.phpExtensionManifestUrl} onChange={(event) => updateRecipe({ phpExtensionManifestUrl: event.target.value })} placeholder="https://example.com/manifest.json" description="Advanced PHP-Wasm extension loaded before WordPress starts." />
                    </fieldset>
                  </div>
                </details>
              </section>

              <section aria-labelledby="plugins-heading" className="border-t border-neutral-950/10 pt-6">
                <div>
                  <h2 id="plugins-heading" className="text-xl font-semibold text-balance">2. Choose a setup</h2>
                  <p className="max-w-[56ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Start with a saved recipe, restore a past spin-up, or search uploaded and WordPress.org packages together.</p>
                </div>

                <div role="tablist" aria-label="Setup source" className="flex max-w-full gap-1 overflow-x-auto border-b border-neutral-950/10 pt-5">
                  <button
                    ref={selectionMode === 'recipes' ? activeSetupTabRef : undefined}
                    type="button"
                    role="tab"
                    aria-selected={selectionMode === 'recipes'}
                    onClick={() => setSelectionMode('recipes')}
                    className={`shrink-0 rounded-t-lg px-3 py-2 text-sm/5 font-medium focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 ${selectionMode === 'recipes' ? 'bg-neutral-200/70 text-neutral-950' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
                  >
                    Saved recipes{savedRecipeStorage.error ? '' : ` (${savedRecipes.length})`}
                  </button>
                  <button
                    ref={selectionMode === 'plugins' ? activeSetupTabRef : undefined}
                    type="button"
                    role="tab"
                    aria-selected={selectionMode === 'plugins'}
                    onClick={() => setSelectionMode('plugins')}
                    className={`shrink-0 rounded-t-lg px-3 py-2 text-sm/5 font-medium focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 ${selectionMode === 'plugins' ? 'bg-neutral-200/70 text-neutral-950' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
                  >
                    Choose plugins ({selectedCount} selected)
                  </button>
                  <button
                    ref={selectionMode === 'themes' ? activeSetupTabRef : undefined}
                    type="button"
                    role="tab"
                    aria-selected={selectionMode === 'themes'}
                    onClick={() => setSelectionMode('themes')}
                    className={`shrink-0 rounded-t-lg px-3 py-2 text-sm/5 font-medium focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 ${selectionMode === 'themes' ? 'bg-neutral-200/70 text-neutral-950' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
                  >
                    Choose themes ({recipe.theme || recipe.repositoryTheme ? 1 : 0} selected)
                  </button>
                  <button
                    ref={selectionMode === 'history' ? activeSetupTabRef : undefined}
                    type="button"
                    role="tab"
                    aria-selected={selectionMode === 'history'}
                    onClick={() => setSelectionMode('history')}
                    className={`shrink-0 rounded-t-lg px-3 py-2 text-sm/5 font-medium focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 ${selectionMode === 'history' ? 'bg-neutral-200/70 text-neutral-950' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
                  >
                    Past spin-ups{historyUnreadable ? '' : ` (${spinupHistory.length})`}
                  </button>
                </div>

                <div role="status" className="grid gap-1 [padding-block-start:--spacing(3)] text-pretty text-base/7 text-amber-700 empty:hidden sm:text-sm/6">
                  {savedRecipeStorage.error && <p>{savedRecipeStorage.error}</p>}
                  {historyStorage.error && <p>{historyStorage.error}</p>}
                  {licenseRecordsError && (
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-red-700">
                      <span>{licenseRecordsError}</span>
                      <button
                        ref={retryLicenseButtonRef}
                        type="button"
                        aria-disabled={licenseStorage.loading}
                        onClick={() => { if (!licenseStorage.loading) refreshLicenseRecords({ retry: true }) }}
                        className="inline-flex shrink-0 items-center rounded-lg bg-white px-2.5 py-1 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 any-pointer-coarse:min-h-11 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                      >
                        {licenseStorage.loading ? 'Retrying…' : 'Try again'}
                      </button>
                    </p>
                  )}
                </div>

                {selectionMode === 'recipes' ? (
                  <div className="pt-5">
                    {savedRecipeStorage.error ? null : savedRecipes.length ? (
                      <div className="rounded-[min(1vw,var(--radius-xl))] bg-white p-4 ring-1 ring-neutral-950/8">
                        {savedRecipes.map((record) => (
                          <SavedRecipeRow
                            key={record.id}
                            record={record}
                            active={activeSavedId === record.id}
                            editing={editingSavedId === record.id}
                            missingCount={record.recipe.plugins.filter((id) => !plugins.some((plugin) => plugin.id === id)).length + (record.recipe.theme && !themes.some((theme) => theme.id === record.recipe.theme) ? 1 : 0)}
                            keyCounts={keyCountsFor(record.recipe)}
                            starting={status.running || keysBlockLaunch(record.recipe)}
                            onChoose={chooseSavedRecipe}
                            onStart={startSavedRecipe}
                            onEdit={editSavedRecipe}
                            onRemove={removeSavedRecipe}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5">
                        <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">No saved recipes yet.</p>
                        <p className="max-w-[56ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Choose plugins, name the setup, then save it for one-click reuse.</p>
                        <button
                          type="button"
                          onClick={() => setSelectionMode('plugins')}
                          className="relative inline-flex items-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                        >
                          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                          <FolderOpenIcon className="size-4 shrink-0 fill-neutral-500" />
                          Choose plugins
                        </button>
                      </div>
                    )}
                  </div>
                ) : selectionMode === 'history' ? (
                  <div className="pt-5">
                    {historyUnreadable && !spinupHistory.length ? null : spinupHistory.length ? (
                      <div className="grid gap-1 rounded-[min(1vw,var(--radius-xl))] bg-white p-2 ring-1 ring-neutral-950/8">
                        {spinupHistory.map((record) => (
                          <SpinupHistoryRow
                            key={record.id}
                            record={record}
                            active={activeSpinupId === record.id}
                            missingCount={record.recipe.plugins.filter((id) => !plugins.some((plugin) => plugin.id === id)).length + (record.recipe.theme && !themes.some((theme) => theme.id === record.recipe.theme) ? 1 : 0)}
                            persistenceLabel={spinupPersistenceLabel(record, readPersistedSites())}
                            onChoose={chooseSpinup}
                            onRemove={removeSpinup}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5">
                        <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">No past spin-ups yet.</p>
                        <p className="max-w-[56ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Successful launches appear here. Browser-saved rows can resume the site; temporary rows only restore the setup. The latest 30 records stay in this browser.</p>
                      </div>
                    )}
                  </div>
                ) : selectionMode === 'themes' ? (
                  <div className="pt-5">
                    <div className="grid gap-4">
                      <p className="max-w-[62ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Choose one uploaded premium theme or search the official WordPress.org directory. Uploaded packages always appear first.</p>
                      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
                        <div className="relative min-w-0 flex-1">
                          <label htmlFor="theme-search" className="sr-only">Search uploaded and WordPress.org themes</label>
                          <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 shrink-0 -translate-y-1/2 fill-neutral-400" />
                          <input
                            id="theme-search"
                            name="theme-search"
                            type="search"
                            value={themeSearch}
                            onChange={(event) => setThemeSearch(event.target.value)}
                            placeholder="Search uploaded and WordPress.org themes"
                            autoComplete="off"
                            className="w-full rounded-lg bg-white py-2.5 pr-3 pl-9 text-base/7 text-neutral-900 ring-1 ring-neutral-950/10 outline-none placeholder:text-neutral-500 focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => themeZipInputRef.current?.click()}
                          className="relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                        >
                          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                          <PlusIcon className="size-4 shrink-0 fill-neutral-500" />
                          Add theme ZIPs
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 pt-5">
                      <section aria-labelledby="uploaded-themes-heading" className="grid grid-cols-1 gap-2">
                        <h3 id="uploaded-themes-heading" className="font-mono text-base/7 tracking-wide text-neutral-500 sm:text-sm/6">UPLOADED THEMES</h3>
                        <div className="rounded-[min(1vw,var(--radius-xl))] bg-white p-4 ring-1 ring-neutral-950/8">
                        <div className="border-b border-neutral-950/8 pb-4 text-base/7 sm:text-sm/6">
                          <Radio
                            id="theme-default"
                            name="premium-theme"
                            checked={!recipe.theme && !recipe.repositoryTheme}
                            onChange={() => chooseTheme('')}
                            label="WordPress default theme"
                            description="Do not install or activate another theme"
                          />
                        </div>
                        {visibleThemes.length ? (
                          visibleThemes.map((theme) => (
                            <ThemeRow
                              key={theme.id}
                              theme={theme}
                              selected={recipe.theme === theme.id}
                              keysLoaded={licenseRecords !== null}
                              keySaved={savedKeyPackages.has(`theme:${theme.id}`)}
                              keyRecords={(licenseRecords || []).filter((record) => record.pluginId === `theme:${theme.id}`)}
                              addingKey={addingThemeKeyFor === theme.id}
                              onAddKey={setAddingThemeKeyFor}
                              onCancelKey={() => {
                                setAddingThemeKeyFor('')
                                window.requestAnimationFrame(() => {
                                  if (!document.getElementById('license-manager-title')) document.getElementById(`add-theme-key-button-${theme.id}`)?.focus()
                                })
                              }}
                              onKeySaved={() => { setAddingThemeKeyFor(''); refreshLicenseRecords() }}
                              onKeysChanged={refreshLicenseRecords}
                              onManageKeys={(event) => { licenseManagerAnchorRef.current = event.currentTarget; setShowLicenseManager(true) }}
                              onSelect={chooseTheme}
                              onReplace={replaceThemeZip}
                              onRemove={handleRemoveTheme}
                            />
                          ))
                        ) : themes.length ? (
                          <div className="pt-4">
                            <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">No uploaded themes match your search.</p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => themeZipInputRef.current?.click()}
                            className="relative grid w-full place-items-center gap-2 px-5 py-8 text-base/7 text-neutral-600 [overflow-wrap:anywhere] hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 sm:text-sm/6"
                          >
                            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                            <PlusIcon className="size-4 shrink-0 fill-current" />
                            Upload a premium theme ZIP
                          </button>
                        )}
                        </div>
                      </section>

                      {(themeSearch.trim().length >= 2 || recipe.repositoryTheme) && (
                        <section aria-labelledby="directory-themes-heading" className="grid gap-2" aria-live="polite" aria-busy={repositoryThemeSearchState.loading}>
                          <h3 id="directory-themes-heading" className="font-mono text-base/7 tracking-wide text-neutral-500 sm:text-sm/6">WORDPRESS.ORG THEMES</h3>
                          {repositoryThemeSearchState.loading ? (
                            <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5 text-base/7 text-neutral-600 sm:text-sm/6">Searching WordPress.org…</div>
                          ) : visibleRepositoryThemes.length ? (
                            <div className="rounded-[min(1vw,var(--radius-xl))] bg-white p-4 ring-1 ring-neutral-950/8">
                              {visibleRepositoryThemes.map((theme) => (
                                <RepositoryThemeRow
                                  key={theme.slug}
                                  theme={theme}
                                  selected={recipe.repositoryTheme === theme.slug}
                                  onSelect={chooseRepositoryTheme}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5">
                              <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">{repositoryThemeSearchState.message || 'No WordPress.org themes matched your search.'}</p>
                            </div>
                          )}
                        </section>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="pt-5">
                    <div className="grid gap-4">
                      <p className="max-w-[62ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Browse featured WordPress.org plugins, or search your uploaded premium plugins and the official directory together. Uploaded matches appear first when searching.</p>
                      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
                        <div className="relative min-w-0 flex-1">
                          <label htmlFor="plugin-search" className="sr-only">Search uploaded and WordPress.org plugins</label>
                          <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 shrink-0 -translate-y-1/2 fill-neutral-400" />
                          <input
                            id="plugin-search"
                            name="plugin-search"
                            type="search"
                            value={pluginSearch}
                            onChange={(event) => setPluginSearch(event.target.value)}
                            placeholder="Search uploaded and WordPress.org plugins"
                            autoComplete="off"
                            className="w-full rounded-lg bg-white py-2.5 pr-3 pl-9 text-base/7 text-neutral-900 ring-1 ring-neutral-950/10 outline-none placeholder:text-neutral-500 focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => zipInputRef.current?.click()}
                          className="relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                        >
                          <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                          <PlusIcon className="size-4 shrink-0 fill-neutral-500" />
                          Add ZIPs
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-5 pt-5">
                      {!pluginSearch.trim() && (
                        <section aria-labelledby="featured-plugins-heading" className="@container grid gap-2" aria-live="polite" aria-busy={featuredPluginState.loading}>
                          <h3 id="featured-plugins-heading" className="font-mono text-base/7 tracking-wide text-neutral-500 sm:text-sm/6">FEATURED ON WORDPRESS.ORG</h3>
                          {featuredPluginState.loading ? (
                            <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5 text-base/7 text-neutral-600 sm:text-sm/6">Loading featured plugins…</div>
                          ) : featuredPlugins.length ? (
                            <div className="grid grid-cols-1 gap-3 @[15rem]:grid-cols-2 lg:grid-cols-4">
                              {featuredPlugins.map((plugin) => (
                                <FeaturedPluginCard
                                  key={plugin.slug}
                                  plugin={plugin}
                                  selected={recipe.repositoryPlugins.includes(plugin.slug)}
                                  onToggle={toggleRepositoryPlugin}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5">
                              <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">{featuredPluginState.message}</p>
                            </div>
                          )}
                        </section>
                      )}

                      <section aria-labelledby="uploaded-plugins-heading" className="grid gap-2">
                        <h3 id="uploaded-plugins-heading" className="font-mono text-base/7 tracking-wide text-neutral-500 sm:text-sm/6">UPLOADED PLUGINS</h3>
                        {visiblePlugins.length ? (
                          <div className="grid gap-3">
                            {visiblePlugins.map((plugin) => (
                              <PluginRow
                                key={plugin.id}
                                plugin={plugin}
                                selected={recipe.plugins.includes(plugin.id)}
                                installResult={pluginInstallResults[plugin.id]}
                                keysLoaded={licenseRecords !== null}
                                keySaved={savedKeyPackages.has(`plugin:${plugin.id}`)}
                                addingKey={addingKeyFor === plugin.id}
                                onToggle={togglePlugin}
                                onReplace={replacePluginZip}
                                onRemove={handleRemovePlugin}
                                onAddKey={setAddingKeyFor}
                                onKeysChanged={refreshLicenseRecords}
                                onCancelKey={() => {
                                  setAddingKeyFor('')
                                  window.requestAnimationFrame(() => {
                                    if (!document.getElementById('license-manager-title')) document.getElementById(`add-key-button-${plugin.id}`)?.focus()
                                  })
                                }}
                                onKeySaved={() => {
                                  setAddingKeyFor('')
                                  refreshLicenseRecords()
                                  window.requestAnimationFrame(() => {
                                    if (!document.getElementById('license-manager-title')) document.getElementById(`plugin-${plugin.id}`)?.focus()
                                  })
                                }}
                              />
                            ))}
                          </div>
                        ) : plugins.length ? (
                          <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5">
                            <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">No uploaded plugins match your search.</p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => zipInputRef.current?.click()}
                            className="relative grid w-full place-items-center gap-2 rounded-[min(1vw,var(--radius-xl))] border border-dashed border-neutral-950/20 bg-white/60 px-5 py-10 text-base/7 text-neutral-600 hover:border-teal-700 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 sm:text-sm/6"
                          >
                            <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                            <PlusIcon className="size-4 shrink-0 fill-current" />
                            Upload premium plugin ZIPs
                          </button>
                        )}
                      </section>

                      {(pluginSearch.trim().length >= 2 || visibleRepositoryPlugins.length > 0) ? (
                        <section aria-labelledby="directory-plugins-heading" className="grid gap-2" aria-live="polite" aria-busy={repositoryPluginSearchState.loading}>
                          <h3 id="directory-plugins-heading" className="font-mono text-base/7 tracking-wide text-neutral-500 sm:text-sm/6">{pluginSearch.trim() ? 'WORDPRESS.ORG PLUGINS' : 'SELECTED WORDPRESS.ORG PLUGINS'}</h3>
                          {repositoryPluginSearchState.loading && (
                            <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5 text-base/7 text-neutral-600 sm:text-sm/6">Searching WordPress.org…</div>
                          )}
                          {visibleRepositoryPlugins.length ? (
                            <div className="grid gap-3">
                              {visibleRepositoryPlugins.map((plugin) => (
                                <RepositoryPluginRow
                                  key={plugin.slug}
                                  plugin={plugin}
                                  selected={recipe.repositoryPlugins.includes(plugin.slug)}
                                  onToggle={toggleRepositoryPlugin}
                                />
                              ))}
                            </div>
                          ) : !repositoryPluginSearchState.loading && (
                            <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5">
                              <p className="text-pretty text-base/7 font-medium text-neutral-900 sm:text-sm/6">{repositoryPluginSearchState.message || 'No WordPress.org plugins matched your search.'}</p>
                            </div>
                          )}
                        </section>
                      ) : pluginSearch.trim() && (
                        <div className="rounded-[min(1vw,var(--radius-xl))] bg-neutral-100 p-5 text-base/7 text-neutral-600 sm:text-sm/6">Type at least 2 characters to search WordPress.org.</div>
                      )}
                    </div>
                  </div>
                )}

                <input ref={zipInputRef} type="file" name="plugin-zips" accept="application/zip,.zip" multiple className="hidden" onChange={handleZipImport} />
                <input ref={replacementZipInputRef} type="file" name="replacement-plugin-zip" accept="application/zip,.zip" className="hidden" onChange={handleReplacementZip} />
                <input ref={themeZipInputRef} type="file" name="theme-zips" accept="application/zip,.zip" multiple className="hidden" onChange={handleZipImport} />
                <input ref={replacementThemeZipInputRef} type="file" name="replacement-theme-zip" accept="application/zip,.zip" className="hidden" onChange={handleReplacementThemeZip} />
              </section>

              <section aria-labelledby="checks-heading" className="border-t border-neutral-950/10 pt-6">
                <div>
                  <h2 id="checks-heading" className="text-xl font-semibold text-balance">3. Checks</h2>
                  <p className="max-w-[56ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">A check shows up when its plugin is in this setup. Free or paid version both count.</p>
                </div>
                <div className="grid gap-3 pt-5">
                  {CHECKS.map((check) => {
                    const inSetup = activeChecks.includes(check)
                    return (
                      <div key={check.id} className={`flex min-w-0 flex-wrap items-center gap-3 rounded-xl p-3 ring-1 ${inSetup ? 'bg-teal-50 text-teal-950 ring-teal-700/30' : 'bg-white text-neutral-950 ring-neutral-950/8'}`}>
                        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-neutral-100 ring-1 ring-neutral-950/8" aria-hidden="true">
                          <ChartBarIcon className="size-5 fill-neutral-400" />
                        </span>
                        <div className="min-w-0 flex-1 basis-40 text-base/7 sm:text-sm/6">
                          <p className="font-medium text-neutral-950">{check.name}</p>
                          <p className="text-neutral-600">{check.summary}</p>
                        </div>
                        {inSetup ? (
                          <button
                            type="button"
                            aria-label={`Turn off ${check.name}`}
                            onClick={() => updateRecipe(removeCheckFromSetup(recipe, check.id))}
                            className="inline-flex min-w-0 max-w-full min-h-7 items-center gap-1 rounded-lg bg-white px-3 py-1 text-sm/5 font-medium text-teal-800 ring-1 ring-teal-700/20 any-pointer-coarse:min-h-11 hover:bg-teal-50 active:bg-teal-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                          >
                            <XMarkIcon className="size-3.5 shrink-0 fill-teal-700" />
                            Turn off
                          </button>
                        ) : (
                          <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                            <span className="text-sm/5 text-neutral-500">Not in this setup</span>
                            <button
                              type="button"
                              onClick={() => addCheck(check)}
                              className="relative inline-flex max-w-full items-center gap-1 rounded-lg bg-white py-1 pr-2.5 pl-1.5 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                            >
                              <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                              <PlusIcon className="size-4 shrink-0 fill-neutral-500" />
                              Add {check.name}
                            </button>
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>

              <section aria-labelledby="recipe-heading" className="border-t border-neutral-950/10 pt-6">
                <div className="grid grid-cols-1 gap-2">
                  <label htmlFor="recipe-name" id="recipe-heading" className="text-xl font-semibold">4. Name and save</label>
                  {editingSavedId && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-teal-50 px-3 py-2 text-base/7 text-teal-900 ring-1 ring-teal-700/15 sm:text-sm/6">
                      <span>Editing saved recipe. Updating also applies a renamed recipe without leaving the old copy behind.</span>
                      <button
                        type="button"
                        onClick={stopEditingRecipe}
                        className="relative shrink-0 rounded-md px-2 py-1 font-medium hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                      >
                        <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                        Stop editing
                      </button>
                    </div>
                  )}
                  <input
                    id="recipe-name"
                    name="recipe-name"
                    type="text"
                    value={recipe.name}
                    onChange={(event) => updateRecipe({ name: event.target.value })}
                    className="min-w-0 w-full rounded-lg bg-white px-3 py-2.5 text-base/7 text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6"
                  />
                  <p className="max-w-[56ch] text-pretty text-base/7 text-neutral-600 sm:text-sm/6">Save it in this browser for one-click reuse, or export safe JSON for Codex to adjust.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-5">
                  <button
                    ref={launchButtonRef}
                    type="submit"
                    disabled={status.running || keysBlockLaunch(recipe)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 py-2.5 pr-4 pl-2.5 text-sm/5 font-medium text-white ring-1 ring-teal-700 hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <PlayIcon className="size-4 shrink-0 fill-white" />
                    Launch {selectedPackageCount ? selectedPackageLabel : 'WordPress'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveRecipe}
                    className="relative inline-flex items-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                  >
                    <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                    <BookmarkIcon className="size-4 shrink-0 fill-neutral-500" />
                    {editingSavedId ? 'Update recipe' : 'Save recipe'}
                  </button>
                  <button
                    type="button"
                    onClick={handleRecipeExport}
                    className="relative inline-flex items-center gap-1.5 rounded-lg bg-white py-2 pr-3 pl-2 text-sm/5 font-medium text-neutral-800 ring-1 ring-neutral-950/10 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                  >
                    <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2" aria-hidden="true" />
                    <ArrowDownTrayIcon className="size-4 shrink-0 fill-neutral-500" />
                    Export recipe
                  </button>
                </div>
              </section>
            </form>
          </div>

          <LaunchSummary
            recipe={recipe}
            selectedPackageLabel={selectedPackageLabel}
            selectedPluginLabels={selectedPluginLabels}
            keyCounts={keyCountsFor(recipe)}
            checks={activeChecks}
            status={status}
            launchReady={!keysBlockLaunch(recipe)}
            error={error}
            licenseError={licenseRecordsError && recipe.plugins.length > 0 ? 'Launch paused: saved license keys could not be read.' : ''}
            onLaunch={() => launch()}
          />
        </div>
      </main>

      <section className={showPlayground ? 'fixed inset-0 z-50 grid bg-white' : 'hidden'} aria-label="WordPress Playground">
        <div className="@container grid min-h-0 grid-rows-[minmax(2rem,auto)_1fr] overflow-hidden bg-white">
          {/* Only the normal bar tightens below 384 px; below 20 rem (such as 320 px with 200% text)
              the bar wraps so Close and the close confirmation stay on screen and tappable. */}
          <div className={`relative z-20 flex min-w-0 items-center gap-1.5 bg-[#1d2327] px-2 text-white max-sm:gap-2.5 ${confirmingPlaygroundClose ? '' : 'max-xs:gap-1'} ${liveUpload.state === 'failed' || liveUpload.state === 'partial' ? 'flex-wrap' : ''} @max-[20rem]:flex-wrap @max-[20rem]:py-1 ${confirmingPlaygroundClose ? '' : '@max-[20rem]:gap-x-1 @max-[20rem]:gap-y-2'}`}>
            {confirmingPlaygroundClose ? (
              <>
                <p className="min-w-0 flex-1 truncate text-sm/5 font-medium @max-[20rem]:basis-full @max-[20rem]:whitespace-normal">Discard this temporary site?</p>
                <button
                  type="button"
                  onClick={() => setConfirmingPlaygroundClose(false)}
                  className="relative max-w-full shrink-0 rounded-md px-2 py-1 text-sm/5 font-medium text-neutral-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
                >
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 h-[max(100%,2.75rem)] w-[max(100%,2.75rem)] -translate-1/2 @max-[20rem]:h-[max(100%,44px)] @max-[20rem]:w-[max(100%,44px)]" aria-hidden="true" />
                  Keep open
                </button>
                <button
                  type="button"
                  onClick={closePlayground}
                  className="relative max-w-full shrink-0 rounded-md bg-red-500/15 px-2 py-1 text-sm/5 font-medium text-red-100 ring-1 ring-red-300/20 hover:bg-red-500/25 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
                >
                  <span className="pointer-fine:hidden absolute top-1/2 left-1/2 h-[max(100%,2.75rem)] w-[max(100%,2.75rem)] -translate-1/2 @max-[20rem]:h-[max(100%,44px)] @max-[20rem]:w-[max(100%,44px)]" aria-hidden="true" />
                  Discard and close
                </button>
              </>
            ) : (
              <>
            <p className="min-w-0 flex-1 truncate text-sm/5 font-medium">{recipe.name}</p>
            <button
              ref={licenseButtonRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={showLicenseManager}
              title="Licenses"
              onClick={(event) => { licenseManagerAnchorRef.current = event.currentTarget; setShowLicenseManager(true) }}
              className="relative inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white/5 py-1 pr-2.5 pl-1 text-sm/5 font-medium text-white ring-1 ring-white/15 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white max-md:px-2.5 max-xs:min-w-10 max-xs:justify-center max-xs:gap-1 max-xs:px-1.5 @max-[20rem]:min-h-[max(1.75rem,calc(44px-0.5rem))] [anchor-name:--license-trigger]"
            >
              <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2 max-sm:h-14 max-sm:w-[calc(100%+0.625rem)] max-xs:w-[calc(100%+0.25rem)] @max-[20rem]:h-[calc(100%+0.5rem)] @max-[20rem]:w-[calc(100%+0.25rem)]" aria-hidden="true" />
              <KeyIcon className="size-4 shrink-0 fill-neutral-300" />
              {/* Up to 767 px the bar buttons show their icons only, so Close stays on a full bar. */}
              <span className="max-md:sr-only">Licenses</span>
              {licenseFill.length > 0 && (
                <span className="font-normal text-neutral-300">
                  <span className="max-md:sr-only">· {licenseFillSummary(licenseFill)}</span>
                  <span className="md:hidden" aria-hidden="true">{licenseFillSummary(licenseFill).replace(/ of (\d+) active$/, '/$1')}</span>
                </span>
              )}
            </button>
            {launchedChecks.length > 0 && (
              <ChecksButton
                siteReady={status.step >= 4}
                run={checksRun}
                gate={checksLicenseGate}
                open={showChecksPanel}
                onToggle={() => (showChecksPanel ? closeChecksPanel() : setShowChecksPanel(true))}
                buttonRef={checksButtonRef}
              />
            )}
            <button
              type="button"
              disabled={status.step < 4 || snapshotExporting}
              title={status.step < 4 ? 'Available when setup finishes' : 'Export snapshot'}
              onClick={exportSiteSnapshot}
              className="relative inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white/5 py-1 pr-2.5 pl-1 text-sm/5 font-medium text-white ring-1 ring-white/15 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white max-md:px-2.5 max-xs:min-w-10 max-xs:justify-center max-xs:gap-1 max-xs:px-1.5 @max-[20rem]:min-h-[max(1.75rem,calc(44px-0.5rem))] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2 max-sm:h-14 max-sm:w-[calc(100%+0.625rem)] max-xs:w-[calc(100%+0.25rem)] @max-[20rem]:h-[calc(100%+0.5rem)] @max-[20rem]:w-[calc(100%+0.25rem)]" aria-hidden="true" />
              <ArrowDownTrayIcon className="size-4 shrink-0 fill-neutral-300" />
              <span className="max-md:sr-only">{snapshotExporting ? 'Exporting…' : 'Export snapshot'}</span>
            </button>
            <UploadControl upload={liveUpload} siteReady={status.step >= 4} onUpload={() => { setLiveUpload({ state: 'idle', message: '' }); zipInputRef.current?.click() }} />
            <UpdatesControl updates={pluginUpdates} open={showUpdates} onOpenChange={setShowUpdates} buttonRef={updatesButtonRef} />
            <span className="sr-only" aria-live="polite">{liveUpload.state === 'idle' ? '' : `${uploadControlLabel(liveUpload.state)}: ${liveUpload.message}`}</span>
            <span className="sr-only" aria-live="polite">{barMessage}</span>
            <span className="sr-only" aria-live="polite">{updatesAnnouncement(pluginUpdates)}</span>
            <span className="sr-only" aria-live="polite">{checksAnnouncement(checksRun)}</span>
            <span className="sr-only" aria-live="polite">{licenseFill.length > 0 ? `Saved license keys: ${licenseFillSummary(licenseFill)}.` : ''}</span>
            <button
              type="button"
              aria-label="Close Playground"
              onClick={requestPlaygroundClose}
              className="relative inline-flex shrink-0 items-center justify-center rounded-md p-1.5 text-neutral-300 max-sm:px-2.5 max-xs:px-3 @max-[20rem]:ml-auto @max-[20rem]:min-h-[max(1.75rem,calc(44px-0.5rem))] hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
            >
              <span className="pointer-fine:hidden absolute top-1/2 left-1/2 size-[max(100%,3rem)] -translate-1/2 max-sm:h-14 max-sm:w-[calc(100%+0.625rem)] max-xs:w-[calc(100%+0.25rem)] @max-[20rem]:h-[calc(100%+0.5rem)] @max-[20rem]:w-[calc(100%+0.25rem)]" aria-hidden="true" />
              <XMarkIcon className="size-4 shrink-0 fill-current" />
            </button>
              </>
            )}
          </div>
          <div className="relative min-h-0">
            <iframe key={playgroundFrameKey} ref={iframeRef} title="WordPress Playground" className="size-full bg-white" />
            {showChecksPanel && (
              <ChecksPanel
                checks={launchedChecks}
                run={checksRun}
                gate={checksLicenseGate}
                onRun={() => runChecks()}
                onClose={closeChecksPanel}
                onOpenCheck={(toolId) => openCheck(CHECKS.find((check) => check.id === toolId))}
                escapeRef={checksEscapeRef}
              />
            )}
            {unlockPending && <VaultUnlockPrompt
              onUnlocked={() => {
                unlockResolveRef.current?.('unlocked')
                window.requestAnimationFrame(() => licenseButtonRef.current?.focus())
              }}
              onSkip={() => {
                unlockResolveRef.current?.('skip')
                window.requestAnimationFrame(() => licenseButtonRef.current?.focus())
              }}
              onCancel={closePlayground}
            />}
          </div>
        </div>
      </section>
      {showLicenseManager && <LicenseManager packages={licensePackages} anchorRef={licenseManagerAnchorRef} fillResults={fillResults} onRecordsChange={refreshLicenseRecords} onClose={(restoreFocus) => { setShowLicenseManager(false); if (restoreFocus) licenseManagerAnchorRef.current?.focus() }} />}
    </div>
  )
}
