import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')
const preview = readFileSync(new URL('./Preview.jsx', import.meta.url), 'utf8')

test('debug mode gates the log checkbox without overwriting the saved preference', () => {
  const log = app.split('id="wp-debug-log"')[1].split('/>')[0]
  assert.match(log, /disabled=\{!recipe.debug\}/)
  assert.match(log, /checked=\{recipe.debug && recipe.debugLog\}/)
  assert.match(app, /id="wp-debug"[^\n]*updateRecipe\(\{ debug: event.target.checked \}\)/)
  const checkbox = app.split('function Checkbox(')[1].split('\n}')[0]
  assert.match(checkbox, /type="checkbox"\s+disabled=\{disabled\}/)
})

test('dragging a ZIP shows where it stays', () => {
  assert.match(app, /Drop plugin & theme ZIPs<\/h2>\s*<p[^>]*>[^<]*privately in this browser/)
})

test('preview warns that it depends on the original tab', () => {
  assert.match(preview, /Keep the original Playground tab open while using this preview/)
})
