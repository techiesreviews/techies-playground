import assert from 'node:assert/strict'
import test from 'node:test'
import {
  LICENSE_LIST_READ_ERROR,
  LICENSE_LIST_RETRY_ERROR,
  UNREAD_LICENSE_LIST,
  keyCounts,
  licenseListBlocksLaunch,
  licenseListUnavailable,
} from './license-list.js'

test('TOOLS-438: the list starts unread and blocks a setup with uploaded plugins', () => {
  assert.deepEqual(UNREAD_LICENSE_LIST, { records: null, error: '', loading: true })
  assert.equal(licenseListUnavailable(UNREAD_LICENSE_LIST), true)
  assert.equal(licenseListBlocksLaunch({ plugins: ['a'] }, UNREAD_LICENSE_LIST), true)
  assert.ok(Object.isFrozen(UNREAD_LICENSE_LIST), 'state updates make new objects instead of changing the shared start state')
})

test('TOOLS-438: launch waits for the list only when the setup has uploaded plugins, for every list state', () => {
  const cases = [
    [{ records: null, error: '', loading: false }, true],
    [{ records: [], error: '', loading: true }, true],
    [{ records: [], error: 'read failed', loading: false }, true],
    [{ records: [], error: '', loading: false }, false],
  ]
  for (const [list, expectedBlocked] of cases) {
    assert.equal(licenseListUnavailable(list), expectedBlocked)
    assert.equal(licenseListBlocksLaunch({ plugins: [] }, list), false)
    assert.equal(licenseListBlocksLaunch({ plugins: ['a'] }, list), expectedBlocked)
  }
  assert.equal(licenseListBlocksLaunch(undefined, { records: null, error: '', loading: false }), false)
})

test('TOOLS-438: key counts show an unknown saved count while unread and exact counts once read', () => {
  const recipe = { plugins: ['sample-plugin', 'second-plugin'] }
  assert.deepEqual(keyCounts(recipe, null), { total: 2, saved: null })
  assert.deepEqual(keyCounts(recipe, new Set()), { total: 2, saved: 0 })
  assert.deepEqual(keyCounts(recipe, new Set(['plugin:sample-plugin'])), { total: 2, saved: 1 })
})

test('TOOLS-438: a failed retry has its own message so the user sees the retry happened', () => {
  assert.ok(LICENSE_LIST_READ_ERROR)
  assert.ok(LICENSE_LIST_RETRY_ERROR)
  assert.notEqual(LICENSE_LIST_READ_ERROR, LICENSE_LIST_RETRY_ERROR)
})

test('TOOLS-623: selected uploaded theme counts separately from the identical plugin slug', () => {
  const recipe = { plugins: ['same'], theme: 'same' }
  assert.deepEqual(keyCounts(recipe, new Set(['plugin:same'])), { total: 2, saved: 1 })
  assert.deepEqual(keyCounts(recipe, new Set(['theme:same'])), { total: 2, saved: 1 })
  assert.deepEqual(keyCounts(recipe, new Set(['theme:other'])), { total: 2, saved: 0 })
  assert.deepEqual(keyCounts({ plugins: [], repositoryTheme: 'same' }, new Set(['theme:same'])), { total: 0, saved: 0 })
})


test('duplicate labels use date, time and a stable unique fallback without secrets', async () => {
  const { licenseRecordLabel } = await import('./license-list.js')
  const rows = ['b', 'a'].map(id => ({ id, name: 'Same', pluginId: 'theme:same', createdAt: '2026-12-15T10:00:00.000Z', licenseKey: 'secret' }))
  const labels = rows.map(row => licenseRecordLabel(row, rows))
  assert.notEqual(labels[0], labels[1])
  assert.ok(labels.every(label => label.includes('2026-12-15') && label.includes('10:00:00') && !label.includes('secret')))
  assert.equal(licenseRecordLabel(rows[0], [...rows].reverse()), labels[0])
  assert.equal(licenseRecordLabel({ ...rows[0], name: 'Unique' }, rows), 'Unique')
})
