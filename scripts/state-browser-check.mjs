// Run from the repository root. --list prints the names accepted on the command line.
// Each check gets empty browser storage. Only tabs inside the same check share it.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { withLauncherGuard } from './prepare-playground-host.mjs'
import { detectPackageType } from '../src/lib/package-upload.js'
import { DEFAULT_RECIPE } from '../src/lib/recipe.js'
import { persistedSiteId, persistedSitesKey } from '../src/lib/playground-persistence.js'
import { SAVED_RECIPES_KEY } from '../src/lib/saved-recipes.js'
import { SPINUP_HISTORY_KEY } from '../src/lib/spinup-history.js'

const launcher = 'http://127.0.0.1:4173'
const host = 'http://127.0.0.1:8787'
const sites = persistedSitesKey(host)
const draft = 'private-playground-launcher:draft'
const recipe = { ...DEFAULT_RECIPE, wordpress: '7.2', networking: false, name: 'Site A' }
const marker = '/wordpress/wp-content/state-marker.txt'
const output = '.scratch/state-launcher'

// Serve the runtime on a separate local origin. Only fetch public files, with no
// browser headers, query strings, site requests or uploads sent to the asset host.
async function serveRuntime(request, response) {
  const { pathname } = new URL(request.url, host)
  response.setHeader('Access-Control-Allow-Origin', launcher)
  if (pathname === '/state-storage.html') {
    response.setHeader('Content-Type', 'text/html')
    return response.end('<!doctype html><title>Storage check</title>')
  }
  if (!['GET', 'HEAD'].includes(request.method) || /^\/(scope:|cors-proxy|proxy|\/)/i.test(pathname)) {
    return response.writeHead(403).end()
  }
  if (!assets.has(pathname)) assets.set(pathname, loadAsset(pathname))
  const asset = await assets.get(pathname).catch(error => {
    assets.delete(pathname)
    throw error
  })
  if (asset.status !== 200) assets.delete(pathname)
  response.writeHead(asset.status, { 'Content-Type': asset.type })
  const body = pathname === '/remote.html' ? withLauncherGuard(asset.body.toString(), [launcher]) : asset.body
  response.end(request.method === 'HEAD' ? undefined : body)
}

// Every check starts with an empty browser, so keep each runtime file for the next one.
const assets = new Map()
async function loadAsset(pathname) {
  const asset = await fetch('https://preview-wp.techies.tools' + pathname, { redirect: 'error', signal: AbortSignal.timeout(90000) })
  return {
    status: asset.status,
    type: asset.headers.get('content-type') || 'application/octet-stream',
    body: Buffer.from(await asset.arrayBuffer()),
  }
}

// Keep the test handles out of dist and the shipped launcher. The app still starts
// Playground, mounts the directory, runs the blueprint and owns the client.
async function prepare() {
  const sample = await plugin('state-first')
  assert.equal(await detectPackageType(new File([new Uint8Array(sample.bytes)], sample.name)), 'plugin')
  process.env.VITE_PLAYGROUND_ORIGIN = host
  await build({
    logLevel: 'error',
    build: { outDir: output },
    plugins: [{
      name: 'state-check-handles',
      enforce: 'pre',
      transform(source, id) {
        if (!id.endsWith('/src/App.jsx')) return
        const ref = 'const clientRef = useRef(null)'
        assert.ok(source.includes(ref), 'Could not find the Playground client reference')
        return "import * as checkVault from './lib/license-vault.js'\n" +
          source.replace(ref, ref + '\n  window.stateCheck = { clientRef, vault: checkVault, getPlugin }')
            .replace('await startedClient.isReady()', `await startedClient.isReady()
              if (window.failStartup && site?.client) {
                site.client = { run: async () => { throw new Error('Save failed') } }
                throw new Error('Plugin setup failed.')
              }`)
      },
    }],
  })
}

async function tab(context, name = recipe.name) {
  const page = await context.newPage()
  await page.addInitScript(({ launcher, draft, initial }) => {
    if (location.origin === launcher && !sessionStorage.seeded) {
      localStorage.setItem(draft, JSON.stringify(initial))
      sessionStorage.seeded = 'yes'
    }
  }, { launcher, draft, initial: { ...recipe, name } })
  await page.goto(launcher)
  await page.locator('#recipe-name').waitFor()
  return page
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const stored = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
const historyTab = page => page.getByRole('tab', { name: /^Past spin-ups/ }).click()
const snapshot = page => page.locator('[title="Export snapshot"]')

async function launch(page, start = page.locator('form button[type=submit]').filter({ hasText: 'Launch' })) {
  const previous = await page.evaluate(key => localStorage.getItem(key), SPINUP_HISTORY_KEY)
  await start.click()
  const error = page.getByRole('alert').filter({ visible: true }).first()
  await snapshot(page).or(error).first().waitFor({ timeout: 180000 })
  if (await error.isVisible()) throw new Error(await error.innerText())
  await page.waitForFunction(([key, before]) => localStorage.getItem(key) !== before, [SPINUP_HISTORY_KEY, previous])
}

async function closeSite(page) {
  await button(page, 'Close Playground').click()
  await button(page, 'Close Playground').waitFor({ state: 'hidden' })
}

async function plugin(name) {
  const writer = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
  await writer.add(name + '/' + name + '.php', new TextReader('<?php\n/*\nPlugin Name: ' + name + '\n*/\n'))
  return { name: name + '.zip', bytes: [...await writer.close()] }
}

async function drop(page, ...files) {
  await page.evaluate(files => {
    for (const { name, bytes } of files) {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File([new Uint8Array(bytes)], name, { type: 'application/zip' }))
      for (const type of ['dragenter', 'dragover', 'drop']) {
        window.dispatchEvent(new DragEvent(type, { dataTransfer, cancelable: true }))
      }
    }
  }, files)
}

// Click Close immediately after the real PHP request leaves the launcher. Never
// hold or resolve the promise here. The runtime decides what happens on teardown.
async function interrupt(page, action) {
  await page.evaluate(action => {
    const ref = window.stateCheck.clientRef
    const client = ref.current
    ref.current = new Proxy(client, {
      get(target, key) {
        if (key !== 'run') return target[key]
        return options => {
          const pending = target.run(options)
          const match = action === 'export' ? options.code.includes('function zipDir(') : options.code.includes('activate_plugin($file)')
          if (match && !window.interrupted) {
            window.interrupted = action
            document.querySelector('[aria-label="Close Playground"]').click()
          }
          return pending
        }
      },
    })
  }, action)
  if (action === 'export') await snapshot(page).click()
  else {
    const first = await plugin('state-first')
    if (action === 'switch') await drop(page, first, await plugin('state-second'))
    else await drop(page, first)
  }
  await page.waitForFunction(action => window.interrupted === action, action)
  await button(page, 'Close Playground').waitFor({ state: 'hidden' })
}

async function nextSite(page, action) {
  // Save a clean recipe before either ZIP can become part of the current draft.
  await page.locator('#recipe-name').fill('Site B')
  await button(page, 'Save recipe').click()
  await button(page, 'Start Site B').waitFor()
  await page.locator('#recipe-name').fill('Site A')
  await launch(page)
  await interrupt(page, action)
  if (action === 'upload') await page.getByText('ZIPs saved in this browser only. The site or recipe changed.', { exact: true }).waitFor()
  await launch(page, button(page, 'Start Site B'))
  assert.equal((await stored(page, draft)).name, 'Site B')
}

async function switchZips(page) {
  await nextSite(page, 'switch')
  const current = await stored(page, draft)
  assert.deepEqual(current.plugins, [])
  const installed = await page.evaluate(() => window.stateCheck.clientRef.current.listFiles('/wordpress/wp-content/plugins'))
  assert.deepEqual(installed.filter(name => name.startsWith('state-')), [])
  return 'Site B selected neither ZIP and its plugins directory contained neither plugin.'
}

async function closeUpload(page) {
  await nextSite(page, 'upload')
  assert.equal(await page.evaluate(async () => (await window.stateCheck.getPlugin('state-first'))?.filename), 'state-first.zip')
  await drop(page, await plugin('state-third'))
  await page.waitForFunction(() => document.querySelector('[aria-label="WordPress Playground"]')?.textContent.includes('Added: Uploaded 1 plugin'))
  assert.ok(await page.evaluate(() => window.stateCheck.clientRef.current.fileExists('/wordpress/wp-content/plugins/state-third/state-third.php')))
  return 'Site B installed the new ZIP in the same page.'
}

async function closeExport(page) {
  const names = []
  page.on('download', download => names.push(download.suggestedFilename()))
  await nextSite(page, 'export')
  assert.ok(await snapshot(page).isEnabled(), 'Export was disabled on Site B')
  const [download] = await Promise.all([page.waitForEvent('download'), snapshot(page).click()])
  assert.equal(download.suggestedFilename(), 'site-b-wp-content.zip')
  assert.equal(await download.failure(), null)
  const stream = await download.createReadStream()
  const { value } = await stream[Symbol.asyncIterator]().next()
  assert.equal(value.subarray(0, 4).toString('hex'), '504b0304')
  stream.destroy()
  assert.deepEqual(names, ['site-b-wp-content.zip'])
  return 'Only Site B downloaded a ZIP snapshot.'
}

async function writeMarker(page) {
  await page.evaluate(path => window.stateCheck.clientRef.current.writeFile(path, 'first site'), marker)
  assert.ok(await hasMarker(page))
}
async function saved(page, id) {
  for (let i = 0; i < 40; i++) {
    if (await directory(page, id, 'read').catch(() => '') === 'first site') return
    await page.waitForTimeout(250) // The copy shows nowhere on the page, so look in the storage again after a moment.
  }
  throw new Error('The marker never reached browser storage')
}
const hasMarker = page => page.evaluate(path => window.stateCheck.clientRef.current.fileExists(path), marker)

async function distinctSites(page) {
  await page.locator('#recipe-name').fill('東京')
  await launch(page)
  await writeMarker(page)
  const other = await tab(page.context(), '京都')
  await launch(other)
  const ids = await stored(page, sites)
  assert.equal(new Set(ids).size, 2)
  assert.equal(await hasMarker(other), false)
  assert.equal(await hasMarker(page), true)
  assert.deepEqual((await stored(page, SPINUP_HISTORY_KEY)).map(row => row.recipe.name).sort(), ['京都', '東京'])
  return 'Two saved directories and history rows. Only the first tab had the marker.'
}

async function answer(page, pattern, accept, action) {
  const [dialog] = await Promise.all([
    page.waitForEvent('dialog').then(async dialog => {
      const expected = pattern.test(dialog.message())
      if (expected && accept) await dialog.accept()
      else await dialog.dismiss()
      return dialog
    }),
    action(),
  ])
  assert.match(dialog.message(), pattern)
}

async function earlierSite(page) {
  await page.locator('#recipe-name').fill('東京')
  await launch(page)
  await writeMarker(page)
  // Playground copies files to browser storage a moment later. Close only once this one is there.
  await saved(page, (await stored(page, sites))[0])
  await closeSite(page)
  for (const open of [true, false]) {
    // Older launchers recorded the directory but no owner.
    await page.evaluate(key => localStorage.removeItem(key + ':owners'), sites)
    await page.reload()
    await historyTab(page)
    const row = page.getByRole('button', { name: /東京.*Launch to choose whether to open it/ })
    await row.click()
    await answer(page, /Open the earlier saved site/, open, () => launch(page))
    assert.equal(await hasMarker(page), open)
    await closeSite(page)
  }
  const ids = await stored(page, sites)
  assert.equal(ids.length, 2)
  assert.equal(await directory(page, ids[0], 'read'), 'first site')
  return 'History asked for a choice twice. Open restored the marker. Cancel kept both directories.'
}

async function replaceRecipe(page) {
  await button(page, 'Save recipe').click()
  await button(page, 'Start Site A').waitFor()
  const original = await stored(page, SAVED_RECIPES_KEY)
  // A draft that differs from the saved recipe when the page opens counts as another recipe, so saving it asks first.
  await page.locator('#php-version').selectOption('8.4')
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).php === '8.4', draft)
  await page.reload()
  const save = () => button(page, 'Save recipe').click()
  const upload = () => page.locator('input[name=recipe]').setInputFiles({
    name: 'site.recipe.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...recipe, php: '8.5' })),
  })
  for (const [action, php] of [[save, '8.4'], [upload, '8.5']]) {
    await answer(page, /Site A.*Replace it/, false, action)
    await page.getByText('Recipe not saved. Try another name.', { exact: true }).first().waitFor()
    assert.deepEqual(await stored(page, SAVED_RECIPES_KEY), original)
    assert.equal(await page.locator('#php-version').inputValue(), php)
    assert.equal((await stored(page, draft)).php, php)
  }
  await answer(page, /Site A.*Replace it/, true, upload)
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))[0].recipe.php === '8.5', SAVED_RECIPES_KEY)
  assert.equal((await stored(page, SAVED_RECIPES_KEY)).length, 1)
  for (const name of ['東京', '大阪']) {
    await page.locator('#recipe-name').fill(name)
    await save()
    await button(page, 'Start ' + name).waitFor()
  }
  await page.reload()
  const records = await stored(page, SAVED_RECIPES_KEY)
  assert.deepEqual(records.map(row => row.recipe.name), ['大阪', '東京', 'Site A'])
  assert.equal(new Set(records.map(row => row.id)).size, 3)
  for (const name of ['東京', '大阪']) await button(page, 'Start ' + name).waitFor()
  return 'Cancel kept both drafts. Confirming replaced Site A. 東京 and 大阪 survived a reload.'
}

async function vaultReset(page) {
  await page.evaluate(async () => {
    const { vault } = window.stateCheck
    const key = await vault.createLicenseVault(crypto.randomUUID())
    await vault.addLicense(key, { name: 'Example', pluginId: 'demo', licenseKey: 'synthetic-only' })
    window.resetEvents = []
    vault.subscribeReset(() => window.resetEvents.push(vault.getResetState()))
  })
  const other = await tab(page.context())
  await other.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('private-playground-license-vault')
    request.onsuccess = () => {
      window.heldDatabase = request.result
      resolve()
    }
    request.onerror = () => reject(request.error)
  }))
  await launch(page)
  await page.locator('[title="Licenses"]').click()
  await answer(page, /Reset the encrypted vault/, true, () => button(page, 'Reset vault').click())
  await page.getByText('The reset will finish when you close the other Playground tabs.').waitFor()
  await other.close()
  await page.getByText('Vault reset complete.', { exact: true }).waitFor()
  await button(page, 'Create encrypted vault').waitFor()
  const events = await page.evaluate(() => window.resetEvents.filter(event => event !== 'idle'))
  assert.deepEqual(events, ['pending', 'blocked', 'success'])
  assert.deepEqual(await page.evaluate(() => window.stateCheck.vault.listLicenseMetadata()), [])
  return 'The vault waited for the other tab, reported success once and had no licenses left.'
}

// Inspect the same storage partition as the embedded Playground, even after Close
// removes its frame. Only the disposable context for this check owns these files.
async function directory(page, id, operation) {
  const iframe = await page.evaluateHandle(url => {
    const frame = document.createElement('iframe')
    frame.src = url
    document.body.append(frame)
    return frame
  }, host + '/state-storage.html')
  try {
    const frame = await iframe.contentFrame()
    await frame.waitForURL(host + '/state-storage.html')
    return await frame.evaluate(async ({ id, operation }) => {
      const root = await navigator.storage.getDirectory()
      const parent = await root.getDirectoryHandle('private-playground-launcher')
      const folders = await parent.getDirectoryHandle('sites')
      if (operation === 'absent') {
        for await (const name of folders.keys()) if (name === id) return false
        return true
      }
      const site = await folders.getDirectoryHandle(id)
      if (operation === 'break-plugin') {
        const plugins = await (await site.getDirectoryHandle('wp-content')).getDirectoryHandle('mu-plugins')
        const plugin = await plugins.getFileHandle('test-start.php', { create: true })
        const writer = await plugin.createWritable()
        await writer.write('<?php throw new Exception("Test startup failure");')
        await writer.close()
        return
      }
      if (operation === 'remove') {
        await site.getFileHandle('wp-load.php')
        await folders.removeEntry(id, { recursive: true })
        for await (const name of folders.keys()) if (name === id) throw new Error('Site directory still exists')
        return
      }
      const content = await site.getDirectoryHandle('wp-content')
      const file = await content.getFileHandle('state-marker.txt')
      return (await file.getFile()).text()
    }, { id, operation })
  } finally {
    await iframe.evaluate(frame => frame.remove())
  }
}

async function edits(page, option) {
  return page.evaluate(async option => {
    const result = await window.stateCheck.clientRef.current.run({
      code: `<?php
require '/wordpress/wp-load.php';
if ('${option}') update_option('${option}', 'saved');
echo 'STATE:' . json_encode([get_option('state_one'), get_option('state_two')]);`,
    })
    return JSON.parse(result.text.split('STATE:').at(-1))
  }, option)
}

async function shots(page, name) {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await page.screenshot({ path: `.scratch/shots/${name}-${width}.png` })
  }
  await page.setViewportSize({ width: 1280, height: 800 })
}

// Pause only the last write. Releasing it runs the real unmount.
async function holdSave(page) {
  await page.evaluate(() => {
    const ref = window.stateCheck.clientRef
    const client = ref.current
    window.finishSave = null
    let hold = true
    ref.current = new Proxy(client, { get(target, key) {
      if (key !== 'unmountOpfs' || !hold) return target[key]
      return async path => {
        hold = false
        await new Promise(resolve => { window.finishSave = resolve })
        return target.unmountOpfs(path)
      }
    } })
  })
}

async function sharedSite(page) {
  const context = page.context()
  const conflict = 'This saved site is open in another tab.'
  const opened = 'This site was opened in another tab. Your changes were saved.'
  const failed = 'Your changes could not be saved, so this site stays open here.'
  const here = 'Open it here instead'
  async function refused(other) {
    await other.locator('form button[type=submit]').filter({ hasText: 'Launch' }).click()
    await other.getByText(conflict, { exact: true }).or(snapshot(other)).first().waitFor()
    assert.equal(await snapshot(other).isVisible(), false, 'Both tabs opened the same site')
    assert.equal(await other.evaluate(() => window.stateCheck.clientRef.current), null)
  }

  await launch(page)
  const other = await tab(context)
  await refused(other)
  await shots(other, 'already-open')
  await button(other, 'Cancel').click()
  await button(other, 'Close Playground').waitFor({ state: 'hidden' })
  assert.ok(await snapshot(page).isEnabled())
  await refused(other)

  // A silent holder still has a real Web Lock. Drop only the outgoing request.
  await other.evaluate(() => {
    window.sendMessage = BroadcastChannel.prototype.postMessage
    BroadcastChannel.prototype.postMessage = () => {}
  })
  const before = Date.now()
  await button(other, here).click()
  await button(other, 'Try again').waitFor()
  assert.ok(Date.now() - before >= 9900)
  assert.ok(await snapshot(page).isEnabled())
  assert.equal(await snapshot(other).isVisible(), false)
  await shots(other, 'no-answer')
  await other.evaluate(() => { BroadcastChannel.prototype.postMessage = window.sendMessage })

  // Fail only the final save. Keep the actual mount and running WordPress intact.
  await page.evaluate(() => {
    const ref = window.stateCheck.clientRef
    const client = ref.current
    let full = true
    ref.current = new Proxy(client, { get(target, key) {
      if (key !== 'unmountOpfs' || !full) return target[key]
      return async () => {
        full = false
        throw new DOMException('Storage full', 'QuotaExceededError')
      }
    } })
  })
  await button(other, 'Try again').click()
  await page.getByText(failed, { exact: true }).waitFor()
  await other.getByText('The other tab could not save this site.', { exact: true }).waitFor()
  assert.equal(await snapshot(other).isVisible(), false)
  assert.equal(await page.getByText(opened).count(), 0)
  await shots(page, 'save-failed')
  await shots(other, 'other-save-failed')
  await button(page, 'Keep open').click()

  assert.equal((await edits(page, 'state_one'))[0], 'saved')
  await holdSave(page)
  await button(other, 'Try again').click()
  await page.waitForFunction(() => window.finishSave !== null)
  await other.getByText('The other tab is saving your changes…', { exact: true }).waitFor()
  await other.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await other.locator('dialog [aria-busy=true] span').evaluate(el => getComputedStyle(el).animationName), 'none')
  await shots(other, 'waiting-for-save')
  await shots(page, 'saving')
  await button(other, 'Cancel').click()
  await button(other, 'Close Playground').waitFor({ state: 'hidden' })
  await page.evaluate(() => window.finishSave())
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  assert.ok(await snapshot(page).isEnabled())
  assert.deepEqual(await edits(page, 'state_two'), ['saved', 'saved'])

  const departing = await tab(context)
  await refused(departing)
  await holdSave(page)
  await button(departing, here).click()
  await page.waitForFunction(() => window.finishSave !== null)
  await departing.close({ runBeforeUnload: false })
  await page.evaluate(() => window.finishSave())
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  assert.deepEqual(await edits(page, ''), ['saved', 'saved'])

  await refused(other)
  await holdSave(page)
  await Promise.all([
    launch(other, button(other, here)),
    (async () => {
      await page.waitForFunction(() => window.finishSave !== null)
      await button(page, 'Close without saving').waitFor()
      assert.ok(await other.getByText('The other tab is saving your changes…', { exact: true }).isVisible())
      assert.ok(await button(other, 'Cancel').isEnabled())
      await page.evaluate(() => window.finishSave())
    })(),
  ])
  await page.getByText(opened, { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.stateCheck.clientRef.current), null)
  await shots(page, 'handed-over')
  await page.keyboard.press('Escape')
  await page.locator('form button[type=submit]:focus').waitFor()
  assert.deepEqual(await edits(other, ''), ['saved', 'saved'])

  const reopened = await tab(context)
  await refused(reopened)
  await page.close()
  await holdSave(other)
  await Promise.all([
    launch(reopened, button(reopened, here)),
    (async () => {
      await other.waitForFunction(() => window.finishSave !== null)
      await other.close({ runBeforeUnload: false })
    })(),
  ])
  assert.deepEqual(await edits(reopened, ''), ['saved', 'saved'])

  // Close without saving while another tab waits for the site.
  const late = await tab(context)
  await refused(late)
  await holdSave(reopened)
  await button(late, here).click()
  await reopened.waitForFunction(() => window.finishSave !== null)
  await reopened.waitForTimeout(16_000) // Keep unmount pending past the 15-second warning.
  const discard = button(reopened, 'Close without saving')
  await discard.waitFor()
  await reopened.keyboard.press('Escape')
  await reopened.keyboard.press('Escape')
  assert.ok(await discard.isVisible(), 'Escape hid the only way to close the site')
  // Simulate a browser that closes the native dialog despite cancel prevention.
  await reopened.locator('dialog[open]').evaluate(dialog => dialog.close())
  await discard.waitFor()
  await shots(reopened, 'slow-save')
  await discard.click()
  await button(reopened, 'Close Playground').waitFor({ state: 'hidden' })
  await late.getByText('The other tab could not save this site.', { exact: true }).waitFor()
  assert.equal(await snapshot(late).isVisible(), false)
  await launch(late, button(late, 'Try again'))
  assert.ok(await snapshot(late).isVisible())
  assert.deepEqual(await edits(late, ''), ['saved', 'saved'])
  return 'Cancel during a save restored editing. Both edits survived transfer and abrupt closure. After Close without saving, Try again reopened the saved edits.'
}

async function missingFiles(page) {
  await launch(page)
  await closeSite(page)
  const id = persistedSiteId(recipe)
  assert.deepEqual(await stored(page, sites), [id])
  await directory(page, id, 'remove')
  await page.reload()
  await historyTab(page)
  await page.getByRole('button', { name: /^Site A.*WP/ }).click()
  assert.deepEqual(await stored(page, sites), [id])
  const original = await stored(page, SPINUP_HISTORY_KEY)
  const start = page.locator('form button[type=submit]').filter({ hasText: 'Launch' })
  const prompt = page.getByText('The saved files of "\u2068Site A\u2069" are gone. Start a new site from this recipe?', { exact: true })
  await start.click()
  await prompt.waitFor()
  await shots(page, 'missing-files')
  assert.ok(await button(page, 'Not now').evaluate(node => node === document.activeElement))
  await page.keyboard.press('Enter')
  await button(page, 'Close Playground').waitFor({ state: 'hidden' })
  assert.deepEqual(await stored(page, SPINUP_HISTORY_KEY), original)
  assert.deepEqual(await stored(page, sites), [id])
  assert.ok(await directory(page, id, 'absent'))
  await start.click()
  await prompt.waitFor()
  await launch(page, button(page, 'Start a new site'))
  assert.deepEqual(await stored(page, sites), [id])
  assert.deepEqual((await stored(page, SPINUP_HISTORY_KEY)).map(row => row.id), [original[0].id])
  assert.equal((await edits(page, 'state_one'))[0], 'saved')
  await closeSite(page)
  await launch(page)
  assert.equal((await edits(page, ''))[0], 'saved')
  await writeMarker(page)
  await closeSite(page)
  await page.evaluate(() => { window.failStartup = true })
  await start.click()
  const startupError = page.getByText('Plugin setup failed. Your changes could not be saved.', { exact: true })
  await startupError.or(snapshot(page)).first().waitFor({ timeout: 180000 })
  assert.ok(await startupError.isVisible(), 'The startup failure did not interrupt the launch')
  await shots(page, 'startup-save-failed')
  await button(page, 'Close without saving').click()
  await button(page, 'Close Playground').waitFor({ state: 'hidden' })
  assert.equal(await directory(page, id, 'read'), 'first site')
  await page.evaluate(() => { window.failStartup = false })
  await directory(page, id, 'break-plugin')
  await start.click()
  const error = page.getByRole('alert').filter({ visible: true }).first()
  await error.or(prompt).first().waitFor({ timeout: 180000 })
  assert.equal(await prompt.isVisible(), false)
  assert.equal(await directory(page, id, 'read'), 'first site')
  return 'Not now kept history and the folder untouched. Start a new site restored the same ID and row. An edit survived reopening. A plugin error offered no replacement.'
}

const checks = { switchZips, distinctSites, earlierSite, replaceRecipe, vaultReset, closeUpload, closeExport, sharedSite, missingFiles }

async function run(browser, name) {
  const context = await browser.newContext()
  context.setDefaultTimeout(30000)
  let timer
  try {
    await context.route('**/*', route => {
      const origin = new URL(route.request().url()).origin
      return [launcher, host].includes(origin) ? route.continue() : route.abort()
    })
    const page = await tab(context)
    const result = await Promise.race([
      checks[name](page),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Check exceeded 10 minutes')), 600000)
      }),
    ])
    console.log('PASS', name, result)
  } catch (error) {
    process.exitCode = 1
    // The line inside the check says which step failed.
    const steps = error.stack?.split('\n').filter(line => line.includes('state-browser-check.mjs')).join('\n')
    console.error('FAIL', name, error.message + '\n' + steps)
    for (const page of context.pages()) {
      if (page.isClosed()) continue
      const messages = await page.locator('[role=alert], [aria-live=polite], dialog[open]').allTextContents()
      console.error(messages.filter(Boolean).join(' ').slice(0, 500))
    }
  } finally {
    clearTimeout(timer)
    await context.close()
  }
}

async function main(args) {
  if (args[0] === '--list') return console.log(Object.keys(checks).join('\n'))
  const names = args.length ? args : Object.keys(checks)
  if (args[0] !== '--prepare') {
    for (const name of names) assert.ok(Object.hasOwn(checks, name), 'Unknown check: ' + name)
  }
  await prepare()
  if (args[0] === '--prepare') return
  const runtime = createServer((request, response) => {
    serveRuntime(request, response).catch(error => {
      if (response.destroyed) return
      console.error('Runtime asset:', error.message)
      if (response.headersSent) response.destroy()
      else response.writeHead(502).end()
    })
  })
  let server, browser
  try {
    runtime.listen(8787, '127.0.0.1')
    await once(runtime, 'listening')
    server = await preview({ build: { outDir: output }, preview: { host: '127.0.0.1', port: 4173, strictPort: true } })
    browser = await chromium.launch()
    for (const name of names) await run(browser, name)
  } finally {
    await browser?.close()
    await server?.close()
    runtime.close()
    runtime.closeAllConnections()
  }
}

await main(process.argv.slice(2))
