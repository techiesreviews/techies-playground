import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js'
import { createPackageUploadQueue, detectPackageType, liveUploadOutcome, uploadControlLabel } from './lib/package-upload.js'
import { installUploadedPlugin } from './lib/uploaded-plugins.js'
import { untilAborted } from './lib/playground-host.js'
import { licenseListUnavailable } from './lib/license-list.js'

const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')

// Execute the actual orchestration functions with focused adapters, without rendering JSX.
function appFunction(name, context) {
  const start = app.indexOf(`  async function ${name}(`)
  const end = app.indexOf('\n  }', start) + 4
  return runInNewContext(`(${app.slice(start, end)})`, context)
}

test('the theme picker queues mixed packages and clears its input', async () => {
  const files = []
  for (const [file, header] of [['plugin.php', 'Plugin Name: Example'], ['style.css', 'Theme Name: Example']]) {
    const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false })
    await writer.add(`example/${file}`, new TextReader(`/* ${header} */`))
    files.push(new File([await writer.close()], `${file}.zip`))
  }
  const stored = []
  let batches = 0
  const enqueue = createPackageUploadQueue(() => async (batch) => {
    batches += 1
    for (const file of batch) stored.push(await detectPackageType(file))
  }, (error) => { throw error })
  const handler = app.match(/name="theme-zips"[^>]*onChange=\{(\w+)\}/)[1]
  const input = { files, value: 'chosen' }
  await appFunction(handler, { uploadQueueRef: { current: enqueue }, setError() {}, setActiveSavedId() {} })({ target: input })
  assert.equal(batches, 1)
  assert.deepEqual(stored, ['plugin', 'theme'])
  assert.equal(input.value, '')
})

for (const failure of ['checks', 'navigation']) {
  test(`installed plugin stays active when ${failure} fails`, async () => {
    const results = []
    const client = {
      writeFile: async () => { if (failure === 'checks') throw new Error('write failed') },
      goTo: async () => { if (failure === 'navigation') throw new Error('navigation failed') },
    }
    const install = appFunction('installLiveUploads', {
      clientRef: { current: client }, launchIdRef: { current: 1 },
      setLiveUpload() {}, setPluginInstallResults: (update) => results.push(update({})),
      installUploadedPlugin: async () => ({ status: 'active', folder: 'example', message: 'Active in WordPress' }),
      launchedRecipeRef: { current: { plugins: [] } }, selectUploadedPlugin: () => ({ plugins: ['example'] }),
      checksInSetup: () => failure === 'checks' ? [{}] : [], setLaunchedChecks() {},
      licenseStorageRef: { current: { records: [], error: '', loading: false } },
      licenseListUnavailable,
      packagesWithSavedKeys: (records) => new Set((records || []).map((record) => record.pluginId)),
      CHECKS_PLUGIN_PATH: '/checks.php', CHECKS_PLUGIN: '<?php',
    })
    const { failures, problems } = await install([{ id: 'example', label: 'Example' }], client, () => true)
    assert.equal(results[0].example.status, 'active')
    assert.equal(failures.length, 0)
    assert.equal(problems.length, 1)
    assert.match(problems[0], /Installed, but/)
    assert.doesNotMatch(problems[0], /could not be applied/)
  })
}

test('a post-install navigation problem keeps the upload headline accurate and preserves its reason', async () => {
  const uploads = []
  const results = []
  const client = { goTo: async () => { throw new Error('navigation failed') } }
  const context = {
    status: { step: 4 }, showPlayground: true, untilAborted, launchAbortRef: { current: new AbortController() },
    recipeEditRef: { current: 0 },
    clientRef: { current: client }, launchIdRef: { current: 1 },
    setLiveUpload: (value) => uploads.push(value),
    setPluginInstallResults: (update) => results.push(update({})),
    installUploadedPlugin: async () => ({ status: 'active', folder: 'example', message: 'Active in WordPress' }),
    launchedRecipeRef: { current: { plugins: [] } }, selectUploadedPlugin: () => ({ plugins: ['example'] }),
    checksInSetup: () => [], setLaunchedChecks() {},
    licenseStorageRef: { current: { records: [], error: '', loading: false } },
    licenseListUnavailable,
    packagesWithSavedKeys: (records) => new Set((records || []).map((record) => record.pluginId)),
    detectPackageType: async () => 'plugin', normalizePluginId: () => 'example',
    getPlugin: async () => null, savePlugin: async () => {}, pluginLabelFromFilename: () => 'Example', extractVersionHint: () => '',
    setActiveSavedId() {}, setActiveSpinupId() {}, setPluginRecency() {}, setRecipe() {},
    listPlugins: async () => [], listThemes: async () => [], setPlugins() {}, setThemes() {}, setError() {},
    liveUploadOutcome,
  }
  context.installLiveUploads = appFunction('installLiveUploads', context)
  await appFunction('importDroppedPackages', context)([{ name: 'example.zip', size: 1 }], () => true, client)
  assert.equal(results[0].example.status, 'active')
  assert.equal(uploads.at(-1).state, 'partial')
  assert.match(uploads.at(-1).message, /Installed, but the plugin list could not be opened/)
})

test('a tester deactivation error becomes a failed install without opening the plugin list', async () => {
  const results = []
  let navigations = 0
  const client = {
    run: async () => { throw new Error('tester deactivation failed') },
    writeFile: async () => assert.fail('failed tester deactivation wrote a file'),
    goTo: async () => { navigations += 1 },
  }
  const install = appFunction('installLiveUploads', {
    clientRef: { current: client }, launchIdRef: { current: 1 },
    setLiveUpload() {}, setPluginInstallResults: (update) => results.push(update({})), installUploadedPlugin,
  })
  const outcome = await install([{ id: 'query-monitor-pro', filename: 'query-monitor-pro.zip', file: new Blob(['fake']), label: 'Query Monitor Pro' }], client, () => true)
  assert.equal(results[0]['query-monitor-pro'].status, 'failed')
  assert.equal(results[0]['query-monitor-pro'].message, 'The uploaded plugin could not be installed. Try another ZIP.')
  assert.equal(navigations, 0)
  assert.equal(outcome.failures.length, 1)
  assert.equal(outcome.problems.length, 0)
})

test('TOOLS-438: open-site plugin install reports unreadable or loading license keys once without silently skipping fill', async () => {
  for (const [label, storageState, pattern] of [
    ['unreadable', { records: null, error: 'Saved license keys could not be read.', loading: false }, /Saved license keys could not be read[\s\S]*Copy the key from Licenses/],
    ['loading', { records: [], error: '', loading: true }, /Saved license keys are still loading[\s\S]*Copy the key from Licenses/],
  ]) {
    const results = []
    let fillCalls = 0
    const client = { goTo: async () => {} }
    const install = appFunction('installLiveUploads', {
      clientRef: { current: client }, launchIdRef: { current: 1 },
      setLiveUpload() {}, setPluginInstallResults: (update) => results.push(update({})),
      installUploadedPlugin: async (_client, plugin) => ({ status: 'active', folder: plugin.id, message: 'Active in WordPress' }),
      launchedRecipeRef: { current: { plugins: [] } }, selectUploadedPlugin: (current, id) => ({ plugins: [...current.plugins, id] }),
      checksInSetup: () => [], setLaunchedChecks() {},
      licenseStorageRef: { current: storageState },
      licenseListUnavailable,
      packagesWithSavedKeys: () => new Set(),
      isVaultSessionUnlocked: () => true,
      fillSavedLicenseKeys: async () => { fillCalls += 1; return [] },
    })
    const outcome = await install([
      { id: 'example', label: 'Example' },
      { id: 'second', label: 'Second' },
    ], client, () => true)
    assert.equal(results[0].example.status, 'active', `${label}: first plugin stays active`)
    assert.equal(fillCalls, 0, `${label}: no key fill attempted`)
    assert.equal(outcome.failures.length, 0)
    assert.equal(outcome.problems.length, 1, `${label}: notice added once per batch`)
    assert.match(outcome.problems[0], pattern)
  }
})

test('TOOLS-438: open-site plugin install keeps checks waiting without probing Freemius when license keys are unavailable', async () => {
  let probeCalls = 0
  let recordedLicensed = []
  const client = { run: async () => {}, writeFile: async () => {}, goTo: async () => {} }
  const install = appFunction('installLiveUploads', {
    clientRef: { current: client }, launchIdRef: { current: 1 },
    setLiveUpload() {}, setPluginInstallResults() {},
    installUploadedPlugin: async () => ({ status: 'active', folder: 'example', message: 'Active in WordPress' }),
    launchedRecipeRef: { current: { plugins: [] } }, selectUploadedPlugin: () => ({ plugins: ['example'] }),
    checksInSetup: () => [{ packageIds: ['example'] }], setLaunchedChecks() {},
    rememberCheckPluginsCode: () => '<?php',
    CHECKS_PLUGIN_PATH: '/checks.php', CHECKS_PLUGIN: '<?php',
    MEASURE_PLUGIN_PATH: '/measure.php', MEASURE_PLUGIN: '<?php',
    licenseStorageRef: { current: { records: null, error: 'Saved license keys could not be read.', loading: false } },
    licenseListUnavailable,
    packagesWithSavedKeys: () => new Set(),
    readFreemiusLicenses: async () => { probeCalls += 1; return { unlicensed: [], licensed: [] } },
    setLicensedPackageIds: (update) => { recordedLicensed = update(recordedLicensed) },
    setSiteLicensedIds() {},
    watchPages() {},
  })
  const outcome = await install([{ id: 'example', label: 'Example' }], client, () => true)
  assert.equal(probeCalls, 0)
  assert.deepEqual([...recordedLicensed], ['example'])
  assert.equal(outcome.problems.length, 1)
})

test('TOOLS-438: open-site plugin install uses freshly updated licenseStorageRef metadata to fill a newly saved key', async () => {
  let releaseInstall
  const fillRequests = []
  const licenseStorageRef = { current: { records: [], error: '', loading: false } }
  const client = { goTo: async () => {} }
  const install = appFunction('installLiveUploads', {
    clientRef: { current: client }, launchIdRef: { current: 1 },
    launchAbortRef: { current: new AbortController() },
    setLiveUpload() {}, setPluginInstallResults() {},
    installUploadedPlugin: () => new Promise((resolve) => {
      releaseInstall = () => resolve({ status: 'active', folder: 'example', message: 'Active in WordPress' })
    }),
    launchedRecipeRef: { current: { plugins: [] } }, selectUploadedPlugin: () => ({ plugins: ['example'] }),
    checksInSetup: () => [], setLaunchedChecks() {},
    licenseStorageRef,
    licenseListUnavailable,
    packagesWithSavedKeys: (records) => new Set((records || []).map((record) => record.pluginId)),
    isVaultSessionUnlocked: () => true,
    getVaultSessionKey: () => ({}),
    readLicenseKeysForPackages: async () => new Map(),
    fillSavedLicenseKeys: async (args) => { fillRequests.push(args); return [{ vaultId: 'plugin:example', status: 'activated' }] },
    setLicenseFill() {},
  })
  const installing = install([{ id: 'example', label: 'Example' }], client, () => true)
  licenseStorageRef.current = {
    records: [{ id: 'meta-1', pluginId: 'plugin:example', name: 'Example', createdAt: '2026-11-23T00:00:00.000Z' }],
    error: '',
    loading: false,
  }
  releaseInstall()
  const outcome = await installing
  assert.equal(fillRequests.length, 1)
  assert.equal(fillRequests[0].packages[0].vaultId, 'plugin:example')
  assert.equal(outcome.failures.length, 0)
  assert.equal(outcome.problems.length, 0)
})

test('switching during the first ZIP refreshes both saved plugins without changing the new draft', async () => {
  const saved = []
  let rows, message, upload, selections = 0
  const run = appFunction('importDroppedPackages', {
    showPlayground: true, launchAbortRef: { current: new AbortController() }, setError() {}, detectPackageType: async () => 'plugin',
    normalizePluginId: name => name.split('.')[0], getPlugin: async () => null,
    pluginLabelFromFilename: name => name, extractVersionHint: () => '',
    savePlugin: async row => saved.push(row.id), listPlugins: async () => [...saved],
    setPlugins: list => { rows = list }, listThemes: async () => [], setThemes() {},
    setUploadMessage: value => { message = value }, setLiveUpload: value => { upload = value },
    setActiveSavedId() {}, setActiveSpinupId() {}, setPluginRecency() {}, recipeEditRef: { current: 0 },
    setRecipe: () => { selections++ },
  })
  await run([{ name: 'one.zip' }, { name: 'two.zip' }], () => saved.length === 0, {})
  assert.deepEqual(saved, ['one', 'two'])
  assert.deepEqual(rows, saved)
  assert.equal(selections, 0)
  assert.equal(upload.state, 'local')
  assert.equal(uploadControlLabel(upload.state), 'Saved in browser')
  assert.equal(message, 'ZIPs saved in this browser only. The site or recipe changed.')
  assert.equal(upload.message, 'Not added here. The site or recipe changed.')
})

test('closing a launch releases the ZIP queue after local storage and ignores the late installation', async () => {
  const started = Promise.withResolvers()
  const pending = Promise.withResolvers()
  const saved = [], messages = [], errors = []
  const launchAbortRef = { current: new AbortController() }
  let target = { launch: 1, client: {} }
  const context = {
    launchAbortRef, untilAborted, showPlayground: true, recipeEditRef: { current: 0 },
    setLiveUpload: value => messages.push(value.state), setUploadMessage: value => messages.push(value),
    detectPackageType: async () => 'plugin', normalizePluginId: name => name, getPlugin: async () => null,
    savePlugin: async record => saved.push(record.id), pluginLabelFromFilename: name => name, extractVersionHint: () => '',
    setActiveSavedId() {}, setActiveSpinupId() {}, setPluginRecency() {}, setRecipe() {}, setError() {},
    listPlugins: async () => [], listThemes: async () => [], setPlugins() {}, setThemes() {}, liveUploadOutcome,
    installLiveUploads: async ([plugin]) => {
      if (plugin.id === 'first.zip') { started.resolve(); return pending.promise }
      return { failures: [], problems: [] }
    },
  }
  const upload = appFunction('importDroppedPackages', context)
  const enqueue = createPackageUploadQueue(() => {
    const client = target.client
    return (files, current) => upload(files, current, client)
  }, error => errors.push(error), () => target)
  enqueue([{ name: 'first.zip' }])
  await started.promise
  assert.deepEqual(saved, ['first.zip'])
  launchAbortRef.current.abort()
  launchAbortRef.current = new AbortController()
  target = { launch: 2, client: {} }
  const next = enqueue([{ name: 'second.zip' }])
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(saved, ['first.zip', 'second.zip'])
  await next
  assert.equal(messages.at(-1), 'complete')
  assert.deepEqual(messages, ['uploading', 'uploading', 'complete'])
  const before = [...messages]
  pending.reject(new Error('Closed frame'))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(messages, before)
  assert.deepEqual(errors, [])
})


for (const outcome of ['abort', 'completion']) {
  test(`close during ZIP installation reports local storage on setup after ${outcome}`, async () => {
    const launchAbortRef = { current: new AbortController() }
    let current = true
    const setup = [], live = []
    const upload = appFunction('importDroppedPackages', {
      launchAbortRef, untilAborted, showPlayground: true, recipeEditRef: { current: 0 },
      setLiveUpload: value => live.push(value.state), setUploadMessage: value => setup.push(value),
      detectPackageType: async () => 'plugin', normalizePluginId: name => name, getPlugin: async () => null,
      savePlugin() {}, pluginLabelFromFilename: name => name, extractVersionHint: () => '',
      setActiveSavedId() {}, setActiveSpinupId() {}, setPluginRecency() {}, setRecipe() {}, setError() {},
      listPlugins: async () => [], listThemes: async () => [], setPlugins() {}, setThemes() {},
      installLiveUploads: async () => {
        current = false
        if (outcome === 'abort') launchAbortRef.current.abort()
        return { failures: [], problems: [] }
      },
    })
    await upload([{ name: 'first.zip' }], () => current, {})
    assert.deepEqual(setup, ['ZIPs saved in this browser only. The site or recipe changed.'])
    assert.deepEqual(live, ['uploading'])
  })
}
