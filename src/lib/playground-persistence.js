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

export function readSiteOwners(storage, key) {
  const entries = JSON.parse(storage.getItem(key + ':owners') ?? '[]')
  if (!Array.isArray(entries) || entries.some((pair) => !Array.isArray(pair) || pair.length !== 2 ||
      pair.some((value) => typeof value !== 'string') || !/^[a-z0-9][a-z0-9-]{0,95}$/.test(pair[0]))) {
    throw new Error('Saved site owners could not be read.')
  }
  return new Map(entries)
}

export function readSiteIds(storage, key) {
  const ids = JSON.parse(storage.getItem(key) ?? '[]')
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) throw new Error('Saved sites could not be read.')
  return new Set(ids)
}

function siteFor(recipe, ids, owners, confirm) {
  const identity = siteIdentity(recipe)
  for (const [id, owner] of owners) {
    if (owner === identity) return id
  }
  const base = persistedSiteId(recipe)
  if (!owners.has(base)) {
    if (!ids.has(base) || /^[a-zA-Z0-9 -]+$/.test(recipe.name)) return base
    if (!confirm) return null
    if (confirm(`Open the earlier saved site for “${recipe.name}”? Cancel starts a new site and keeps the earlier one.`)) return base
  }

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

export function claimSite(recipe, storage, key, locks, confirm, isCurrent = () => true) {
  function claim() {
    if (!isCurrent()) return null
    const owners = readSiteOwners(storage, key)
    const id = siteFor(recipe, readSiteIds(storage, key), owners, confirm)
    if (!owners.has(id)) {
      owners.set(id, siteIdentity(recipe))
      storage.setItem(key + ':owners', JSON.stringify([...owners]))
    }
    return id
  }
  return locks ? locks.request(key, claim) : claim()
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
