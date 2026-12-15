import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')
test('theme rows use the shared encrypted key form with theme identity and manual activation', () => {
  const row = source.slice(source.indexOf('function ThemeRow('), source.indexOf('function LaunchSummary('))
  assert.match(row, /<KeyPlusIcon/)
  assert.match(row, /<AddKeyForm[^>]*kind="theme"/)
  assert.match(row, /Copy key in Licenses/)
  assert.match(source, /pluginId: `\$\{kind\}:\$\{plugin.id\}`/)
  assert.match(source, /keySaved=\{savedKeyPackages.has\(`theme:\$\{theme.id\}`\)\}/)
  assert.match(source, /addingThemeKeyFor === theme.id/)
})
