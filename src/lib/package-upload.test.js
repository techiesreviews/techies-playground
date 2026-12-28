import test from 'node:test'
import assert from 'node:assert/strict'
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js'
import { detectPackageType, registerPackageDrop } from './package-upload.js'

async function archive(entries, name = 'package.zip') {
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false })
  for (const [path, content] of Object.entries(entries)) await writer.add(path, new TextReader(content))
  return new File([await writer.close()], name)
}

test('detects plugins and classic/block themes from headers, regardless of ZIP filename', async () => {
  assert.equal(await detectPackageType(await archive({ 'thing/main.php': '<?php\n/* Plugin Name: Example */' }, 'theme.zip')), 'plugin')
  assert.equal(await detectPackageType(await archive({ 'thing/style.css': '/*\nTheme Name: Example\n*/', 'thing/theme.json': '{}' })), 'theme')
  assert.equal(await detectPackageType(await archive({ 'style.css': '/* Theme Name: Flat theme */' })), 'theme')
})

test('rejects invalid, unrelated, nested and ambiguous archives', async () => {
  await assert.rejects(detectPackageType(new File(['no'], 'bad.zip')), /signature/)
  for (const entries of [
    { 'readme.txt': 'hello' },
    { 'bundle/plugin/main.php': '<?php\n/* Plugin Name: Nested */' },
    { 'plugin/main.php': '<?php\n/* Plugin Name: Example */', 'theme/style.css': '/* Theme Name: Example */' },
    { '__MACOSX/main.php': '/* Plugin Name: Metadata */' },
  ]) await assert.rejects(detectPackageType(await archive(entries)), /one installable/)
})

test('global drops preserve file batches, ignore text and clean up listeners', () => {
  const target = new EventTarget()
  const active = []
  const batches = []
  const cleanup = registerPackageDrop(target, { onActive: (value) => active.push(value), onFiles: (files) => batches.push(files) })
  function fire(type, files = [], types = ['Files'], relatedTarget = target) {
    const event = new Event(type, { cancelable: true })
    Object.assign(event, { dataTransfer: { files, types }, relatedTarget })
    target.dispatchEvent(event)
    return event
  }
  assert.equal(fire('dragover', [], ['text/plain']).defaultPrevented, false)
  fire('dragenter')
  fire('dragenter')
  fire('dragleave')
  assert.equal(active.at(-1), true)
  const files = Array.from({ length: 150 }, (_, index) => new File(['zip'], `${index}.zip`))
  assert.equal(fire('drop', files).defaultPrevented, true)
  assert.deepEqual(batches, [files])
  assert.equal(active.at(-1), false)
  fire('dragenter')
  fire('dragleave', [], ['Files'], null)
  assert.equal(active.at(-1), false)
  cleanup()
  assert.equal(fire('drop', files).defaultPrevented, false)
  assert.equal(batches.length, 1)
})

test('drop queue uses the current importer after startup and recovers after a failed upload', async () => {
  const { createPackageUploadQueue } = await import('./package-upload.js')
  const seen = []
  const errors = []
  let ready = false
  let importer = async (files) => { seen.push([files, ready]) }
  const enqueue = createPackageUploadQueue(() => importer, (error) => errors.push(error.message))
  await enqueue(['during-startup'])
  ready = true
  importer = async (files) => { seen.push([files, ready]); if (files[0] === 'failure') throw new Error('Closed site') }
  await enqueue(['after-startup'])
  await enqueue(['failure'])
  await enqueue(['next-drop'])
  assert.deepEqual(seen, [[['during-startup'], false], [['after-startup'], true], [['failure'], true], [['next-drop'], true]])
  assert.deepEqual(errors, ['Closed site'])
})

test('runtime ZIP control names progress and failures on the control', async () => {
  const { uploadControlLabel } = await import('./package-upload.js')
  assert.equal(uploadControlLabel('idle'), 'Add ZIPs')
  assert.equal(uploadControlLabel('uploading'), 'Uploading')
  assert.equal(uploadControlLabel('installing'), 'Installing')
  assert.equal(uploadControlLabel('failed'), 'Upload failed')
  assert.equal(uploadControlLabel('complete'), 'Added')
})

test('runtime upload distinguishes saved packages from plugins applied to the site', async () => {
  const { liveUploadOutcome, uploadControlLabel } = await import('./package-upload.js')
  assert.equal(liveUploadOutcome({ failures: [], hasClient: false, pluginCount: 1 }), 'saved')
  assert.equal(liveUploadOutcome({ failures: [], hasClient: true, pluginCount: 0 }), 'saved')
  assert.equal(liveUploadOutcome({ failures: ['invalid ZIP'], hasClient: true, pluginCount: 0 }), 'failed')
  assert.equal(liveUploadOutcome({ failures: [], hasClient: true, pluginCount: 1 }), 'complete')
  assert.equal(uploadControlLabel('saved'), 'Saved for next start')
})

test('queued ZIPs keep their original site and draft through every wait', async () => {
  const { createPackageUploadQueue } = await import('./package-upload.js')
  let target = { launch: 1, client: {}, draft: {} }
  const saved = [], applied = [], errors = []
  let release
  const pause = new Promise((resolve) => { release = resolve })
  const enqueue = createPackageUploadQueue(() => async (files, isCurrent) => {
    for (const file of files) {
      await pause
      saved.push(file)
      if (isCurrent()) applied.push(file)
      if (file === 'third') target = { ...target, draft: {} }
      if (file === 'fifth') target = { ...target, client: {} }
    }
  }, (error) => errors.push(error.message), () => target)
  enqueue(['first'])
  await Promise.resolve()
  enqueue(['second'])
  target = { ...target, launch: 2 }
  release()
  await enqueue(['third', 'fourth'])
  await enqueue(['fifth', 'sixth'])
  await enqueue(['last'])
  assert.deepEqual(saved, ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'last'])
  assert.deepEqual(applied, ['third', 'fifth', 'last'])
  assert.deepEqual(errors, [])
})
