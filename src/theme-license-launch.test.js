import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { DEFAULT_RECIPE, validateRecipe, buildPlaygroundBlueprint } from './lib/recipe.js'
import { appendSpinup } from './lib/spinup-history.js'
import { packagesWithSavedKeys, fillSavedLicenseKeys } from './lib/license-fill.js'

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
    keysBlockLaunch: () => false, validateRecipe, resolveCheckPlugins: (value) => value, externalSetupMessage: () => '',
    launchIdRef: { current: 0 }, launchAbortRef: { current: null }, AbortController,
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
  let snapshotClient
  const exportStart = source.indexOf('  async function exportSiteSnapshot(')
  const exportEnd = source.indexOf('\n  return (', exportStart)
  const snapshot = runInNewContext(`(${source.slice(exportStart, exportEnd)})`, {
    clientRef: { current: client }, setSnapshotExporting: noop, setBarMessage: noop,
    zipWpContent: async (value) => { snapshotClient = value; return JSON.stringify(writes) },
    Blob, URL: { createObjectURL: () => 'blob:synthetic', revokeObjectURL: noop },
    document: { createElement: () => ({ click: noop }) }, normalizePluginId: () => 'synthetic', recipe,
  })
  await snapshot()
  assert.equal(snapshotClient, client)
})
