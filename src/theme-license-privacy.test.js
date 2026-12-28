import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { transformSync } from 'esbuild'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { licenseRecordLabel } from './lib/license-list.js'

const licensePanel = readFileSync(new URL('./LicensePanel.jsx', import.meta.url), 'utf8')
const form = licensePanel.slice(licensePanel.indexOf('function AddKeyForm('), licensePanel.indexOf('export function KeyPlusIcon('))
const compiled = transformSync(`${form}\n globalThis.Form = AddKeyForm`, { loader: 'jsx', jsx: 'transform' }).code
function renderForm(unlocked) {
  let state = 0
  const key = unlocked ? {} : null
  const context = {
    React, inputClassName: '', licenseRecordLabel,
    getVaultSessionKey: () => key, subscribeReset() {}, getResetState: () => 'idle', useSyncExternalStore: (_, read) => read(), subscribeVaultSession: () => {}, isVaultSessionUnlocked: () => unlocked,
    useState: initial => [state++ === 0 ? key : state === 2 ? (unlocked ? 'unlocked' : 'locked') : typeof initial === 'function' ? initial() : initial, () => {}],
    useRef: value => ({ current: value }), useEffect: () => {}, LockClosedIcon: () => null,
    Select: ({ children, ...props }) => React.createElement('select', props, children),
  }
  runInNewContext(compiled, context)
  const records = ['a', 'b'].map(id => ({ id, name: 'Private saved name', pluginId: 'theme:same', createdAt: '2026-12-15T10:00:00Z' }))
  return renderToStaticMarkup(React.createElement(context.Form, { plugin: { id: 'same', label: 'Package' }, kind: 'theme', keyRecords: records }))
}

test('locked replacement does not render private names or chooser anywhere in DOM', () => {
  const html = renderForm(false)
  assert.ok(!html.includes('Private saved name'))
  assert.ok(!html.includes('<select'))
  assert.ok(html.includes('Unlock vault'))
})
test('unlocked duplicate replacement choices remain distinct and match manager labels', () => {
  const html = renderForm(true)
  assert.ok(html.includes('1 · Private saved name · 2026-12-15T10:00:00Z'))
  assert.ok(html.includes('2 · Private saved name · 2026-12-15T10:00:00Z'))
})
