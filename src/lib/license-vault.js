const DATABASE_NAME = 'private-playground-license-vault'
const DATABASE_VERSION = 1
const LICENSE_STORE = 'licenses'
const META_STORE = 'meta'
const META_ID = 'vault'
const VERIFIER_TEXT = 'private-playground-license-vault:v1'
const DEFAULT_ITERATIONS = 600_000

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function bytesToBase64(value) {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(LICENSE_STORE)) {
        request.result.createObjectStore(LICENSE_STORE, { keyPath: 'id' })
      }
      if (!request.result.objectStoreNames.contains(META_STORE)) {
        request.result.createObjectStore(META_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transact(storeName, mode, operation) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode)
    const request = operation(transaction.objectStore(storeName))
    let result
    request.onsuccess = () => {
      result = request.result
    }
    request.onerror = () => {
      database.close()
      reject(request.error)
    }
    transaction.oncomplete = () => {
      database.close()
      resolve(result)
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error)
    }
    transaction.onabort = () => {
      database.close()
      reject(transaction.error || new Error('The license vault transaction was aborted.'))
    }
  }))
}

function getRecord(storeName, id) {
  return transact(storeName, 'readonly', (store) => store.get(id))
}

// add() fails when the id exists, so two creations that both started before a vault
// existed cannot overwrite each other's salt and verifier.
function addRecord(storeName, record) {
  return transact(storeName, 'readwrite', (store) => store.add(record))
}

function vaultChangedError() {
  return Object.assign(new Error('The vault changed in another tab. Unlock it again to save this key.'), { name: 'VaultChangedError' })
}

// Writes the license only if the meta record is still the one whose verifier the key opened,
// in one transaction, so a reset and recreation after that check cannot slip in before the write.
function putLicenseIfVaultUnchanged(checkedMeta, record, { replaceRecord, expectedPackageRecordIds }) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction([META_STORE, LICENSE_STORE], 'readwrite')
    let changed = false
    let licenseChanged = false
    const read = transaction.objectStore(META_STORE).get(META_ID)
    read.onsuccess = () => {
      const meta = read.result
      if (!meta || meta.salt !== checkedMeta.salt || meta.verifier?.iv !== checkedMeta.verifier.iv
        || meta.verifier?.ciphertext !== checkedMeta.verifier.ciphertext) {
        changed = true
        transaction.abort()
        return
      }
      const licenses = transaction.objectStore(LICENSE_STORE)
      const existing = licenses.getAll()
      existing.onsuccess = () => {
        const records = existing.result
        const target = replaceRecord && records.find((previous) => previous.id === replaceRecord.id)
        const sameTarget = target && target.pluginId === record.pluginId
          && ['pluginId', 'name', 'createdAt'].every((field) => target[field] === replaceRecord[field])
        const actualIds = records.filter((previous) => previous.pluginId === record.pluginId).map((previous) => previous.id).sort()
        const expectedIds = expectedPackageRecordIds?.slice().sort()
        if ((replaceRecord && !sameTarget)
          || (expectedIds && (actualIds.length !== expectedIds.length || actualIds.some((id, index) => id !== expectedIds[index])))) {
          licenseChanged = true
          transaction.abort()
          return
        }
        if (replaceRecord) licenses.delete(replaceRecord.id)
        licenses.put(record)
      }
    }
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onabort = () => {
      database.close()
      reject(changed ? vaultChangedError() : licenseChanged ? Object.assign(new Error('Saved keys changed. Close this form and choose the key again.'), { name: 'LicenseChangedError' }) : transaction.error || new Error('The license vault transaction was aborted.'))
    }
  }))
}

function licenseAdditionalData({ id, name, pluginId }) {
  return encoder.encode(`license-v1\u0000${id}\u0000${pluginId}\u0000${name}`)
}

export async function deriveLicenseVaultKey(password, salt, iterations = DEFAULT_ITERATIONS) {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptLicenseSecret(key, plaintext, additionalData = new Uint8Array()) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData },
    key,
    encoder.encode(plaintext),
  )
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(ciphertext) }
}

export async function decryptLicenseSecret(key, encrypted, additionalData = new Uint8Array()) {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(encrypted.iv), additionalData },
    key,
    base64ToBytes(encrypted.ciphertext),
  )
  return decoder.decode(plaintext)
}

export async function getLicenseVaultStatus() {
  return { initialized: Boolean(await getRecord(META_STORE, META_ID)) }
}

export async function createLicenseVault(password) {
  const generation = checkReset()
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('Use a master password with at least 12 characters.')
  }
  if ((await getLicenseVaultStatus()).initialized) throw new Error('The encrypted license vault already exists.')

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveLicenseVaultKey(password, salt)
  const verifier = await encryptLicenseSecret(key, VERIFIER_TEXT, encoder.encode(VERIFIER_TEXT))
  try {
    checkReset(generation)
    await addRecord(META_STORE, {
      id: META_ID,
      salt: bytesToBase64(salt),
      iterations: DEFAULT_ITERATIONS,
      verifier,
    })
  } catch (caught) {
    if (caught?.name === 'ConstraintError') throw new Error('The encrypted license vault already exists.')
    throw caught
  }
  return key
}

export async function unlockLicenseVault(password) {
  const meta = await getRecord(META_STORE, META_ID)
  if (!meta) throw new Error('Create the encrypted license vault first.')
  try {
    const key = await deriveLicenseVaultKey(password, base64ToBytes(meta.salt), meta.iterations)
    const verifier = await decryptLicenseSecret(key, meta.verifier, encoder.encode(VERIFIER_TEXT))
    if (verifier !== VERIFIER_TEXT) throw new Error('Invalid verifier.')
    return key
  } catch {
    throw new Error('The master password is incorrect.')
  }
}

export async function listLicenseMetadata() {
  const records = await transact(LICENSE_STORE, 'readonly', (store) => store.getAll())
  return records
    .map(({ id, name, pluginId, createdAt }) => ({ id, name, pluginId, createdAt }))
    .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
}

export async function addLicense(key, { name, pluginId, licenseKey, replaceRecord, expectedPackageRecordIds }) {
  const generation = checkReset()
  const normalizedName = typeof name === 'string' ? name.trim() : ''
  const normalizedPluginId = typeof pluginId === 'string' ? pluginId.trim() : ''
  if (!normalizedName) throw new Error('Give the license a name.')
  if (!normalizedPluginId) throw new Error('Choose the plugin this license belongs to.')
  if (typeof licenseKey !== 'string' || !licenseKey.trim()) throw new Error('Enter a license key.')

  // The key may come from a session that outlived the vault (reset and recreated in another
  // tab); a license encrypted with it could never be read, so it must open the current vault.
  const meta = await getRecord(META_STORE, META_ID)
  let opensVault = false
  try {
    opensVault = Boolean(meta) && await decryptLicenseSecret(key, meta.verifier, encoder.encode(VERIFIER_TEXT)) === VERIFIER_TEXT
  } catch {
    opensVault = false
  }
  if (!opensVault) throw vaultChangedError()

  const id = crypto.randomUUID()
  const metadata = { id, name: normalizedName, pluginId: normalizedPluginId }
  const encrypted = await encryptLicenseSecret(key, licenseKey.trim(), licenseAdditionalData(metadata))
  checkReset(generation)
  await putLicenseIfVaultUnchanged(meta, {
    ...metadata,
    ...encrypted,
    createdAt: new Date().toISOString(),
  }, { replaceRecord, expectedPackageRecordIds })
  return id
}

export async function copyLicenseToClipboard(key, id, signal) {
  if (!signal) throw new Error('An active vault session is required.')
  signal.throwIfAborted()
  const record = await getRecord(LICENSE_STORE, id)
  signal.throwIfAborted()
  if (!record) throw new Error('That license no longer exists.')
  const plaintext = await decryptLicenseSecret(key, record, licenseAdditionalData(record))
  signal.throwIfAborted()
  await navigator.clipboard.writeText(plaintext)
}

// Decrypts the newest saved key of each requested package for the automatic fill after a
// launch, with the id of the record it came from. The plaintext stays in memory; the caller hands it only to the running Playground.
export async function readLicenseKeysForPackages(key, packageIds, signal) {
  if (!signal) throw new Error('An active vault session is required.')
  signal.throwIfAborted()
  const wanted = new Set(packageIds)
  const records = await transact(LICENSE_STORE, 'readonly', (store) => store.getAll())
  signal.throwIfAborted()
  const newest = new Map()
  for (const record of records) {
    if (!wanted.has(record.pluginId)) continue
    const current = newest.get(record.pluginId)
    if (!current || String(record.createdAt).localeCompare(String(current.createdAt)) > 0) newest.set(record.pluginId, record)
  }
  const keys = new Map()
  for (const [packageId, record] of newest) {
    keys.set(packageId, { recordId: record.id, licenseKey: await decryptLicenseSecret(key, record, licenseAdditionalData(record)) })
    signal.throwIfAborted()
  }
  return keys
}

export function deleteLicense(id) {
  return transact(LICENSE_STORE, 'readwrite', (store) => store.delete(id))
}

// The request belongs to this tab, even when the license panel closes.
let pendingReset = null
let resetGeneration = 0
let resetState = 'idle'
let resetError = ''
const resetListeners = new Set()

function checkReset(generation = resetGeneration) {
  if (pendingReset || generation !== resetGeneration) throw new Error('The vault reset interrupted this save. Try again after the reset.')
  return resetGeneration
}

export function getResetState() {
  return resetState
}

export function getResetError() {
  return resetError
}

export function subscribeReset(listener) {
  resetListeners.add(listener)
  return () => resetListeners.delete(listener)
}

function setResetState(state, error = '') {
  resetError = error
  resetState = state
  for (const listener of resetListeners) listener()
}

export function clearResetResult() {
  if (!pendingReset && resetState !== 'idle') setResetState('idle')
}

export function resetLicenseVault() {
  if (pendingReset) return pendingReset
  resetGeneration++
  const deletion = new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => setResetState('blocked')
  })
  pendingReset = deletion.then(() => {
    pendingReset = null
    setResetState('success')
  }, (error) => {
    pendingReset = null
    setResetState('error', error?.message)
    throw error
  })
  setResetState('pending')
  return pendingReset
}
