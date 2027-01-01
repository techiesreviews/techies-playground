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
  if (!owners.has(base)) {
    if (!ids.has(base) || /^[a-zA-Z0-9 -]+$/.test(recipe.name)) return base
    if (openEarlier === undefined) return null
    if (openEarlier) return base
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

// Only a handover queues. A normal launch never waits for a lock.
// The channel carries requests, never permission to mount. Only Web Locks grant that.
export function requestSiteLock(name, { locks, signal, handOver, canHandOver = () => true, onSaving, takeOver = false, reclaim = false, timeoutMs = 10_000 }) {
  if (!locks) return { release() {} }
  const channel = new BroadcastChannel(name)
  const wait = new AbortController()
  const requestId = crypto.randomUUID()
  const expires = Date.now() + timeoutMs
  let timer
  function cancel() { wait.abort(signal.reason) }
  function stopWaiting() {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }

  function reportFailure(requestId) {
    return new Promise(resolve => {
      function finish() {
        clearTimeout(deadline)
        channel.removeEventListener('message', stopped)
        resolve()
      }
      function stopped({ data }) {
        if (data?.type === 'stopped' && data.requestId === requestId) finish()
      }
      const deadline = setTimeout(finish, timeoutMs) // The requester may have closed during the save.
      channel.addEventListener('message', stopped)
      channel.postMessage({ type: 'failed', requestId })
    })
  }

  return new Promise((resolve, reject) => {
    if (takeOver) {
      signal.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(() => wait.abort('timeout'), timeoutMs)
      channel.onmessage = ({ data }) => {
        if (data?.requestId !== requestId || wait.signal.aborted) return
        if (data.type === 'failed' || data.type === 'not-ready') wait.abort(data.type)
        if (data.type === 'ready') {
          clearTimeout(timer)
          onSaving?.()
          channel.postMessage({ type: 'confirm', requestId })
        }
      }
    }
    if (reclaim) {
      channel.onmessage = ({ data }) => {
        if (data?.type === 'acquired') wait.abort('busy')
      }
    }
    const options = takeOver || reclaim ? { signal: wait.signal } : { ifAvailable: true }
    const finished = locks.request(name, options, async lock => {
      stopWaiting()
      signal.throwIfAborted()
      if (!lock) return resolve('busy')
      if (takeOver) channel.postMessage({ type: 'acquired' })
      // Confirm the requester is still listening before closing a tab that was frozen.
      channel.onmessage = async ({ data }) => {
        if (!handOver || (data?.type === 'ask' && data.expires <= Date.now())) return
        if (data?.type !== 'ask' && data?.type !== 'confirm') return
        if (!canHandOver()) return channel.postMessage({ type: 'not-ready', requestId: data.requestId })
        if (data.type === 'ask') return channel.postMessage({ type: 'ready', requestId: data.requestId })
        // The requester can leave the queue while the save is still running.
        // Remember its reply, but only the holder can finish the save and release.
        let alreadyStopped = false
        function stopped({ data: reply }) {
          if (reply?.type === 'stopped' && reply.requestId === data.requestId) alreadyStopped = true
        }
        channel.addEventListener('message', stopped)
        try {
          await handOver(() => alreadyStopped ? Promise.resolve() : reportFailure(data.requestId))
        } catch {
          // A failed save keeps the mount and lock alive for another attempt.
          channel.postMessage({ type: 'failed', requestId: data.requestId })
        } finally {
          channel.removeEventListener('message', stopped)
        }
      }
      await new Promise(unlock => {
        function release() { unlock(); return finished }
        function transfer() {
          // A closing tab can briefly hold the lock. Queue behind it until a
          // live requester confirms the grant or the browser returns the lock.
          const next = requestSiteLock(name, { locks, signal: new AbortController().signal, handOver, canHandOver, reclaim: true })
          release()
          return next
        }
        resolve({ release, transfer })
      })
    }).catch(error => {
      // Only a rejected Web Lock request confirms that this tab left the queue.
      if (takeOver) channel.postMessage({ type: 'stopped', requestId })
      if (['timeout', 'failed', 'not-ready', 'busy'].includes(wait.signal.reason)) resolve(wait.signal.reason)
      else reject(error)
    }).finally(() => {
      stopWaiting()
      channel.close()
    })
    // Join the lock queue before the owner can start saving.
    if (takeOver) channel.postMessage({ type: 'ask', requestId, expires })
  })
}

export async function finishSiteWrites(client) {
  // A PHP request after the current one lets it finish before the final journal drain.
  await client.run({ code: '<?php' })
  await client.unmountOpfs('/wordpress')
}
