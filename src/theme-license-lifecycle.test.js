import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { transformSync } from 'esbuild'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { licenseRecordLabel } from './lib/license-list.js'

const source = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')
const licensePanel = readFileSync(new URL('./LicensePanel.jsx', import.meta.url), 'utf8')
const form = licensePanel.slice(licensePanel.indexOf('function AddKeyForm('), licensePanel.indexOf('export function KeyPlusIcon('))
const compiled = transformSync(`${form}\nglobalThis.Form = AddKeyForm`, { loader: 'jsx' }).code
const manager = licensePanel.slice(licensePanel.indexOf('function LicenseManager('), licensePanel.indexOf('function LicenseFillLine('))
const compiledManager = transformSync(`${manager}\nglobalThis.Form = LicenseManager`, { loader: 'jsx' }).code
const rows = ['a', 'b'].map(id => ({ id, name: 'Private name', pluginId: 'theme:same', createdAt: '2026-12-15' }))
function mount(readMetadata, initial = rows, manager = false) {
  let reset = 'idle', statusReads = 0
  let focused, rejectSave = false, writeGate, managerOpen = false
  const values = [], effects = [], subscribers = new Set()
  let cursor, pending, key = null, cancelled = false, records = initial, saved
  const context = {
    AbortController, window: new EventTarget(), useLayoutEffect() {},
    KeyIcon: () => null, XMarkIcon: () => null, LockOpenIcon: () => null,
    document: { addEventListener() {}, removeEventListener() {}, getElementById: id => id === 'license-manager-title' && managerOpen },
    React, Error, inputClassName: '', licenseRecordLabel, LockClosedIcon: () => null,
    Select: ({ children, ...props }) => React.createElement('select', props, children),
    useState(initial) { const i = cursor++; if (!(i in values)) values[i] = typeof initial === 'function' ? initial() : initial; return [values[i], next => { values[i] = next; }] },
    useRef(initial) { const [ref] = context.useState({ current: initial }); return ref },
    subscribeReset() {}, getResetState: () => reset, getResetError: () => reset === 'error' ? 'Storage unavailable' : '', clearResetResult() { reset = 'idle' }, useSyncExternalStore: (_, read) => read(),
    useEffect(fn, deps) { const i = cursor++; if (!deps || !effects[i] || deps.some((v, j) => v !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: fn() } }) },
    subscribeVaultSession(fn) { subscribers.add(fn); return () => subscribers.delete(fn) },
    isVaultSessionUnlocked: () => Boolean(key), getVaultSessionKey: () => key,
    getLicenseVaultStatus: async () => { statusReads++; return { initialized: !manager } }, listLicenseMetadata: readMetadata || (async () => records),
    unlockVaultSessionIfCurrent: async () => { throw new Error('The master password is incorrect.') },
    addLicense: async (_, data) => {
      if (writeGate) await writeGate
      if (rejectSave) throw Object.assign(new Error('Saved keys changed.'), { name: 'LicenseChangedError' })
      saved = data
    }, saveIfCurrent: async (fn, current) => { await fn(); return current() },
  }
  runInNewContext(manager ? compiledManager : compiled, context)
  const props = { plugin: { id: 'same', label: 'Package' }, kind: 'theme', keyRecords: initial, onCancel: () => { cancelled = true }, onSaved: () => {}, onSavedElsewhere: () => {} }
  function render() { cursor = 0; pending = []; const tree = context.Form(props)
    for (const field of [...nodes(tree, 'input'), ...nodes(tree, 'button')]) {
      if (field.props.ref) field.props.ref.current = { focus() { focused = field.props.id || field.props.children } }
    }
    pending.forEach(fn => fn()); return tree }
  async function settle() { for (let i = 0; i < 6; i++) { render(); await Promise.resolve() } return render() }
  function nodes(tree, type) { if (!tree || typeof tree !== 'object') return []; return [...(tree.type === type ? [tree] : []), ...React.Children.toArray(tree.props?.children).flatMap(child => nodes(child, type))] }
  return { settle, nodes, reset(state) { reset = state }, statusReads: () => statusReads,
    failStorage() {
      context.addLicense = async () => { throw new Error('Storage unavailable.') }
      context.listLicenseMetadata = async () => { throw new Error('Read failed.') }
    },
    useThemeCancel() {
      const row = source.slice(source.indexOf('addingKey={addingThemeKeyFor'))
      const cancel = row.slice(row.indexOf('onCancelKey={') + 'onCancelKey={'.length, row.indexOf('onKeySaved=')).trim().slice(0, -1)
      props.onCancel = runInNewContext('(' + cancel + ')', {
        theme: props.plugin, setAddingThemeKeyFor: () => { cancelled = true },
        window: { requestAnimationFrame: fn => queueMicrotask(fn) },
        document: { getElementById: id => id === 'license-manager-title' ? managerOpen : { focus: () => { focused = id } } },
      })
    },
    openManager() { managerOpen = true; focused = 'manager' },
    inlineUnlock(gate) {
      writeGate = gate
      context.unlockVaultSessionIfCurrent = async () => { this.session({}); return true }
    },
    focused: () => focused, conflict(next) {
    rejectSave = true
    records = next
    props.onSavedElsewhere = () => { props.keyRecords = next; props.onCancel = () => { cancelled = true } }
  }, html: tree => renderToStaticMarkup(tree), setRecords: next => { records = next }, session(next) { key = next; subscribers.forEach(fn => fn()) }, cancelled: () => cancelled, saved: () => saved }
}
test('mounted replacement accepts shared unlock and saves selected key without another password', async () => {
  const m = mount(); await m.settle(); m.session({}); let tree = await m.settle()
  assert.ok(m.html(tree).includes('Key to replace'))
  assert.ok(!m.html(tree).includes('Master password'))
  // Select is a function component in this hook-level mounted harness.
  const chooser = find(tree, node => node.props?.label === 'Key to replace'); chooser.props.onChange({ target: { value: 'b' } })
  m.nodes(tree, 'input').find(node => node.props.id.endsWith('-key')).props.onChange({ target: { value: 'synthetic replacement' } })
  tree = await m.settle(); await m.nodes(tree, 'button')[0].props.onClick()
  assert.equal(m.saved().replaceRecord.id, 'b')
})
function find(tree, predicate) { if (!tree || typeof tree !== 'object') return; if (predicate(tree)) return tree; for (const child of React.Children.toArray(tree.props?.children)) { const found = find(child, predicate); if (found) return found } }
test('mounted replacement closes on reset notification even when already locked', async () => {
  const m = mount(); await m.settle(); m.session(null); await m.settle(); assert.ok(m.cancelled())
})
test('mounted replacement never renders records absent from recreated vault', async () => {
  const m = mount(); await m.settle(); m.setRecords([]); m.session({}); const tree = await m.settle()
  assert.ok(!m.html(tree).includes('Private name')); assert.ok(m.cancelled())
})
test('duplicate labels put visible distinguishing number first', () => {
  assert.match(licenseRecordLabel(rows[0], rows), /^1 · /)
  assert.match(licenseRecordLabel(rows[1], rows), /^2 · /)
})

test('late metadata from an old session cannot reveal names after lock and recreation', async () => {
  let finish
  const pending = new Promise(resolve => { finish = resolve })
  const m = mount(() => pending)
  await m.settle(); m.session({}); await m.settle()
  m.session(null); m.session({}); finish(rows)
  const tree = await m.settle()
  assert.ok(m.cancelled())
  assert.ok(!m.html(tree).includes('Private name'))
  assert.equal(m.saved(), undefined)
})
test('same IDs with changed metadata fail membership before names render', async () => {
  const m = mount(); await m.settle()
  m.setRecords(rows.map(row => ({ ...row, name: 'New vault name' })))
  m.session({}); const tree = await m.settle()
  assert.ok(m.cancelled())
  assert.ok(!m.html(tree).includes('Private name'))
})

for (const initial of [[], rows.slice(0, 1)]) {
  const action = initial.length ? 'Replace' : 'Add'
  test(action + ' focuses the key field after metadata verification', async () => {
    const m = mount(undefined, initial)
    m.session({})
    await m.settle()
    assert.equal(m.focused(), 'add-key-theme-same-key')
  })
  test(action + ' preserves the failed save warning after parent refresh', async () => {
    const m = mount(undefined, initial)
    m.session({})
    let tree = await m.settle()
    m.nodes(tree, 'input')[0].props.onChange({ target: { value: 'synthetic' } })
    tree = await m.settle()
    m.conflict([rows[1]])
    await m.nodes(tree, 'button')[0].props.onClick()
    tree = await m.settle()
    assert.equal(m.cancelled(), false)
    assert.match(m.html(tree), /Saved keys changed/)
    assert.equal(m.saved(), undefined)
  })
}
test('shared unlock clears a previous password failure', async () => {
  const m = mount()
  let tree = await m.settle()
  await m.nodes(tree, 'button')[0].props.onClick()
  assert.match(m.html(await m.settle()), /password is incorrect/)
  m.session({})
  tree = await m.settle()
  assert.match(m.html(tree), /Key to replace/)
  assert.doesNotMatch(m.html(tree), /password is incorrect/)
})

for (const initial of [[], rows.slice(0, 1)]) {
  const action = initial.length ? 'Replace' : 'Add'
  test(action + ' shows a delayed rejection when the save unlocks the vault', async () => {
    const m = mount(undefined, initial)
    const gate = Promise.withResolvers()
    m.inlineUnlock(gate.promise)
    const form = await m.settle()
    for (const input of m.nodes(form, 'input')) input.props.onChange({ target: { value: 'synthetic' } })
    const ready = await m.settle()
    m.conflict([rows[1]])
    const saving = m.nodes(ready, 'button')[0].props.onClick()
    await m.settle()
    gate.resolve()
    await saving
    const result = await m.settle()
    assert.equal(m.cancelled(), false)
    assert.match(m.html(result), /Saved keys changed/)
    assert.equal(m.saved(), undefined)
  })
  test(action + ' leaves focus in Licenses during shared unlock', async () => {
    const m = mount(undefined, initial)
    await m.settle()
    m.openManager()
    m.session({})
    await m.settle()
    assert.equal(m.focused(), 'manager')
  })
}

for (const initial of [[], rows.slice(0, 1)]) {
  const action = initial.length ? 'Replace' : 'Add'
  for (const locked of [false, true]) {
    test(action + ' retains a storage failure after a failed read, locked=' + locked, async () => {
      const m = mount(undefined, initial)
      if (locked) m.inlineUnlock(Promise.resolve())
      else m.session({})
      const form = await m.settle()
      for (const input of m.nodes(form, 'input')) input.props.onChange({ target: { value: 'synthetic' } })
      const ready = await m.settle()
      m.failStorage()
      await m.nodes(ready, 'button')[0].props.onClick()
      const result = await m.settle()
      assert.equal(m.cancelled(), false)
      assert.match(m.html(result), /Your key was not saved/)
      assert.doesNotMatch(m.html(result), /synthetic/)
      assert.equal(m.saved(), undefined)
    })
  }
  test(action + ' stale cancellation keeps focus in Licenses', async () => {
    const m = mount(undefined, initial)
    m.useThemeCancel()
    await m.settle()
    m.openManager()
    m.setRecords([rows[1]])
    m.session({})
    await m.settle()
    assert.equal(m.cancelled(), true)
    assert.equal(m.focused(), 'manager')
  })
}

test('cancel restores the theme button when Licenses is closed', async () => {
  const m = mount(undefined, [])
  m.useThemeCancel()
  const form = await m.settle()
  m.nodes(form, 'button').at(-1).props.onClick()
  await Promise.resolve()
  assert.equal(m.focused(), 'add-theme-key-button-same')
})

test('the manager waits for reset, then separates the result from the new form and reads status once', async () => {
  const panel = mount(undefined, [], true)
  panel.reset('blocked')
  const waiting = panel.html(await panel.settle())
  assert.match(waiting, /The reset will finish when you close the other Playground tabs/)
  assert.doesNotMatch(waiting, /<form|<input/)
  assert.equal(panel.statusReads(), 0)
  panel.reset('success')
  const finished = panel.html(await panel.settle())
  assert.equal(panel.statusReads(), 1)
  assert.match(finished, /<div class="[^"]*grid gap-4[^"]*"><p role="status" class="[^"]*text-base\/7[^"]*sm:text-sm\/6[^"]*">Vault reset complete[.]<\/p><form/)
})

test('Add key waits for a blocked reset without opening the vault', async () => {
  const form = mount(undefined, [])
  form.reset('blocked')
  const waiting = form.html(await form.settle())
  assert.match(waiting, /The reset will finish when you close the other Playground tabs/)
  assert.doesNotMatch(waiting, /<input/)
  assert.equal(form.statusReads(), 0)
})

test('Cancel and Escape close Add key while a reset waits for another tab', async () => {
  for (const close of [
    (form, tree) => form.nodes(tree, 'button')[0].props.onClick(),
    (form, tree) => tree.props.onKeyDown({ key: 'Escape', preventDefault() {} }),
  ]) {
    const form = mount(undefined, [])
    form.reset('blocked')
    const tree = await form.settle()
    assert.equal(form.focused(), 'Cancel', 'Escape only works while focus is inside')
    assert.match(form.nodes(tree, 'button')[0].props.className, /\bmin-h-11\b/)
    assert.equal(form.cancelled(), false)
    close(form, tree)
    assert.equal(form.cancelled(), true)
  }
})

test('the manager retains the browser reason after it consumes the reset result', async () => {
  const panel = mount(undefined, [], true)
  panel.reset('error')
  assert.match(panel.html(await panel.settle()), /The vault could not be reset[.] Storage unavailable/)
  assert.equal(panel.statusReads(), 1)
})
