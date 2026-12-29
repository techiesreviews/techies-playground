import assert from 'node:assert/strict'
import { untilAborted } from './lib/playground-host.js'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { DEFAULT_RECIPE, validateRecipe, buildPlaygroundBlueprint } from './lib/recipe.js'
import { appendSpinup } from './lib/spinup-history.js'
import { getPHPLoaderModule } from '@php-wasm/node-8-3'
import { loadPHPRuntime, PHP } from '@php-wasm/universal'
import { zipWpContent } from '@wp-playground/blueprints'
import { BlobReader, ZipReader, TextWriter } from '@zip.js/zip.js'
import { packagesWithSavedKeys, fillSavedLicenseKeys } from './lib/license-fill.js'
import { readMarkerLine } from './lib/output-marker.js'

const source = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')

test('actual launch sends only identical-slug plugin credentials and keeps history and snapshot files clean', async () => {
  const pluginSecret = 'synthetic-plugin-only'
  const themeSecret = 'synthetic-theme-never-post'
  const recipe = { ...DEFAULT_RECIPE, wordpress: '7.1', storage: 'temporary', networking: false, plugins: ['same'], theme: 'same' }
  const packageEntry = { id: 'same', label: 'Synthetic', filename: 'same.zip', file: new Blob(['synthetic archive']), licenseKey: themeSecret }
  const requests = []
  const writes = []
  let history
  let error = ''
  const key = {}
  const client = {
    run: async (request) => {
      requests.push(request)
      if (request.body) return { text: 'TECHIES_LICENSE_FILL:{"same":{"status":"activated"}}' }
      if (request.code.includes('PLAYGROUND_WORDPRESS_VERSION:')) return { text: 'PLAYGROUND_WORDPRESS_VERSION:7.1' }
      if (request.code.includes('PLAYGROUND_ACTIVE_THEME:')) return { text: 'PLAYGROUND_ACTIVE_THEME:same' }
      throw new Error('Unexpected PHP request')
    },
    mkdir: async () => {}, writeFile: async (path, data) => writes.push({ path, data }), goTo: async () => {},
  }
  const noop = () => {}
  const context = {
    recipe, plugins: [packageEntry], themes: [packageEntry], licenseStorageRef: { current: { records: [{ pluginId: 'plugin:same' }, { pluginId: 'theme:same' }] } },
    readMarkerLine,
    keysBlockLaunch: () => false, validateRecipe, resolveCheckPlugins: (value) => value, externalSetupMessage: () => '',
    siteRef: { current: null }, launchIdRef: { current: 0 }, launchAbortRef: { current: null }, AbortController,
    setError: (message) => { error = message },
    launchedRecipeRef: { current: null }, packagesWithSavedKeys, isVaultSessionUnlocked: () => true,
    persistedSiteId: () => 'synthetic', createLauncherScope: () => 'synthetic', readPersistedSites: () => new Set(),
    startPlaygroundWithin: async ({ start }) => start({ startPlaygroundWeb: async ({ blueprint }) => {
      assert.equal(JSON.stringify(blueprint).includes(pluginSecret), false)
      assert.equal(JSON.stringify(blueprint).includes(themeSecret), false)
      return { ...client, isReady: async () => {} }
    } }, noop),
    iframeRef: { current: {} }, PLAYGROUND_REMOTE_URL: 'https://unused.invalid', PLAYGROUND_READY_TIMEOUT_MS: 100,
    buildPlaygroundBlueprint, clientRef: { current: null },
    buildPreviewPlugin: () => 'synthetic preview code', window: { location: { href: 'http://localhost/' } },
    checksInSetup: () => [], stopPreviewSessionRef: { current: null }, hostPreviewSession: () => noop,
    repositoryPluginResults: [], repositoryThemeResults: [],
    getPlugin: async () => packageEntry, getTheme: async () => packageEntry,
    installUploadedPlugin: async () => ({ status: 'active', folder: 'same' }), installTheme: async () => {}, File,
    fillSavedLicenseKeys, getVaultSessionKey: () => key,
    readLicenseKeysForPackages: async (actualKey, ids) => {
      assert.equal(actualKey, key)
      assert.deepEqual([...ids], ['plugin:same'])
      return new Map([['plugin:same', { recordId: 'plugin-record', licenseKey: pluginSecret }]])
    },
    saveSpinupHistory: (update) => { history = update([]) }, appendSpinup,
  }
  for (const name of ['setUploadMessage','setLiveUpload','setPluginInstallResults','setShowPlayground','setLicenseFill','setShowChecksPanel','setShowUpdates','setPluginUpdates','setChecksRun','setBarMessage','setLaunchedChecks','setLicensedPackageIds','setSiteLicensedIds','setStatus','setConfirmingPlaygroundClose']) context[name] = noop
  const start = source.indexOf('  async function launch(')
  const end = source.indexOf('\n  launchRef.current', start)
  await runInNewContext(`(${source.slice(start, end)})`, context)(recipe)
  assert.equal(error, '')
  assert.equal(requests.filter((request) => request.body).length, 1)
  assert.deepEqual(JSON.parse(requests.find((request) => request.body).body), { same: pluginSecret })
  assert.ok(history?.length === 1, 'launch reached history')
  for (const payload of [JSON.stringify(history), JSON.stringify(writes)]) {
    assert.equal(payload.includes(pluginSecret), false)
    assert.equal(payload.includes(themeSecret), false)
  }
  // The actual snapshot function only gives the runtime client to zipWpContent.
  const php = new PHP(await loadPHPRuntime(await getPHPLoaderModule()))
  php.mkdir('/wordpress/wp-content')
  php.writeFile('/wordpress/wp-config.php', '<?php // disposable config')
  for (const { path, data } of writes) {
    const parent = path.slice(0, path.lastIndexOf('/'))
    if (!php.isDir(parent)) php.mkdir(parent)
    php.writeFile(path, data)
  }
  php.writeFile('/wordpress/wp-content/readme.txt', 'snapshot fixture')
  const runtime = new Proxy(php, { get(target, name) {
    if (name === 'documentRoot') return Promise.resolve('/wordpress')
    if (name === 'absoluteUrl') return Promise.resolve('https://disposable.invalid')
    const value = target[name]
    return typeof value === 'function' ? value.bind(target) : value
  } })
  let downloadedBlob
  let snapshotError = ''
  const exportStart = source.indexOf('  async function exportSiteSnapshot(')
  const exportEnd = source.indexOf('\n  return (', exportStart)
  const snapshot = runInNewContext(`(${source.slice(exportStart, exportEnd)})`, {
    launchAbortRef: context.launchAbortRef, untilAborted,
    clientRef: { current: runtime }, setSnapshotExporting: noop, setBarMessage: value => { snapshotError = value },
    zipWpContent,
    Blob, URL: { createObjectURL: blob => { downloadedBlob = blob; return 'blob:synthetic' }, revokeObjectURL: noop },
    document: { createElement: () => ({ click: noop }) }, normalizePluginId: () => 'synthetic', recipe,
  })
  await snapshot()
  try {
    assert.ok(downloadedBlob instanceof Blob, snapshotError)
    const reader = new ZipReader(new BlobReader(downloadedBlob))
    const entries = await reader.getEntries()
    assert.ok(entries.some(entry => entry.filename.endsWith('readme.txt')), 'real snapshot includes fixture')
    const contents = []
    for (const entry of entries) if (!entry.directory) contents.push(await entry.getData(new TextWriter()))
    await reader.close()
    for (const secret of [pluginSecret, themeSecret]) {
      assert.equal(Buffer.from(await downloadedBlob.arrayBuffer()).includes(Buffer.from(secret)), false)
      assert.equal(entries.map(entry => entry.filename).join(' ').includes(secret), false)
      assert.equal(contents.join(' ').includes(secret), false)
    }
  } finally { php.exit() }
})
