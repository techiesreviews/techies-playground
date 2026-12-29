export function shouldWarnBeforeUnload({ playgroundOpen, running, storage }) {
  return Boolean(playgroundOpen && running && storage === 'temporary')
}

export function migrateStorageDefault(recipe, migrationComplete) {
  return !migrationComplete && recipe.storage === 'temporary'
    ? { ...recipe, storage: 'browser' }
    : recipe
}

export function persistedSiteId(recipe) {
  return `${recipe.name}-${recipe.wordpress}-${recipe.php}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 96) || 'playground'
}

export function siteIdentity({ name, wordpress, php }) {
  return JSON.stringify([name, wordpress, php])
}

const siteListError = "Your saved sites list could not be read. You can still launch a temporary site. Clearing this site's browser data repairs the list, but also deletes your recipes, ZIPs and licenses."
const validSiteId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,95}$/.test(id)

function readSiteList(storage, key, valid) {
  try {
    const list = JSON.parse(storage.getItem(key) ?? '[]')
    if (Array.isArray(list) && list.every(valid)) return list
  } catch (cause) {
    throw new Error(siteListError, { cause })
  }
  throw new Error(siteListError)
}

export function readSiteOwners(storage, key) {
  const entries = readSiteList(storage, key + ':owners', pair => {
    if (!Array.isArray(pair) || pair.length !== 2 || !validSiteId(pair[0]) || typeof pair[1] !== 'string') return false
    const owner = JSON.parse(pair[1])
    return Array.isArray(owner) && owner.length === 3 && owner.every(value => typeof value === 'string')
  })
  const owners = new Map(entries)
  if (owners.size !== entries.length) throw new Error(siteListError)
  return owners
}

export function readSiteIds(storage, key) {
  return new Set(readSiteList(storage, key, validSiteId))
}

function siteFor(recipe, ids, owners, openEarlier) {
  const identity = siteIdentity(recipe)
  for (const [id, owner] of owners) {
    if (owner === identity) return id
  }
  const base = persistedSiteId(recipe)
  const isEarlier = (id) => ids.has(id) && !owners.has(id)
  let earlier = isEarlier(base) ? base : undefined
  if (!earlier) {
    // Unicode can spell one name in two ways. Earlier versions could give each its own
    // folder, so look for the other spelling only when this one has no folder.
    for (const [id, owner] of owners) {
      if (owner.normalize('NFC') === identity.normalize('NFC')) return id
    }
    earlier = ['NFC', 'NFD'].map((form) => persistedSiteId({ ...recipe, name: recipe.name.normalize(form) })).find(isEarlier)
  }
  if (earlier) {
    if (/^[a-zA-Z0-9 -]+$/.test(recipe.name)) return earlier
    if (openEarlier === undefined) return null
    if (openEarlier) return earlier
  }
  if (!ids.has(base) && !owners.has(base)) return base

  // The code keeps the path short. The owner check decides whether it is available.
  let hash = 0
  for (let i = 0; i < identity.length; i++) hash = (Math.imul(hash, 31) + identity.charCodeAt(i)) >>> 0
  for (let attempt = 0; attempt <= ids.size + owners.size; attempt++) {
    const suffix = '-' + hash.toString(36) + (attempt ? '-' + attempt : '')
    const id = base.slice(0, 96 - suffix.length).replace(/-$/, '') + suffix
    if (!owners.has(id) && !ids.has(id)) return id
  }
  throw new Error('Could not choose a site folder.')
}

export async function claimSite(recipe, storage, key, locks, confirm, isCurrent = () => true) {
  if (!isCurrent()) return null
  const ask = () => confirm(`Open the earlier saved site for “${recipe.name}”? Cancel starts a new site and keeps the earlier one.`)
  const earlier = siteFor(recipe, readSiteIds(storage, key), readSiteOwners(storage, key)) === null
  let openEarlier = earlier ? ask() : undefined

  function claim() {
    if (!isCurrent()) return null
    const owners = readSiteOwners(storage, key)
    const id = siteFor(recipe, readSiteIds(storage, key), owners, openEarlier)
    if (id !== null && !owners.has(id)) {
      owners.set(id, siteIdentity(recipe))
      storage.setItem(key + ':owners', JSON.stringify([...owners]))
    }
    return id
  }
  const reserve = () => locks ? locks.request(key, claim) : claim()
  const id = await reserve()
  if (id !== null || !isCurrent()) return id
  // An earlier site appeared while we waited. The lock has been released.
  openEarlier = ask()
  return reserve()
}

export function spinupPersistenceLabel(record, persistedSiteIds, owners = new Map()) {
  if (record.recipe.storage !== 'browser') {
    return 'Setup only — site changes were temporary'
  }

  const id = siteFor(record.recipe, persistedSiteIds, owners)
  if (id === null) return 'An earlier saved site was found. Launch to choose whether to open it.'
  return persistedSiteIds.has(id)
    ? 'Saved environment — launch to resume in this browser'
    : 'Setup only — saved site is unavailable in this browser'
}

const LEGACY_PERSISTED_SITES_KEY = 'private-playground-launcher:persisted-sites'

// Saved sites live in the Playground host's own browser storage (OPFS), so a site saved
// on one host cannot resume on another. The public host keeps the original key.
export function persistedSitesKey(playgroundOrigin) {
  return playgroundOrigin === 'https://playground.wordpress.net'
    ? LEGACY_PERSISTED_SITES_KEY
    : `${LEGACY_PERSISTED_SITES_KEY}@${playgroundOrigin}`
}

// Asks the browser to keep browser-saved sites. Firefox shows a permission prompt and keeps
// the promise pending until the visitor answers, so a launch must never wait for it.
export function requestPersistentStorage(storage) {
  try {
    storage?.persist?.()?.catch?.(() => false)
  } catch {
    // Persistence is a best-effort request; the site still runs without it.
  }
}
