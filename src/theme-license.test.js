import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')
const licensePanel = readFileSync(new URL('./LicensePanel.jsx', import.meta.url), 'utf8')
test('theme rows use the shared encrypted key form with theme identity and manual activation', () => {
  const row = source.slice(source.indexOf('function ThemeRow('), source.indexOf('function LaunchSummary('))
  assert.match(row, /<KeyPlusIcon/)
  assert.match(row, /<AddKeyForm[^>]*kind="theme"/)
  assert.match(row, /Copy key in Licenses/)
  assert.match(licensePanel, /pluginId: `\$\{kind\}:\$\{plugin.id\}`/)
  assert.match(source, /keySaved=\{savedKeyPackages.has\(`theme:\$\{theme.id\}`\)\}/)
  assert.match(source, /addingThemeKeyFor === theme.id/)
})

test('theme replacement captures named records instead of blanket package deletion', () => {
  assert.match(source, /keyRecords=\{\(licenseRecords \|\| \[\]\)\.filter/)
  assert.match(licensePanel, /const \[openingRecords\] = useState/)
  assert.match(licensePanel, /label="Key to replace"/)
  assert.doesNotMatch(source + licensePanel, /replacePackage/)
})

test('all theme recipe changes close forms, and narrow mouse rows wrap', () => {
  assert.match(source, /useEffect\(\(\) => \{ setAddingThemeKeyFor\(''\) \}, \[recipe.theme, recipe.repositoryTheme\]\)/)
  const row = source.slice(source.indexOf('function ThemeRow('), source.indexOf('function LaunchSummary('))
  assert.match(row, /last:pb-0 flex-wrap/)
})

test('manager uses visible trigger, viewport positioning and package kinds in controls', () => {
  assert.match(source, /licenseManagerAnchorRef.current = event.currentTarget/)
  assert.match(source, /anchorRef=\{licenseManagerAnchorRef\}/)
  assert.match(licensePanel, /panelRef.current\?\.querySelector\('button, input'\)\?\.focus\(\)/)
  assert.match(licensePanel, /aria-label=\{`Delete \$\{licenseRecordLabel\(record, records\)\} \(\$\{record.pluginId.startsWith/)
  assert.doesNotMatch(source + licensePanel, /className=\{`license-popover-anchor/)
})
