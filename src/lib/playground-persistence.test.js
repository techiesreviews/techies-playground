import assert from 'node:assert/strict'
import test from 'node:test'
import { migrateStorageDefault, persistedSiteId, persistedSitesKey, shouldWarnBeforeUnload, spinupPersistenceLabel } from './playground-persistence.js'

test('warns before unloading only an active temporary Playground', () => {
  assert.equal(shouldWarnBeforeUnload({ playgroundOpen: true, running: true, storage: 'temporary' }), true)
  assert.equal(shouldWarnBeforeUnload({ playgroundOpen: true, running: true, storage: 'browser' }), false)
  assert.equal(shouldWarnBeforeUnload({ playgroundOpen: false, running: true, storage: 'temporary' }), false)
})

test('moves an existing draft to the safer browser default only once', () => {
  const temporaryRecipe = { name: 'Existing draft', storage: 'temporary' }

  assert.equal(migrateStorageDefault(temporaryRecipe, false).storage, 'browser')
  assert.equal(migrateStorageDefault(temporaryRecipe, true).storage, 'temporary')
})

test('uses the recipe identity to distinguish resumable history', () => {
  const recipe = { name: 'Client Demo', wordpress: '7.0.4', php: '8.3', storage: 'browser' }
  const siteId = persistedSiteId(recipe)

  assert.equal(siteId, 'client-demo-7-0-4-8-3')
  assert.match(spinupPersistenceLabel({ recipe }, new Set([siteId])), /^Saved environment/)
  assert.match(spinupPersistenceLabel({ recipe }, new Set()), /^Setup only/)
  assert.match(spinupPersistenceLabel({ recipe: { ...recipe, storage: 'temporary' } }, new Set([siteId])), /temporary$/)
})

test('keeps the saved-site list per Playground host, because each host has its own browser storage', () => {
  const legacy = 'private-playground-launcher:persisted-sites'
  assert.equal(persistedSitesKey('https://playground.wordpress.net'), legacy)
  assert.equal(persistedSitesKey('https://wp.techies.tools'), `${legacy}@https://wp.techies.tools`)
  assert.equal(persistedSitesKey('https://preview-wp.techies.tools'), `${legacy}@https://preview-wp.techies.tools`)
})

test('asks for persistent storage without waiting for the answer', async () => {
  const { requestPersistentStorage } = await import('./playground-persistence.js')
  let calls = 0
  // Firefox keeps this promise pending until the visitor answers its permission prompt.
  assert.equal(requestPersistentStorage({ persist() { calls += 1; return new Promise(() => {}) } }), undefined)
  assert.equal(calls, 1)
  requestPersistentStorage({ persist: () => Promise.reject(new Error('denied')) })
  requestPersistentStorage({ persist() { throw new Error('unsupported') } })
  requestPersistentStorage(undefined)
  requestPersistentStorage({})
  await new Promise((resolve) => setImmediate(resolve))
})

test('two tabs claim separate sites for full recipe names and versions under one lock', async () => {
  const { claimSite, readSiteOwners } = await import('./playground-persistence.js')
  const data = new Map()
  let locked = false, calls = 0
  const storage = {
    getItem(key) { return data.get(key) ?? null },
    setItem(key, value) { assert.ok(locked); data.set(key, value) },
  }
  let tail = Promise.resolve()
  const locks = { request(key, run) {
    assert.equal(key, 'sites')
    calls++
    tail = tail.then(() => {
      locked = true
      try { return run() } finally { locked = false }
    })
    return tail
  } }
  const names = ['東京', '京都', 'Shop', 'shop', 'a'.repeat(80) + '!', 'a'.repeat(80) + '?']
  const recipes = names.map((name) => ({ name, wordpress: '2026.123.456', php: '8.3', storage: 'browser' }))
  recipes.push({ ...recipes.at(-1), php: '8.4' }, { ...recipes.at(-1), wordpress: '2026.123.457' })
  const claim = (recipe) => claimSite(recipe, storage, 'sites', locks, () => assert.fail())
  const ids = await Promise.all(recipes.map(claim))
  assert.equal(new Set(ids).size, recipes.length)
  assert.equal(calls, recipes.length)
  for (const id of ids) assert.match(id, /^[a-z0-9][a-z0-9-]{0,95}$/)
  assert.deepEqual(await Promise.all(recipes.map(claim)), ids)
  const owners = readSiteOwners({ getItem: (key) => data.get(key) }, 'sites')
  assert.match(spinupPersistenceLabel({ recipe: recipes[1] }, new Set([ids[0]]), owners), /^Setup only/)
  assert.match(spinupPersistenceLabel({ recipe: recipes[1] }, new Set([ids[1]]), owners), /^Saved environment/)
})

test('both Unicode spellings of a name open the same saved site', async () => {
  const { claimSite, readSiteOwners } = await import('./playground-persistence.js')
  for (const name of ['ガイド', 'Café']) {
    const data = new Map()
    const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
    const claim = (spelling) => claimSite({ name: spelling, wordpress: '7.1', php: '8.3' }, storage, 'sites', undefined, () => assert.fail())
    const id = await claim(name.normalize('NFC'))
    data.set('sites', JSON.stringify([id]))
    const imported = { name: name.normalize('NFD'), wordpress: '7.1', php: '8.3', storage: 'browser' }
    assert.notEqual(imported.name, name.normalize('NFC'))
    assert.equal(await claim(imported.name), id)
    assert.match(spinupPersistenceLabel({ recipe: imported }, new Set([id]), readSiteOwners(storage, 'sites')), /^Saved environment/)
  }
})

test('sites that version 0.15.1 saved under both spellings keep their own folder and history row', async () => {
  const { claimSite, readSiteOwners } = await import('./playground-persistence.js')
  const { parseSpinupHistory } = await import('./spinup-history.js')
  const { parseSavedRecipes } = await import('./saved-recipes.js')
  const composed = { name: 'Café'.normalize('NFC'), wordpress: '7.1', php: '8.3', storage: 'browser', plugins: [] }
  const decomposed = { ...composed, name: 'Café'.normalize('NFD') }
  const folders = new Map([[composed, 'caf-7-1-8-3'], [decomposed, 'cafe-7-1-8-3']])
  for (const saved of [[decomposed], [composed], [composed, decomposed], [decomposed, composed]]) {
    // Version 0.15.1 stored only the folder names.
    const data = new Map([['sites', JSON.stringify(saved.map(recipe => folders.get(recipe)))]])
    const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
    let questions = 0
    const open = (recipe) => claimSite(recipe, storage, 'sites', undefined, () => { questions++; return true })
    for (const recipe of [...saved, ...saved]) assert.equal(await open(recipe), folders.get(recipe))
    assert.equal(questions, saved.length)
    for (const recipe of saved) {
      assert.match(spinupPersistenceLabel({ recipe }, new Set(folders.values()), readSiteOwners(storage, 'sites')), /^Saved environment/)
    }
    const rows = saved.map((recipe, i) => ({ id: 'row-' + i, launchedAt: '2026-12-01T10:00:00.000Z', recipe, plugins: [], theme: null }))
    assert.deepEqual(parseSpinupHistory(JSON.stringify(rows)).map(row => row.recipe.name), saved.map(recipe => recipe.name))
    const recipes = saved.map((recipe) => ({ id: folders.get(recipe).split('-')[0], savedAt: '', recipe }))
    assert.deepEqual(parseSavedRecipes(JSON.stringify(recipes)).map(row => row.recipe.name), saved.map(recipe => recipe.name))
  }
})

test('either spelling finds the one folder that version 0.15.1 saved', async () => {
  const { claimSite } = await import('./playground-persistence.js')
  for (const [other, own, folder] of [['NFD', 'NFC', 'caf-7-1-8-3'], ['NFC', 'NFD', 'cafe-7-1-8-3']]) {
    for (const accept of [true, false]) {
      const data = new Map([['sites', JSON.stringify([folder])]])
      const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
      let questions = 0
      const open = (form) => claimSite({ name: 'Café'.normalize(form), wordpress: '7.1', php: '8.3' }, storage, 'sites', undefined, () => { questions++; return accept })
      const id = await open(other)
      assert.equal(questions, 1)
      assert.equal(id === folder, accept)
      assert.equal(await open(other), id)
      assert.equal(questions, 1, 'the answer is remembered')
      if (accept) assert.equal(await open(own), folder)
      assert.equal(data.get('sites'), JSON.stringify([folder]))
    }
  }
})

test('starting a new site next to an earlier spelling is remembered and keeps both folders', async () => {
  const { claimSite } = await import('./playground-persistence.js')
  const data = new Map([['sites', '["caf-7-1-8-3","cafe-7-1-8-3"]']])
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
  let questions = 0
  const open = (form, answer) => claimSite({ name: 'Café'.normalize(form), wordpress: '7.1', php: '8.3' }, storage, 'sites', undefined, () => { questions++; return answer })
  assert.equal(await open('NFC', true), 'caf-7-1-8-3')
  const id = await open('NFD', false)
  assert.ok(id.startsWith('cafe-7-1-8-3-'))
  assert.equal(await open('NFD', false), id)
  assert.equal(await open('NFC', false), 'caf-7-1-8-3')
  assert.equal(questions, 2)
  assert.equal(data.get('sites'), '["caf-7-1-8-3","cafe-7-1-8-3"]')
})

test('history says when an earlier site is waiting for an answer', () => {
  const recipe = { name: '東京', wordpress: '7.1', php: '8.3', storage: 'browser' }
  const id = persistedSiteId(recipe)
  assert.match(spinupPersistenceLabel({ recipe }, new Set([id])), /^An earlier saved site was found/)
  assert.match(spinupPersistenceLabel({ recipe }, new Set([id]), new Map([[id, 'another']])), /^Setup only/)
})

test('earlier sites open silently for My Shop and remember both answers for other names', async () => {
  const { claimSite } = await import('./playground-persistence.js')
  for (const [name, accept] of [['My Shop', true], ['A!', true], ['東京', false]]) {
    const recipe = { name, wordpress: '7.1', php: '8.3', storage: 'browser' }
    const original = persistedSiteId(recipe)
    const data = new Map([['sites', JSON.stringify([original])]])
    const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
    let questions = 0
    const claim = () => claimSite(recipe, storage, 'sites', undefined, () => { questions++; return accept })
    const id = await claim()
    assert.equal(id === original, accept)
    assert.equal(await claim(), id)
    assert.equal(questions, name === 'My Shop' ? 0 : 1)
    assert.equal(data.get('sites'), JSON.stringify([original]))
  }
})

test('a damaged saved-site list or owner list stays untouched and offers a temporary launch', async () => {
  const { claimSite } = await import('./playground-persistence.js')
  const recipe = { name: 'Shop', wordpress: '7.1', php: '8.3' }
  for (const [key, values] of [
    ['sites', ['{', '{}', '["../shop"]', '[null]']],
    ['sites:owners', ['{', 'null', '[["../shop","owner"]]', '[["shop","{"]]']],
  ]) {
    for (const raw of values) {
      const storage = {
        getItem: name => name === key ? raw : '[]',
        setItem: () => assert.fail('damaged lists must stay untouched'),
      }
      await assert.rejects(async () => claimSite(recipe, storage, 'sites'), {
        message: "Your saved sites list could not be read. You can still launch a temporary site. Clearing this site's browser data repairs the list, but also deletes your recipes, ZIPs and licenses.",
      })
    }
  }
})

test('a site claimed while the question is open keeps its new owner', async () => {
  const { claimSite, readSiteOwners, siteIdentity } = await import('./playground-persistence.js')
  const recipe = { name: '東京', wordpress: '7.1', php: '8.3' }
  const base = persistedSiteId(recipe)
  const other = siteIdentity({ ...recipe, name: '大阪' })
  const data = new Map([['sites', JSON.stringify([base])]])
  let requests = 0
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
  const locks = { request(key, run) { requests++; return run() } }
  const id = await claimSite(recipe, storage, 'sites', locks, () => {
    assert.equal(requests, 0)
    data.set('sites:owners', JSON.stringify([[base, other]]))
    return true
  })
  assert.equal(requests, 1)
  assert.notEqual(id, base)
  const owners = readSiteOwners(storage, 'sites')
  assert.equal(owners.get(base), other)
  assert.equal(owners.get(id), siteIdentity(recipe))
})

test('an earlier site that appears while waiting for the lock also asks outside it', async () => {
  const { claimSite } = await import('./playground-persistence.js')
  const recipe = { name: '東京', wordpress: '7.1', php: '8.3' }
  const base = persistedSiteId(recipe)
  let locked = false, questions = 0
  const data = new Map()
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
  const locks = { request(key, run) {
    data.set(key, JSON.stringify([base]))
    locked = true
    try { return run() } finally { locked = false }
  } }
  const id = await claimSite(recipe, storage, 'sites', locks, () => {
    questions++
    assert.equal(locked, false)
    return false
  })
  assert.equal(questions, 1)
  assert.notEqual(id, base)
})
