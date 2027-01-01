import assert from 'node:assert/strict'
import test from 'node:test'
import * as persistence from './playground-persistence.js'

// Only the current callback can free the lock, by settling its promise.
function browserLocks() {
  let held = false
  const pending = []
  return {
    async request(name, options, use) {
      assert.equal(name, 'sites:one')
      assert.equal(options.steal, undefined)
      if (held && options.ifAvailable) return use(null)
      if (held) await new Promise((resolve, reject) => {
        pending.push(resolve)
        options.signal.addEventListener('abort', () => {
          const index = pending.indexOf(resolve)
          if (index >= 0) pending.splice(index, 1)
          reject(options.signal.reason)
        }, { once: true })
      })
      held = true
      try { await use({ name }) } finally { held = false; pending.shift()?.() }
    },
    get held() { return held },
    get waiting() { return pending.length > 0 },
  }
}

function open(locks, options = {}) {
  return persistence.requestSiteLock('sites:one', { locks, signal: new AbortController().signal, ...options })
}

test('a second launch needs permission and cannot mount until the holder finishes saving', async t => {
  const locks = browserLocks()
  const started = Promise.withResolvers()
  const saved = Promise.withResolvers()
  const events = []
  const first = await open(locks, { handOver: async () => {
    await persistence.finishSiteWrites({
      run: async () => events.push('request'),
      unmountOpfs: async path => { events.push(path); started.resolve(); await saved.promise },
    })
    events.push('close')
    first.release()
  } })
  t.after(() => first.release())
  assert.equal(await open(locks), 'busy')
  const second = open(locks, { takeOver: true })
  await started.promise
  assert.ok(locks.held && locks.waiting)
  saved.resolve()
  const holder = await second
  t.after(() => holder.release())
  assert.deepEqual(events, ['request', '/wordpress', 'close'])
  await holder.release()
  assert.equal(locks.held, false)
})

test('a failed final write leaves the original owner in place and permits a retry', async t => {
  const locks = browserLocks()
  let attempts = 0
  const first = await open(locks, { handOver: async () => {
    await persistence.finishSiteWrites({
      run: async () => {},
      unmountOpfs: async () => { if (!attempts++) throw new Error('full') },
    })
    first.release()
  } })
  t.after(() => first.release())
  assert.equal(await open(locks, { takeOver: true }), 'failed')
  assert.equal(await open(locks), 'busy')
  const second = await open(locks, { takeOver: true })
  await second.release()
  assert.equal(attempts, 2)
  assert.equal(locks.held, false)
})

test('timeout and cancel withdraw pending requests and never displace a silent owner', async t => {
  const locks = browserLocks()
  const first = await open(locks)
  t.after(() => first.release())
  assert.equal(await open(locks, { takeOver: true, timeoutMs: 20 }), 'timeout')
  const abort = new AbortController()
  const second = open(locks, { takeOver: true, signal: abort.signal })
  abort.abort()
  await assert.rejects(second, { name: 'AbortError' })
  assert.ok(locks.held && !locks.waiting)
  await first.release()
  assert.equal(locks.held, false)
})

test('a launch without Web Locks needs no permission', async () => {
  const lock = await open(undefined)
  await lock.release()
})

test('a reply ends the deadline even when saving takes longer than the wait for a reply', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const locks = browserLocks()
  const started = Promise.withResolvers()
  const saved = Promise.withResolvers()
  const first = await open(locks, { handOver: async () => {
    started.resolve()
    await saved.promise
    await first.release()
  } })
  t.after(() => first.release())
  let saving = false
  const second = open(locks, { takeOver: true, timeoutMs: 1000, onSaving: () => { saving = true } })
  await started.promise
  t.mock.timers.tick(16_000)
  saved.resolve()
  const holder = await second
  assert.notEqual(holder, 'timeout')
  t.after(() => holder.release())
  assert.ok(saving && locks.held)
})

test('the first tab can reclaim the lock if the requester cancels during the save', async t => {
  const locks = browserLocks()
  const started = Promise.withResolvers()
  const saved = Promise.withResolvers()
  const first = await open(locks, { handOver: async () => {
    started.resolve()
    await saved.promise
  } })
  t.after(() => first.release())
  const abort = new AbortController()
  const second = open(locks, { takeOver: true, signal: abort.signal })
  await started.promise
  abort.abort()
  await assert.rejects(second, { name: 'AbortError' })
  saved.resolve()
  const reclaimed = await first.transfer()
  t.after(() => reclaimed.release())
  assert.ok(locks.held && !locks.waiting)
  assert.equal(await open(locks), 'busy')
})

test('a closing tab that briefly holds the lock never confirms a transfer', async t => {
  const locks = browserLocks()
  const first = await open(locks)
  t.after(() => first.release())
  // The browser may grant a queued lock while tearing down its tab.
  const closing = locks.request('sites:one', { signal: new AbortController().signal }, async () => {
    await new Promise(resolve => setImmediate(resolve))
  })
  const reclaimed = await first.transfer()
  await closing
  assert.notEqual(reclaimed, 'busy')
  t.after(() => reclaimed.release())
  assert.ok(locks.held && !locks.waiting)
})

test('a successful transfer withdraws the first tab from the queue', async t => {
  const locks = browserLocks()
  const result = Promise.withResolvers()
  const first = await open(locks, { handOver: async () => result.resolve(first.transfer()) })
  t.after(() => first.release())
  const owner = await open(locks, { takeOver: true })
  t.after(() => owner.release())
  assert.equal(await result.promise, 'busy')
  assert.ok(locks.held && !locks.waiting)
  await owner.release()
  assert.equal(locks.held, false)
})

test('a tab that is starting or closing the site says so instead of announcing a save', async t => {
  const locks = browserLocks()
  let ready = false
  const first = await open(locks, { canHandOver: () => ready, handOver: () => first.release() })
  t.after(() => first.release())
  let saving = false
  const onSaving = () => { saving = true }
  assert.equal(await open(locks, { takeOver: true, onSaving }), 'not-ready')
  assert.equal(saving, false)
  assert.ok(locks.held && !locks.waiting)
  ready = true
  const second = await open(locks, { takeOver: true, onSaving })
  t.after(() => second.release())
  assert.ok(saving && locks.held)
})

test('a reclaimed site still says when it is not ready to move', async t => {
  const locks = browserLocks()
  const first = await open(locks, { canHandOver: () => false, handOver: () => assert.fail('nothing may move') })
  const reclaimed = await first.transfer()
  t.after(() => reclaimed.release())
  assert.equal(await open(locks, { takeOver: true }), 'not-ready')
})

test('a tab closed without saving tells the waiting tab before it lets go', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const locks = browserLocks()
  const failure = Promise.withResolvers()
  const released = Promise.withResolvers()
  const send = BroadcastChannel.prototype.postMessage
  let stopped = false
  t.mock.method(BroadcastChannel.prototype, 'postMessage', function (message) {
    if (message.type === 'failed') {
      failure.resolve(() => send.call(this, message))
      return
    }
    if (message.type === 'stopped') {
      stopped = true
      assert.equal(locks.waiting, false)
    }
    send.call(this, message)
  })
  const first = await open(locks, { handOver: async reportFailure => {
    await reportFailure()
    await first.release()
    released.resolve()
  } })
  t.after(() => first.release())
  const second = open(locks, { takeOver: true })
  const deliver = await failure.promise
  t.mock.timers.tick(100) // The browser has not delivered the failure yet.
  assert.ok(locks.held && locks.waiting)
  deliver()
  assert.equal(await second, 'failed')
  assert.ok(stopped, 'the requester confirms that it left the lock queue')
  await released.promise
  const retry = await open(locks, { takeOver: true })
  await retry.release()
})

test('a missing acknowledgement after discard cannot keep the site locked forever', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const locks = browserLocks()
  const send = BroadcastChannel.prototype.postMessage
  t.mock.method(BroadcastChannel.prototype, 'postMessage', function (message) {
    if (message.type === 'stopped') message = { ...message, requestId: 'unrelated' }
    send.call(this, message)
  })
  const first = await open(locks, { timeoutMs: 1000, handOver: async reportFailure => {
    await reportFailure()
    await first.release()
  } })
  t.after(() => first.release())
  assert.equal(await open(locks, { takeOver: true }), 'failed')
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(locks.held && !locks.waiting)
  t.mock.timers.tick(1000)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(locks.held, false)
})

test('cancelling during a save lets the holder release promptly if the save then fails', { timeout: 2000 }, async t => {
  const locks = browserLocks()
  const started = Promise.withResolvers()
  const saveFailed = Promise.withResolvers()
  const released = Promise.withResolvers()
  const stopped = Promise.withResolvers()
  const send = BroadcastChannel.prototype.postMessage
  t.mock.method(BroadcastChannel.prototype, 'postMessage', function (message) {
    if (message.type === 'ready') {
      this.addEventListener('message', ({ data }) => {
        if (data.type === 'stopped' && data.requestId === message.requestId) stopped.resolve()
      })
    }
    send.call(this, message)
  })
  const first = await open(locks, { timeoutMs: 10_000, handOver: async reportFailure => {
    started.resolve()
    await saveFailed.promise
    await reportFailure()
    await first.release()
    released.resolve()
  } })
  t.after(() => first.release())
  const abort = new AbortController()
  const second = open(locks, { takeOver: true, signal: abort.signal })
  await started.promise
  abort.abort()
  await assert.rejects(second, { name: 'AbortError' })
  await stopped.promise
  assert.ok(locks.held && !locks.waiting, 'the save still holds the site')
  saveFailed.resolve()
  await released.promise
  assert.equal(locks.held, false)
})
