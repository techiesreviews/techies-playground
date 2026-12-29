import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deleteLicense,
  decryptLicenseSecret,
  deriveLicenseVaultKey,
  encryptLicenseSecret,
} from './license-vault.js'

test('encrypts and decrypts a license with authenticated metadata', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveLicenseVaultKey('correct horse battery staple', salt, 1_000)
  const metadata = new TextEncoder().encode('unblock-license')
  const encrypted = await encryptLicenseSecret(key, 'synthetic-license-key', metadata)

  assert.notEqual(encrypted.ciphertext, 'synthetic-license-key')
  assert.equal(await decryptLicenseSecret(key, encrypted, metadata), 'synthetic-license-key')
  await assert.rejects(
    decryptLicenseSecret(key, encrypted, new TextEncoder().encode('different-plugin')),
  )
})

test('a different master password cannot decrypt the license', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const correctKey = await deriveLicenseVaultKey('correct horse battery staple', salt, 1_000)
  const wrongKey = await deriveLicenseVaultKey('different master password', salt, 1_000)
  const encrypted = await encryptLicenseSecret(correctKey, 'synthetic-license-key')

  await assert.rejects(decryptLicenseSecret(wrongKey, encrypted))
})

test('waits for the license deletion transaction to commit', async () => {
  const originalIndexedDB = globalThis.indexedDB
  let transaction
  let databaseClosed = false

  const database = {
    transaction() {
      transaction = {
        error: null,
        objectStore() {
          return {
            delete() {
              const request = {}
              queueMicrotask(() => request.onsuccess?.())
              return request
            },
          }
        },
      }
      return transaction
    },
    close() {
      databaseClosed = true
    },
  }

  globalThis.indexedDB = {
    open() {
      const request = { result: database }
      queueMicrotask(() => request.onsuccess?.())
      return request
    },
  }

  try {
    let settled = false
    const deletion = deleteLicense('synthetic-license').then(() => {
      settled = true
    })

    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(settled, false)
    assert.equal(databaseClosed, false)

    transaction.oncomplete()
    await deletion
    assert.equal(settled, true)
    assert.equal(databaseClosed, true)
  } finally {
    globalThis.indexedDB = originalIndexedDB
  }
})

test('cancels copy after pending storage or decryption while preserving active copy', async () => {
  const { copyLicenseToClipboard } = await import('./license-vault.js')
  const originalIndexedDB = globalThis.indexedDB
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const originalDecrypt = crypto.subtle.decrypt
  const key = await deriveLicenseVaultKey('synthetic master password', new Uint8Array(16), 1000)
  const metadata = { id: 'test', pluginId: 'plugin:test', name: 'Test' }
  const aad = new TextEncoder().encode(`license-v1\0${metadata.id}\0${metadata.pluginId}\0${metadata.name}`)
  const record = { ...metadata, ...await encryptLicenseSecret(key, 'synthetic-only', aad) }
  let completeRead
  const writes = []
  globalThis.indexedDB = { open() {
    const request = { result: { close() {}, transaction() {
      const transaction = { objectStore() { return { get() {
        const read = { result: record }
        completeRead = () => { read.onsuccess(); transaction.oncomplete() }
        return read
      } } } }
      return transaction
    } } }
    queueMicrotask(() => request.onsuccess())
    return request
  } }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { async writeText(value) { writes.push(value) } } } })
  try {
    const session = new AbortController()
    const pending = copyLicenseToClipboard(key, metadata.id, session.signal)
    const rejected = assert.rejects(pending, { name: 'AbortError' })
    await new Promise(resolve => setImmediate(resolve))
    session.abort()
    completeRead()
    await rejected
    assert.deepEqual(writes, [])

    const duringDecrypt = new AbortController()
    crypto.subtle.decrypt = async function (...args) {
      const result = await originalDecrypt.apply(this, args)
      duringDecrypt.abort()
      return result
    }
    const decrypting = copyLicenseToClipboard(key, metadata.id, duringDecrypt.signal)
    const decryptRejected = assert.rejects(decrypting, { name: 'AbortError' })
    await new Promise(resolve => setImmediate(resolve))
    completeRead()
    await decryptRejected
    assert.deepEqual(writes, [])
    crypto.subtle.decrypt = originalDecrypt

    const active = copyLicenseToClipboard(key, metadata.id, new AbortController().signal)
    await new Promise(resolve => setImmediate(resolve))
    completeRead()
    await active
    assert.deepEqual(writes, ['synthetic-only'])
    await assert.rejects(copyLicenseToClipboard(key, metadata.id), /active vault session/)
  } finally {
    crypto.subtle.decrypt = originalDecrypt
    globalThis.indexedDB = originalIndexedDB
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
    else delete globalThis.navigator
  }
})

test('reads the newest saved key for each requested package only', async () => {
  const { readLicenseKeysForPackages } = await import('./license-vault.js')
  const originalIndexedDB = globalThis.indexedDB
  const key = await deriveLicenseVaultKey('synthetic master password', new Uint8Array(16), 1000)
  async function seal(id, pluginId, name, plaintext, createdAt) {
    const aad = new TextEncoder().encode(`license-v1\0${id}\0${pluginId}\0${name}`)
    return { id, pluginId, name, createdAt, ...await encryptLicenseSecret(key, plaintext, aad) }
  }
  const records = [
    await seal('a', 'plugin:menu-image', 'Old', 'synthetic-old', '2026-11-01T00:00:00.000Z'),
    await seal('b', 'plugin:menu-image', 'New', 'synthetic-new', '2026-11-10T00:00:00.000Z'),
    await seal('c', 'plugin:other', 'Other', 'synthetic-other', '2026-11-12T00:00:00.000Z'),
  ]
  globalThis.indexedDB = { open() {
    const request = { result: { close() {}, transaction() {
      const transaction = { objectStore() { return { getAll() {
        const read = { result: records }
        queueMicrotask(() => { read.onsuccess(); transaction.oncomplete() })
        return read
      } } } }
      return transaction
    } } }
    queueMicrotask(() => request.onsuccess())
    return request
  } }
  try {
    const keys = await readLicenseKeysForPackages(key, ['plugin:menu-image', 'plugin:missing'], new AbortController().signal)
    assert.deepEqual([...keys.entries()], [['plugin:menu-image', { recordId: 'b', licenseKey: 'synthetic-new' }]])
    await assert.rejects(readLicenseKeysForPackages(key, ['plugin:menu-image']), /active vault session/)
    const aborted = new AbortController()
    aborted.abort()
    await assert.rejects(readLicenseKeysForPackages(key, ['plugin:menu-image'], aborted.signal), { name: 'AbortError' })
  } finally {
    globalThis.indexedDB = originalIndexedDB
  }
})

test('a second vault creation never overwrites the first one', async () => {
  const { createLicenseVault } = await import('./license-vault.js')
  const originalIndexedDB = globalThis.indexedDB
  const stored = new Map()
  const writes = []
  globalThis.indexedDB = { open() {
    const request = { result: { close() {}, transaction() {
      const transaction = { objectStore() { return {
        get(id) { const read = { result: stored.get(id) }; queueMicrotask(() => { read.onsuccess(); transaction.oncomplete() }); return read },
        put(record) { writes.push('put'); stored.set(record.id, record); const write = {}; queueMicrotask(() => { write.onsuccess(); transaction.oncomplete() }); return write },
        add(record) {
          writes.push('add')
          const write = {}
          queueMicrotask(() => {
            if (stored.has(record.id)) {
              write.error = Object.assign(new Error('Key already exists'), { name: 'ConstraintError' })
              write.onerror()
              transaction.error = write.error
              transaction.onabort?.()
              return
            }
            stored.set(record.id, record)
            write.onsuccess()
            transaction.oncomplete()
          })
          return write
        },
      } } }
      return transaction
    } } }
    queueMicrotask(() => request.onsuccess())
    return request
  } }
  try {
    // Both start while no vault exists; only the first one may write its settings.
    const outcomes = await Promise.allSettled([
      createLicenseVault('first master password'),
      createLicenseVault('second master password'),
    ])
    assert.deepEqual(outcomes.map((outcome) => outcome.status).sort(), ['fulfilled', 'rejected'])
    assert.match(outcomes.find((outcome) => outcome.status === 'rejected').reason.message, /already exists/)
    assert.deepEqual(writes, ['add', 'add'])
    assert.equal(stored.size, 1)
  } finally {
    globalThis.indexedDB = originalIndexedDB
  }
})

// A small IndexedDB stand-in: a transaction completes once its last request has settled,
// abort() rolls back its puts, and beforeTransaction(n) runs before the nth transaction opens.
function fakeVaultDatabase(stored, { beforeTransaction = () => {} } = {}) {
  let opened = 0
  return { open() {
    const request = { result: { close() {}, transaction() {
      beforeTransaction(++opened)
      let pending = 0
      let aborted = false
      const writes = []
      const transaction = {
        error: null,
        abort() {
          aborted = true
          queueMicrotask(() => transaction.onabort?.())
        },
        objectStore() { return {
          get(id) { return settle({ result: stored.get(id) }) },
          put(record) { writes.push(record); return settle({}) },
          getAll() { return settle({ result: [...stored.values()].filter((record) => record.id !== 'vault') }) },
          delete(id) { writes.push({ deleteId: id }); return settle({}) },
        } },
      }
      function settle(operation) {
        pending += 1
        queueMicrotask(() => {
          if (aborted) return
          operation.onsuccess?.()
          pending -= 1
          if (pending === 0 && !aborted) queueMicrotask(() => {
            if (aborted || pending) return
            for (const record of writes) { if (record.deleteId) stored.delete(record.deleteId); else stored.set(record.id, record) }
            transaction.oncomplete?.()
          })
        })
        return operation
      }
      return transaction
    } } }
    queueMicrotask(() => request.onsuccess())
    return request
  } }
}

async function vaultMeta(key, salt = 'AAAAAAAAAAAAAAAAAAAAAA==') {
  const verifierText = 'private-playground-license-vault:v1'
  const verifier = await encryptLicenseSecret(key, verifierText, new TextEncoder().encode(verifierText))
  return { id: 'vault', salt, iterations: 1000, verifier }
}

test('a key from a vault that was reset and recreated elsewhere cannot save a license', async () => {
  const { addLicense } = await import('./license-vault.js')
  const originalIndexedDB = globalThis.indexedDB
  const currentKey = await deriveLicenseVaultKey('new vault password', new Uint8Array(16), 1000)
  const staleKey = await deriveLicenseVaultKey('old vault password', new Uint8Array(16), 1000)
  const stored = new Map([['vault', await vaultMeta(currentKey)]])
  globalThis.indexedDB = fakeVaultDatabase(stored)
  const licenses = () => [...stored.keys()].filter((id) => id !== 'vault')
  try {
    await assert.rejects(addLicense(staleKey, { name: 'Menu Image', pluginId: 'plugin:menu-image', licenseKey: 'sk_x' }), { name: 'VaultChangedError' })
    assert.equal(licenses().length, 0)
    const id = await addLicense(currentKey, { name: 'Menu Image', pluginId: 'plugin:menu-image', licenseKey: 'sk_x' })
    assert.deepEqual(licenses(), [id])
  } finally {
    globalThis.indexedDB = originalIndexedDB
  }
})

test('a vault reset and recreated between the key check and the write saves nothing', async () => {
  const { addLicense } = await import('./license-vault.js')
  const originalIndexedDB = globalThis.indexedDB
  const oldKey = await deriveLicenseVaultKey('old vault password', new Uint8Array(16), 1000)
  const newKey = await deriveLicenseVaultKey('new vault password', new Uint8Array(16), 1000)
  const stored = new Map([['vault', await vaultMeta(oldKey)]])
  const recreated = await vaultMeta(newKey, 'AQEBAQEBAQEBAQEBAQEBAQ==')
  // Transaction 1 is the verifier read; another tab resets and recreates the vault before
  // transaction 2, the write.
  globalThis.indexedDB = fakeVaultDatabase(stored, { beforeTransaction(n) {
    if (n === 2) { stored.clear(); stored.set('vault', recreated) }
  } })
  try {
    await assert.rejects(addLicense(oldKey, { name: 'Menu Image', pluginId: 'plugin:menu-image', licenseKey: 'sk_x' }), { name: 'VaultChangedError' })
    assert.deepEqual([...stored.keys()], ['vault'])
  } finally {
    globalThis.indexedDB = originalIndexedDB
  }
})

test('replacement targets one named key and preserves every other record', async () => {
  const { addLicense } = await import('./license-vault.js')
  const original = globalThis.indexedDB
  const key = await deriveLicenseVaultKey('synthetic master password', new Uint8Array(16), 1000)
  const stored = new Map([['vault', await vaultMeta(key)]])
  globalThis.indexedDB = fakeVaultDatabase(stored)
  try {
    const first = await addLicense(key, { name: 'Theme A', pluginId: 'theme:same', licenseKey: 'synthetic-a' })
    const second = await addLicense(key, { name: 'Theme B', pluginId: 'theme:same', licenseKey: 'synthetic-b' })
    const plugin = await addLicense(key, { name: 'Plugin', pluginId: 'plugin:same', licenseKey: 'synthetic-plugin' })
    const legacy = await addLicense(key, { name: 'Legacy', pluginId: 'same', licenseKey: 'synthetic-legacy' })
    const target = { ...stored.get(first) }
    const replacement = await addLicense(key, { name: 'Theme A', pluginId: 'theme:same', licenseKey: 'synthetic-new', replaceRecord: target })
    assert.deepEqual([...stored.keys()].sort(), ['vault', second, plugin, legacy, replacement].sort())
    await assert.rejects(addLicense(key, { name: 'Theme A', pluginId: 'theme:same', licenseKey: 'synthetic-stale', replaceRecord: target }), { name: 'LicenseChangedError' })
    await assert.rejects(addLicense(key, { name: 'Wrong package', pluginId: 'theme:other', licenseKey: 'synthetic-wrong', replaceRecord: stored.get(second) }), { name: 'LicenseChangedError' })
    assert.equal(stored.has(second), true)
  } finally { globalThis.indexedDB = original }
})

test('stale row Add rejects without overwriting another tab and ordinary Add never deletes', async () => {
  const { addLicense } = await import('./license-vault.js')
  const original = globalThis.indexedDB
  const key = await deriveLicenseVaultKey('synthetic master password', new Uint8Array(16), 1000)
  const stored = new Map([['vault', await vaultMeta(key)]])
  globalThis.indexedDB = fakeVaultDatabase(stored)
  try {
    const first = await addLicense(key, { name: 'First tab', pluginId: 'theme:same', licenseKey: 'synthetic-first', expectedPackageRecordIds: [] })
    await assert.rejects(addLicense(key, { name: 'Stale tab', pluginId: 'theme:same', licenseKey: 'synthetic-stale', expectedPackageRecordIds: [] }), { name: 'LicenseChangedError' })
    const second = await addLicense(key, { name: 'Named second', pluginId: 'theme:same', licenseKey: 'synthetic-second' })
    assert.deepEqual([...stored.keys()].sort(), ['vault', first, second].sort())
  } finally { globalThis.indexedDB = original }
})

for (const outcome of ['success', 'error']) {
  test(`a blocked reset waits for one real ${outcome} across panel sessions`, async () => {
    const vault = await import('./license-vault.js')
    const original = globalThis.indexedDB
    const request = { error: new Error('Storage unavailable') }
    let deletes = 0
    globalThis.indexedDB = { deleteDatabase() { deletes++; return request } }
    try {
      const results = []
      const reset = vault.resetLicenseVault()
      const done = reset.then(() => results.push('success'), () => results.push('error'))
      request.onblocked()
      await Promise.resolve()
      assert.deepEqual(results, [])
      assert.equal(vault.getResetState(), 'blocked')
      const states = []
      const unsubscribe = vault.subscribeReset(() => states.push(vault.getResetState()))
      assert.equal(vault.resetLicenseVault(), reset)
      assert.equal(deletes, 1)
      await assert.rejects(vault.createLicenseVault('synthetic password'), /reset/)
      await assert.rejects(vault.addLicense({}, { name: 'Test', pluginId: 'test', licenseKey: 'example' }), /reset/)
      request['on' + outcome]()
      await done
      assert.deepEqual(results, [outcome])
      assert.deepEqual(states, [outcome])
      unsubscribe()
      assert.equal(vault.getResetError(), outcome === 'error' ? 'Storage unavailable' : '')
      vault.clearResetResult()
      assert.equal(vault.getResetError(), '')
      assert.equal(vault.getResetState(), 'idle')
    } finally {
      globalThis.indexedDB = original
    }
  })
}
