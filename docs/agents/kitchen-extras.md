# Kitchen extras: techies-playground

`scripts/agents/kit rulebook` prints the shared rulebook, then this file. Where they differ, this
file wins.

## Branches, checks and the shared file

- **Landing branch `dev`, release branch `main`** (`branches` in `scripts/agents/kit.json`). Every
  change lands on `dev` through `scripts/agents/kit pr`; `main` only takes `dev`, through
  `scripts/agents/kit pr --release --base main`, and every push to `main` deploys the site (see Release).
- **Checks:** `npm test` (`checks.test`, Node's test runner over the app's tests) before every
  `kit pr`; there is no `check` or `lint` command. `kit unit` runs the same tests through the kit
  (`unit.files`: `src/**/*.test.js` and `scripts/*.test.mjs`); `kit unit --affected` while building.
- **`kit doctor`** adds this project's lines (`checks.doctor`): Node 22.12 or newer, the package
  name, `package.json` agreeing with `package-lock.json`, the installed direct dependencies matching
  the lockfile, and no test file outside `src/**/*.test.js` and `scripts/*.test.mjs` (`npm test`
  searches the whole repository). A new worktree needs `npm ci` before `kit doctor` passes; there is
  no shared `node_modules`.
- **Own check commands** (`scripts/agents/project.d/`): `kit build` runs `npm run build` and writes
  `dist/` without deploying; run it for any change under `src/`, `public/`, `index.html`,
  `vite.config.js` or `worker.js`.
- **Shared file:** none.
- **Docs the shared rulebook names:** no runner guide, issue tracker guide or UX rulebook of its own;
  maps and tickets go in `docs/wayfinder/`. The product docs start at `docs/README.md` and
  `CONTEXT.md`; `AGENTS.md` holds the documentation and change-record rules.

## Visible changes

- **Feature list:** none; the user-facing changelog is `CHANGELOG_ENTRIES` in `src/App.jsx`.
- **Browser evidence:** Node tests and `kit build` never prove that an embedded Playground starts.
  A Playground change gets real-browser evidence through T3 (selected versions, packages,
  persistence mode, what was seen, console and network errors), as `docs/testing.md` describes.

## After a release

- GitHub Actions (`.github/workflows/deploy.yml`) runs on a push to `main` (or a manual run): it
  runs `npm ci` and `npm test` while it builds our copy of WordPress Playground; only when the
  tests pass does it deploy that copy to <https://wp.techies.tools>, then run `npm run build` and
  deploy the launcher to <https://play.techies.tools> (all through `deploy-site.yml`), but only in `techiesreviews/techies-playground`, when the push
  comes from the `techiesreviews` account and the repository variable `CLOUDFLARE_DEPLOY_ENABLED` is
  `true`; otherwise the job is skipped, and a skipped run is not a green one.
- The launcher goes out in two steps (`scripts/launcher-release.mjs`): first the page that is live
  now with the named files of both versions, then, after five clean minutes, the new page. The live
  launcher is rebuilt from its own commit (`/release.json` names it) and must match the live files;
  until it does, the Playground host is not deployed either.
  A failure after the new page went out puts the old page back by itself; the job then stays red.
  Before a release, note the live Worker version of `playground` and `playground-wp` (for the
  preview `playground-preview` and `playground-wp-preview`): these are the way back by hand.
- **The run cannot find the live launcher's commit, or its rebuild does not match:** nothing was
  deployed. This can happen while the site has no `/release.json`: before the first release in two
  steps when an earlier run failed or was cancelled, and after a way back by hand to an older
  version. Start the same workflow by hand on its own branch (`main` for the live site, `dev` for
  the preview) with `live_commit`: the full ID of the commit the live launcher was built from. The
  run checks that commit as always: earlier than this release, rebuilt, and equal to the live
  files. When the site has a `/release.json`, that file decides and `live_commit` is not used.
- **A changed Worker:** both steps run with this release's `worker.js` and `wrangler.jsonc`. When
  one of them differs from the live commit's, the run stops before any deploy, on the preview too.
  There is no way around it: `live_commit` does not help, because `/release.json` decides. Such a
  change needs its own plan, with Lex's yes, before anyone deploys it. The plan says how the live
  page keeps working with the changed Worker or settings, how the site gets a `/release.json` with
  the right commit, how the named files of both versions stay there, how it is tried on the
  preview, and which version is the way back.
- `.github/workflows/deploy-preview.yml` does the same for every push to `dev`:
  <https://preview-wp.techies.tools> and <https://preview-play.techies.tools>. No workflow is
  triggered by pull requests, so `kit pr` has no checks to wait for: a change's first CI result is
  the preview run after it lands on `dev`. The lead checks that run and, for a visible change, the
  preview; the live site after the release.

## Release

"Deploy", "redeploy", "publish" and "release" mean prepare and verify the changes, land them on
`dev`, release `dev` to `main` (`scripts/agents/kit pr --release --base main`), and let the GitHub
pipeline deploy the site to Cloudflare.

- Do not run `wrangler deploy` or publish to Cloudflare directly unless Lex asks for a manual
  deployment.
- A change users can see updates the user-facing `CHANGELOG_ENTRIES` in `src/App.jsx` first: every
  relevant change since the newest entry, and the semantic version bumped in `package.json`,
  `package-lock.json` and the newest entry. Check the changelog is current, the versions agree and
  the tests and build pass before landing.
- A change users cannot see (agent setup, docs, tests) lands without a changelog entry or version
  bump; its deploy rebuilds the same site.
- After the release, check the deploy run and the live domain where the tools allow it. The live
  version is the newest changelog entry and `version` in `package.json`; each release gets its
  record in `docs/changes/`.

## Other

- **Change records:** every meaningful experiment, behaviour change, architectural decision,
  regression investigation or removal gets a dated record in `docs/changes/` (`AGENTS.md`).
- **WordPress sync:** `.github/workflows/sync-wordpress-release.yml` opens a daily
  `automation/wordpress-<version>` PR into `dev` when WordPress.org ships a new stable release; it
  goes live with the next release.
- **Playground sync:** `.github/workflows/sync-playground-release.yml` opens one daily
  `automation/playground-<version>` PR into `dev` when WordPress Playground releases. It moves
  every Playground package, the client and the self-hosted build together, and passes tests,
  build, npm audit, the Playground advisory check and a boot test first. It also checks that
  `playground-host/playground-core.patch` still applies to the new release, because the preview
  build applies that hash-checked patch and fails if it doesn't. Merging updates the
  previews only; releasing it to `main` needs Lex's approval every time.
- **Security checks:** `.github/workflows/security-checks.yml` runs npm audit, the Playground
  advisory check (`scripts/check-playground-advisories.mjs`) and open Dependabot alerts daily and
  on pushes to `dev` (Dependabot alerts not on pushes).
