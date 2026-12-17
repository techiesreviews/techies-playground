import assert from 'node:assert/strict'
import test from 'node:test'
import { readMarkerLine } from './output-marker.js'

const marker = 'RESULT:'

test('reads the line after the last marker', () => {
  assert.equal(readMarkerLine('noise\nRESULT:{"ok":true}\nmore', marker), '{"ok":true}')
  assert.equal(readMarkerLine('RESULT:{"first":1}\nRESULT:{"second":2}\ntail', marker), '{"second":2}')
  assert.equal(readMarkerLine('RESULT:["a\\r\\n"]\r\nnext', marker), '["a\\r\\n"]')
  assert.equal(readMarkerLine('RESULT:value', marker), 'value')
  assert.equal(readMarkerLine('RESULT:', marker), '')
})

test('returns null when the marker is missing or the text is not a string', () => {
  assert.equal(readMarkerLine('no marker here', marker), null)
  assert.equal(readMarkerLine('', marker), null)
  assert.equal(readMarkerLine(null, marker), null)
  assert.equal(readMarkerLine(undefined, marker), null)
  assert.equal(readMarkerLine(42, marker), null)
  assert.equal(readMarkerLine({ text: 'RESULT:value' }, marker), null)
})
