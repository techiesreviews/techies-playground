import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { assembleRelease, checkSite, findLiveCommit, useRelease } from './launcher-release.mjs'

const OLD = 'a'.repeat(40)
const NEW = 'b'.repeat(40)

async function folder(t, files) {
  const dir = await mkdtemp(path.join(tmpdir(), 'launcher-release-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true })
    await writeFile(path.join(dir, name), text)
  }
  return dir
}
const page = (name) => `<!doctype html><script type="module" src="/assets/${name}.js"></script>`
const oldFiles = { 'index.html': page('index-old'), 'assets/index-old.js': 'old()', 'assets/same.css': 'a{}', 'recipes/starter.json': '1' }
const newFiles = { 'index.html': page('index-new'), 'assets/index-new.js': 'new()', 'assets/same.css': 'a{}', 'recipes/starter.json': '2' }

async function release(t, before = oldFiles, after = newFiles) {
  const out = path.join(await folder(t, {}), 'release')
  await assembleRelease({ oldDir: await folder(t, before), newDir: await folder(t, after), oldCommit: OLD, newCommit: NEW, out })
  return out
}
const read = (...parts) => readFile(path.join(...parts), 'utf8')

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html' }
// A stand-in for the launcher Worker: a missing file answers 200 with the page, as the real one does.
function site(dirFor) {
  let request = 0
  return async (url) => {
    const dir = dirFor(request++)
    const name = new URL(url).pathname.slice(1) || 'index.html'
    try {
      return new Response(await readFile(path.join(dir, name)), { headers: { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream' } })
    } catch {
      return new Response(await readFile(path.join(dir, 'index.html')), { headers: { 'content-type': 'text/html' } })
    }
  }
}
// Time moves only when the check waits.
function clock() {
  let time = 0
  return { now: () => time, sleep: async (ms) => { time += ms } }
}
const check = (dir, fetcher, options = {}) => checkSite({ url: 'https://launcher.test', dir, fetcher, log() {}, steady: 0, limit: 60, ...clock(), ...options })

test('both steps hold the old and the new named files, and only the page changes', async (t) => {
  const out = await release(t)
  for (const step of ['bridge', 'final']) {
    assert.equal(await read(out, step, 'assets/index-old.js'), 'old()')
    assert.equal(await read(out, step, 'assets/index-new.js'), 'new()')
  }
  assert.equal(await read(out, 'bridge/index.html'), oldFiles['index.html'])
  assert.equal(await read(out, 'final/index.html'), newFiles['index.html'])
  assert.equal(await read(out, 'bridge/recipes/starter.json'), '1')
  assert.equal(await read(out, 'final/recipes/starter.json'), '2')
  assert.deepEqual(JSON.parse(await read(out, 'bridge/release.json')), { commit: OLD })
  assert.deepEqual(JSON.parse(await read(out, 'final/release.json')), { commit: NEW })
})

test('a release stops on conflicting, missing or linked files', async (t) => {
  await assert.rejects(release(t, oldFiles, { ...newFiles, 'assets/same.css': 'b{}' }), /assets\/same\.css differs/)
  await assert.rejects(release(t, { 'assets/index-old.js': 'old()' }), /index\.html is missing/)
  await assert.rejects(release(t, { ...oldFiles, 'index.html': page('gone') }), /assets\/gone\.js, which the build does not hold/)
  await assert.rejects(release(t, oldFiles, { ...newFiles, 'release.json': '{}' }), /release\.json/)
  const linked = await folder(t, oldFiles)
  await symlink('/etc/hostname', path.join(linked, 'assets/linked.js'))
  await assert.rejects(assembleRelease({ oldDir: linked, newDir: await folder(t, newFiles), oldCommit: OLD, newCommit: NEW, out: path.join(linked, 'out') }), /linked\.js is not a plain file/)
})

test('a missing script that answers 200 with the page fails the check', async (t) => {
  const out = await release(t)
  const incomplete = await folder(t, oldFiles)
  await assert.rejects(check(path.join(out, 'bridge'), site(() => incomplete)), /assets\/index-new\.js came as text\/html/)
})

test('mixed versions reset the count until every file stays right', async (t) => {
  const out = await release(t)
  const bridge = path.join(out, 'bridge')
  const old = await folder(t, oldFiles)
  const count = Object.keys({ ...oldFiles, ...newFiles }).length + 1
  // Rounds 1 and 2 are clean, round 3 reaches a server with the old version, the rest are clean.
  const rounds = await check(bridge, site((n) => Math.floor(n / count) === 2 ? old : bridge))
  assert.equal(rounds, 6)
  await assert.rejects(check(bridge, site((n) => Math.floor(n / count) % 3 === 2 ? old : bridge)), /not clean/)
})

test('the check lasts as long as asked, also when every round is clean', async (t) => {
  const bridge = path.join(await release(t), 'bridge')
  const time = clock()
  await check(bridge, site(() => bridge), { steady: 300, limit: 900, ...time })
  assert.ok(time.now() >= 300_000)
})

test('the check compares contents, status and only the files asked for', async (t) => {
  const bridge = path.join(await release(t), 'bridge')
  const changed = await folder(t, { ...oldFiles, ...newFiles, 'index.html': oldFiles['index.html'], 'assets/index-old.js': 'other()' })
  await assert.rejects(check(bridge, site(() => changed)), /assets\/index-old\.js has other contents/)
  await check(bridge, site(() => changed), { only: ['index.html'] })
  await assert.rejects(check(bridge, async () => new Response('', { status: 404 })), /answered 404/)
  await assert.rejects(check(bridge, async () => { throw new Error('offline') }), /offline/)
  // Followed, this redirect would end at the right contents.
  const redirected = async (url, options) => options.redirect === 'manual'
    ? new Response(null, { status: 302, headers: { location: 'https://elsewhere.test/' } })
    : site(() => bridge)(url)
  await assert.rejects(check(bridge, redirected), /answered 302/)
  await assert.rejects(check(bridge, site(() => bridge), { only: ['gone.js'] }), /gone\.js is not in/)
})

test('a failed final check can go back: the first step still serves the old page', async (t) => {
  const out = await release(t)
  const dist = path.join(await folder(t, {}), 'dist')
  await useRelease({ from: path.join(out, 'final'), to: dist })
  await rm(path.join(dist, 'assets/index-new.js'))
  await assert.rejects(check(path.join(out, 'final'), site(() => dist)), /index-new\.js/)
  await useRelease({ from: path.join(out, 'bridge'), to: dist })
  await check(path.join(out, 'bridge'), site(() => dist))
  assert.equal(await read(dist, 'index.html'), oldFiles['index.html'])
  await assert.rejects(useRelease({ from: path.join(out, 'gone'), to: dist }), /index\.html is missing/)
  assert.equal(await read(dist, 'index.html'), oldFiles['index.html'], 'a missing package leaves the folder alone')
})

test('the live version is one of our own earlier commits, or the release stops', async () => {
  const answer = (body, type = 'application/json', status = 200) => async () => new Response(body, { status, headers: { 'content-type': type } })
  const find = (fetcher, options = {}) => findLiveCommit({ url: 'https://launcher.test', fetcher, isAncestor: (commit) => commit === OLD, ...options })
  assert.equal(await find(answer(JSON.stringify({ commit: OLD }))), OLD)
  await assert.rejects(find(answer(JSON.stringify({ commit: NEW }))), /not an earlier commit/)
  await assert.rejects(find(answer(JSON.stringify({ commit: '--upload-pack=x' }))), /no commit/)
  // Before the first release with release.json the launcher answers with its page.
  assert.equal(await find(answer('<!doctype html>', 'text/html'), { fallback: OLD }), OLD)
  await assert.rejects(find(answer('<!doctype html>', 'text/html'), { fallback: '' }), /no commit/)
  await assert.rejects(find(answer('<!doctype html>', 'text/html'), { fallback: '0'.repeat(40) }), /no commit/)
  await assert.rejects(find(answer('busy', 'text/plain', 503), { fallback: OLD }), /answered 503/)
  await assert.rejects(find(async (url, options) => options.redirect === 'manual'
    ? new Response(null, { status: 301, headers: { location: 'https://elsewhere.test/' } })
    : Response.json({ commit: OLD })), /answered 301/)
})
