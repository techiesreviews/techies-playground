import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { CORS_PROXY_PATH } from '../playground-host/cors-proxy.js'

const workflowPath = new URL('../.github/workflows/deploy-site.yml', import.meta.url)

// Splits the top-level `jobs:` map into { name: block text } by its two-space keys, without comments.
function readJobs(source) {
  const jobsSection = source.slice(source.indexOf('\njobs:\n'))
  const jobs = {}
  let current = null
  for (const line of jobsSection.split('\n').slice(2)) {
    if (/^\s*#/.test(line)) continue
    const key = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line)
    if (key) {
      current = key[1]
      jobs[current] = ''
    } else if (current) {
      jobs[current] += `${line}\n`
    }
  }
  return jobs
}

function readNeeds(block) {
  const match = /^ {4}needs:\s*(.+)$/m.exec(block)
  if (!match) return []
  return match[1].replace(/[[\]]/g, '').split(',').map((name) => name.trim()).filter(Boolean)
}

test('every job that deploys to Cloudflare needs the test job', async () => {
  const jobs = readJobs(await readFile(workflowPath, 'utf8'))
  const deployJobs = Object.keys(jobs).filter((name) => jobs[name].includes('cloudflare/wrangler-action'))
  assert.deepEqual(deployJobs.sort(), ['launcher', 'playground-host'])
  for (const name of deployJobs) {
    assert.ok(readNeeds(jobs[name]).includes('test'), `${name} must list test in needs`)
  }
})

test('every job that deploys to Cloudflare needs the security job', async () => {
  const jobs = readJobs(await readFile(workflowPath, 'utf8'))
  const deployJobs = Object.keys(jobs).filter((name) => jobs[name].includes('cloudflare/wrangler-action'))
  for (const name of deployJobs) {
    assert.ok(readNeeds(jobs[name]).includes('security'), `${name} must list security in needs`)
  }
})

test('the security job audits the npm dependencies and checks the Playground advisories', async () => {
  const security = readJobs(await readFile(workflowPath, 'utf8')).security ?? ''
  assert.match(security, /run: npm audit --audit-level=high\n/)
  assert.match(security, /run: node scripts\/check-playground-advisories\.mjs\n/)
  // Both steps run even when the other fails, so one run reports every problem.
  assert.match(security, /- name: Check Playground security advisories\n\s+if: success\(\) \|\| failure\(\)\n/)
  assert.doesNotMatch(security, /wrangler-action|secrets\./)
})

test('the Playground build reaches the host job as an artifact of the same run, never through the cache', async () => {
  const source = await readFile(workflowPath, 'utf8')
  const jobs = readJobs(source)
  const build = jobs['playground-build'] ?? ''
  const host = jobs['playground-host'] ?? ''
  assert.doesNotMatch(source, /actions\/cache/, 'no job uses actions/cache')

  const upload = /uses: actions\/upload-artifact@[0-9a-f]{40} # v\S+\n\s+with:\n\s+name: (\S+)\n\s+path: \.playground-build\/wasm-wordpress-net\n/.exec(build)
  assert.ok(upload, 'the build job uploads the Playground build')
  assert.match(build, /if-no-files-found: error\n/, 'an empty build fails the upload')
  assert.match(build, /include-hidden-files: true\n/, 'the upload keeps dotfiles from the build')
  assert.ok(build.indexOf('npm run build:website') < build.indexOf('actions/upload-artifact'), 'the build runs before the upload')

  const download = /uses: actions\/download-artifact@[0-9a-f]{40} # v\S+\n\s+with:\n\s+name: (\S+)\n\s+path: \.playground-build\/wasm-wordpress-net\n/.exec(host)
  assert.ok(download, 'the host job downloads the Playground build')
  assert.equal(download[1], upload[1], 'the host job downloads the artifact the build job uploaded')
  assert.ok(host.indexOf('actions/download-artifact') < host.indexOf('prepare-playground-host.mjs'), 'the download comes before the host folder is prepared')
})

test('the test job installs the locked dependencies and runs the tests', async () => {
  const jobs = readJobs(await readFile(workflowPath, 'utf8'))
  assert.match(jobs.test ?? '', /run: npm ci\n/)
  assert.match(jobs.test ?? '', /run: npm test\n/)
  assert.doesNotMatch(jobs.test ?? '', /wrangler-action|secrets\./)
})

test('the Playground build points its CORS proxy at the path the host answers', async () => {
  const jobs = readJobs(await readFile(workflowPath, 'utf8'))
  assert.ok((jobs['playground-build'] ?? '').includes(`CORS_PROXY_URL: ${CORS_PROXY_PATH}?\n`), 'the build uses the proxy path')
  assert.ok((jobs['playground-host'] ?? '').includes(`'"${CORS_PROXY_PATH}?"'`), 'the host job checks the build uses the proxy path')
})

test('the host job refuses to deploy, and checks it does not serve, the public Playground website', async () => {
  const host = readJobs(await readFile(workflowPath, 'utf8'))['playground-host'] ?? ''
  const guard = host.indexOf('test ! -e playground-host/dist/index.html')
  assert.ok(guard !== -1, 'the prepared folder is checked for index.html')
  assert.ok(guard < host.indexOf('cloudflare/wrangler-action'), 'the check runs before the deploy')
  const pages = host.indexOf('"./remote.html ./wordpress-bridge.html ./wordpress-popup.html "')
  assert.ok(pages !== -1 && pages < host.indexOf('cloudflare/wrangler-action'), 'only the launcher pages are deployed')
  assert.match(host, /index_status="\$\(curl [^\n]*"\$PLAYGROUND_ORIGIN\/index\.html"\)"\n\s*test "\$index_status" = 404/, 'the deployed host answers 404 for index.html')
})

// The job's steps as { name, text }, in order.
function readSteps(block) {
  return block.split(/^ {6}- name: /m).slice(1).map((text) => ({ name: text.slice(0, text.indexOf('\n')), text }))
}

test('the launcher job starts after this run\'s host pages answer', async () => {
  const jobs = readJobs(await readFile(workflowPath, 'utf8'))
  const host = readSteps(jobs['playground-host'])
  const deploy = host.findIndex(({ text }) => text.includes('cloudflare/wrangler-action'))
  const savedSite = host.findIndex(({ text }) => text.includes("grep -qF '#saved-site' playground-host/dist/remote.html"))
  const answers = host.findIndex(({ text }) => /check --url "\$PLAYGROUND_ORIGIN" --dir playground-host\/dist\s+--only remote\.html,/.test(text))
  assert.ok(savedSite !== -1 && savedSite < deploy, 'the built page can check saved sites')
  assert.ok(answers > deploy, 'the deployed pages are compared with this build')
  assert.ok(readNeeds(jobs.launcher).includes('playground-host'))
  assert.ok(readNeeds(jobs.launcher).includes('launcher-build'))
})

test('no host changes before the live launcher has been rebuilt and compared', async () => {
  const jobs = readJobs(await readFile(workflowPath, 'utf8'))
  for (const name of Object.keys(jobs).filter((job) => jobs[job].includes('cloudflare/wrangler-action'))) {
    assert.ok(readNeeds(jobs[name]).includes('launcher-build'), `${name} waits for the launcher build`)
  }
})

test('both launchers are built from our own commits, without secrets', async () => {
  const build = readJobs(await readFile(workflowPath, 'utf8'))['launcher-build'] ?? ''
  assert.doesNotMatch(build, /secrets\.|github\.token|wrangler/)
  assert.match(build, /persist-credentials: false\n/)
  assert.deepEqual(readNeeds('    needs: [settings, test, security]'), readNeeds(build))
  // The live site is read by the script that only compares, never by a download to disk.
  assert.doesNotMatch(build, /curl|wget/)
  const steps = readSteps(build).map(({ text }) => text)
  const order = ['launcher-release.mjs live', 'launcher-release.mjs same-worker --old-commit "$LIVE_COMMIT"', 'git worktree add --detach', 'check --url "$LAUNCHER_URL" --dir "$RUNNER_TEMP/live-launcher/dist"', 'launcher-release.mjs assemble', 'actions/upload-artifact']
    .map((text) => steps.findIndex((step) => step.includes(text)))
  assert.ok(order.every((index, i) => index !== -1 && (i === 0 || index > order[i - 1])), `steps in order: ${order}`)
  assert.match(build, /if-no-files-found: error\n/)
})

test('the old and the new launcher are built for the same host', async () => {
  const build = readJobs(await readFile(workflowPath, 'utf8'))['launcher-build']
  assert.deepEqual([...build.matchAll(/^( *)VITE_PLAYGROUND_ORIGIN: (.+)$/gm)].map(([, indent, value]) => [indent.length, value]), [[6, '${{ needs.settings.outputs.playground_origin }}']])
  assert.equal(build.match(/VITE_PLAYGROUND_ORIGIN/g).length, 1, 'no step changes it')
  assert.equal(build.match(/npm run build\n/g).length, 2)
})

test('worker.js and wrangler.jsonc are all that decides how the launcher is served', async () => {
  const read = (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8')
  assert.doesNotMatch(await read('worker.js'), /\bimport\b|\brequire\b/, 'the comparison would miss an imported file')
  const settings = await read('wrangler.jsonc')
  assert.match(settings, /"main": "worker\.js"/)
  assert.doesNotMatch(settings, /"(build|base_dir|alias|rules)"\s*:/)
})

test('a manual run can name the live commit, on the right branch only, and cannot choose anything else', async () => {
  const site = await readFile(workflowPath, 'utf8')
  assert.match(site, /\n {6}live_commit:\n(?: {8}.+\n)*? {8}required: false\n/)
  // Read once, as a value and never as a command.
  assert.deepEqual(site.match(/^.*inputs\.live_commit.*$/gm).map((line) => line.trim()), ['GIVEN_COMMIT: ${{ inputs.live_commit || github.event.before }}'])
  const build = readSteps(readJobs(site)['launcher-build'])
  assert.match(build.find(({ text }) => text.includes('GIVEN_COMMIT:')).text, /launcher-release\.mjs live --url "\$LAUNCHER_URL" --fallback="\$GIVEN_COMMIT"/)
  for (const [file, branch, environment] of [['deploy.yml', 'main', 'production'], ['deploy-preview.yml', 'dev', 'preview']]) {
    const caller = await readFile(new URL(`../.github/workflows/${file}`, import.meta.url), 'utf8')
    assert.match(caller, new RegExp(`\\n    branches:\\n      - ${branch}\\n`))
    assert.ok(caller.includes(`github.ref == 'refs/heads/${branch}' &&`), `${file} releases ${branch} only`)
    assert.deepEqual(caller.slice(caller.indexOf('workflow_dispatch:'), caller.indexOf('\npermissions:')).match(/^ {6}\w+:/gm), ['      live_commit:'])
    assert.ok(caller.includes(`      environment: ${environment}\n      live_commit: \${{ inputs.live_commit }}\n`))
  }
})

test('the launcher deploys the old page with all files, checks, and only then the new page', async () => {
  const launcher = readJobs(await readFile(workflowPath, 'utf8')).launcher
  const steps = readSteps(launcher)
  const kinds = steps.map(({ text }) => {
    if (text.includes('cloudflare/wrangler-action')) return 'deploy'
    const uses = /use --from launcher-release\/(\w+)/.exec(text)?.[1]
    const checks = /check --url "\$LAUNCHER_URL" --dir launcher-release\/(\w+)/.exec(text)?.[1]
    return [checks && `check ${checks}`, uses && `use ${uses}`].filter(Boolean).join(', ')
  }).filter(Boolean)
  assert.deepEqual(kinds, [
    'check bridge, use bridge', 'deploy', 'check bridge, use final', 'deploy', 'check final',
    'use bridge', 'deploy', 'check bridge',
  ])
  assert.match(steps.find(({ name }) => name === 'Check every file for five minutes').text, /--steady 300 /)

  // Only a failure after the new page went out puts the old page back.
  const conditions = steps.map(({ text }) => /^ {8}if: (.+)$/m.exec(text)?.[1]).filter(Boolean)
  assert.deepEqual(conditions, [
    "failure() && steps.final.outcome != 'skipped'",
    "failure() && steps.back.outcome == 'success'",
    "failure() && steps.back.outcome == 'success'",
  ])
  assert.doesNotMatch(launcher, /continue-on-error/)
})

// A simulation: follows the text of the launcher job with made-up results. `fails(name)` says
// which steps fail. A deploy that fails, for example without a key, changes nothing. A run
// stops in `cancelledAt`, by hand or out of time: GitHub then skips every `failure()` step.
function followLauncher(steps, fails, cancelledAt = null, deployed = false) {
  const state = { live: 'old page', dist: 'nothing', failed: false }
  const outcome = {}
  for (const { name, text } of steps) {
    const condition = /^ {8}if: (.+)$/m.exec(text)?.[1]
    const id = /^ {8}id: (\S+)$/m.exec(text)?.[1]
    const runs = condition
      ? state.failed && condition.replace('failure() && ', '').replace(/^steps\.(\w+)\.outcome (==|!=) '(\w+)'$/, (_, step, sign, value) => String((outcome[step] === value) === (sign === '=='))) === 'true'
      : !state.failed
    if (id) outcome[id] = runs ? (fails(name) ? 'failure' : 'success') : 'skipped'
    if (!runs) continue
    if (name === cancelledAt) {
      if (deployed && text.includes('cloudflare/wrangler-action')) state.live = state.dist
      return { ...state, failed: true }
    }
    if (fails(name)) { state.failed = true; continue }
    if (text.includes('cloudflare/wrangler-action')) state.live = state.dist
    const from = /use --from launcher-release\/(\w+)/.exec(text)?.[1]
    if (from) state.dist = from === 'final' ? 'new page' : 'old page'
  }
  return state
}

test('whichever step fails, also without a key, the old page is live and the run is red', async () => {
  const steps = readSteps(readJobs(await readFile(workflowPath, 'utf8')).launcher)
  assert.deepEqual(followLauncher(steps, () => false), { live: 'new page', dist: 'new page', failed: false })
  const regular = steps.filter(({ name, text }) => !/^ {8}if: /m.test(text) && name !== 'Publish deployment links')
  assert.equal(regular.filter(({ text }) => text.includes('cloudflare/wrangler-action')).length, 2)
  for (const { name } of regular) {
    const { live, failed } = followLauncher(steps, (step) => step === name)
    assert.deepEqual({ name, live, failed }, { name, live: 'old page', failed: true })
  }
  const deploys = new Set(steps.filter(({ text }) => text.includes('cloudflare/wrangler-action')).map(({ name }) => name))
  assert.equal(followLauncher(steps, (name) => deploys.has(name)).live, 'old page', 'no deploy works without a key')
})

test('wherever a run is cancelled or runs out of time, a complete page is live', async () => {
  const steps = readSteps(readJobs(await readFile(workflowPath, 'utf8')).launcher)
  const at = (name, deployed) => followLauncher(steps, () => false, name, deployed).live
  const final = steps.findIndex(({ text }) => /^ {8}id: final$/m.test(text))
  const regular = steps.filter(({ text }) => !/^ {8}if: /m.test(text))
  assert.ok(final > 0 && regular.length > 6)
  for (const { name } of regular) {
    const index = steps.findIndex((step) => step.name === name)
    assert.equal(at(name, false), index > final ? 'new page' : 'old page', name)
    assert.equal(at(name, true), index >= final ? 'new page' : 'old page', `${name}, after its deploy`)
  }
  // Both pages come with the named files of both versions: see launcher-release.test.mjs, also
  // for the next run. The way back can be cancelled too: then the new page stays.
  const check = steps[final + 1].name
  for (const { name } of steps.filter(({ text }) => /^ {8}if: /m.test(text))) {
    assert.ok(['old page', 'new page'].includes(followLauncher(steps, (step) => step === check, name).live), name)
  }
})

test('the launcher job has time for every deploy, every check and the way back', async () => {
  const launcher = readJobs(await readFile(workflowPath, 'utf8')).launcher
  const seconds = [...launcher.matchAll(/--limit (\d+)/g)].reduce((sum, [, value]) => sum + Number(value), 0)
  const deploys = readSteps(launcher).filter(({ text }) => text.includes('cloudflare/wrangler-action'))
  const minutes = deploys.map(({ text }) => Number(/^ {8}timeout-minutes: (\d+)$/m.exec(text)?.[1]))
  const allowed = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(launcher)[1])
  assert.ok(allowed >= seconds / 60 + minutes.reduce((sum, value) => sum + value, 0) + 5, `${allowed} minutes`)
})

const patchPath = 'playground-host/playground-core.patch'

test('the Playground build applies our core patch after checking its hash', async () => {
  const jobs = readJobs(await readFile(workflowPath, 'utf8'))
  const settings = jobs.settings ?? ''
  const build = jobs['playground-build'] ?? ''

  assert.match(settings, /sparse-checkout: \|\n(?: +\S+\n)* +playground-host\/playground-core\.patch\n/, 'the settings job checks out the patch')
  assert.ok(settings.includes(`sha256sum ${patchPath}`), 'the settings job hashes the patch')
  assert.ok(settings.includes('playground_patch_sha256: ${{ steps.patch.outputs.sha256 }}\n'), 'the settings job outputs the hash')

  // The build job has no token and no checkout of our repository; it downloads the patch
  // by commit, checks it against the hash, and applies it before upstream installs anything.
  assert.match(build, /^ {4}permissions: \{\}$/m)
  assert.doesNotMatch(build, /actions\/checkout/)
  const steps = [
    'git clone --branch "v${PLAYGROUND_VERSION}"',
    `https://raw.githubusercontent.com/\${GITHUB_REPOSITORY}/\${GITHUB_SHA}/${patchPath}`,
    'sha256sum --check --strict',
    'git apply ',
    'npm ci --no-audit --no-fund',
  ].map((text) => [text, build.indexOf(text)])
  for (const [text, index] of steps) assert.ok(index !== -1, `the build runs: ${text}`)
  for (let i = 1; i < steps.length; i++) {
    assert.ok(steps[i - 1][1] < steps[i][1], `${steps[i - 1][0]} runs before ${steps[i][0]}`)
  }
  assert.ok(build.includes('PATCH_SHA256: ${{ needs.settings.outputs.playground_patch_sha256 }}\n'), 'the build gets the expected hash')
})

test('the Playground core patch keeps request bodies when the browser cannot stream them', async () => {
  const patch = await readFile(new URL(`../${patchPath}`, import.meta.url), 'utf8')
  const files = [...patch.matchAll(/^diff --git a\/(\S+)/gm)].map((match) => match[1])
  for (const file of [
    'packages/php-wasm/web-service-worker/src/lib/utils.ts',
    'packages/php-wasm/web-service-worker/src/lib/fetch-with-cors-proxy.ts',
    'packages/php-wasm/web/src/lib/tcp-over-fetch-websocket.ts',
  ]) {
    assert.ok(files.includes(file), `the patch changes ${file}`)
  }
  assert.ok(patch.includes('+\t\t\t\tclonedRequest.body instanceof ReadableStream'), 'the proxy retry reads the body when the clone has no stream')
  assert.ok(patch.includes('+\t\tif (!(request.body instanceof ReadableStream)) {'), 'the stream probe fails when Request.body is missing')
  assert.ok(patch.includes('bodyToBuffer: streamBody ? undefined : outboundBodyStream'), 'the TCP fetch buffers the body instead of streaming it')
})

test('production wp.techies.tools lets play.techies.tools and the cybersecurity course embed it', async () => {
  const source = await readFile(workflowPath, 'utf8')
  const line = /^\s+echo "launcher_origins=(.*)"$/m.exec(source.slice(source.indexOf('production)'), source.indexOf('preview)')))
  assert.ok(line, 'the production case sets launcher_origins')
  const origins = [...line[1].matchAll(/--launcher-origin (\S+)/g)].map((match) => match[1])
  assert.deepEqual(origins, ['https://play.techies.tools', 'https://csm.techies.review', 'https://techies.review'])
})
