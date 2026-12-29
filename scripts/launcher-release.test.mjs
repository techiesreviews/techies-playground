import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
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

test('the next run starts from the old page, the first step or the new page', async (t) => {
  const out = await release(t)
  const builds = { [OLD]: await folder(t, oldFiles), [NEW]: await folder(t, newFiles) }
  const live = { 'the old page, before the first release': builds[OLD], 'a run that ended after step one': path.join(out, 'bridge'), 'a run that ended after step two': path.join(out, 'final') }
  const found = {}
  for (const [state, dir] of Object.entries(live)) {
    const fetcher = site(() => dir)
    found[state] = await findLiveCommit({ url: 'https://launcher.test', fetcher, fallback: OLD, isAncestor: () => true })
    await check(builds[found[state]], fetcher)
    await assembleRelease({ oldDir: builds[found[state]], newDir: await folder(t, { 'index.html': page('index-next'), 'assets/index-next.js': 'next()' }), oldCommit: found[state], newCommit: 'c'.repeat(40), out: path.join(await folder(t, {}), 'next') })
  }
  assert.deepEqual(Object.values(found), [OLD, OLD, NEW])
})

test('every file has an expected type, or the check stops', async (t) => {
  const dir = await folder(t, { ...oldFiles, 'demo/a.zip': 'zip', 'demo/.gitignore': '*' })
  const as = (types) => async (url) => {
    const name = new URL(url).pathname.slice(1) || 'index.html'
    const type = types[name] ?? { ...TYPES, '.zip': 'application/zip' }[path.extname(name)]
    const response = new Response(await readFile(path.join(dir, name)))
    response.headers.delete('content-type')
    if (type) response.headers.set('content-type', type)
    return response
  }
  await check(dir, as({}))
  await assert.rejects(check(dir, as({ 'demo/a.zip': 'text/html' })), /demo\/a\.zip came as text\/html/)
  await assert.rejects(check(dir, as({ 'demo/.gitignore': 'text/html' })), /demo\/\.gitignore came as text\/html/)
  const strange = await folder(t, { ...oldFiles, 'logo.xyz': '?' })
  await assert.rejects(check(strange, site(() => strange)), /logo\.xyz has no expected type/)
})

// Runs the commands as the workflow does, in a small repository of its own, against a local server.
const script = fileURLToPath(new URL('./launcher-release.mjs', import.meta.url))
const run = promisify(execFile)
async function repository(t) {
  const dir = await folder(t, {})
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, env, encoding: 'utf8' }).trim()
  git('init', '-q')
  const commit = async (files) => {
    for (const [name, text] of Object.entries(files)) await writeFile(path.join(dir, name), text)
    git('add', '-A')
    git('commit', '-q', '--allow-empty', '-m', 'made up')
    return git('rev-parse', 'HEAD')
  }
  const cli = (...args) => run(process.execPath, [script, ...args], { cwd: dir, env, timeout: 20_000 })
    .then(({ stdout }) => ({ code: 0, stdout }), (error) => ({ code: error.code, stdout: error.stdout, stderr: error.stderr }))
  return { dir, git, commit, cli }
}
async function serve(t, answer) {
  const server = createServer(async (request, response) => {
    const { status, headers, body } = await answer(request.url)
    response.writeHead(status ?? 200, headers).end(body)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return `http://127.0.0.1:${server.address().port}`
}

test('the live command: the file on the site first, else the commit given to the run', async (t) => {
  const { git, commit, cli } = await repository(t)
  const live = await commit({ a: '1' })
  const guess = await commit({ a: '2' })
  const head = await commit({ a: '3' })
  git('checkout', '-q', '-b', 'side', live)
  const elsewhere = await commit({ a: '4' })
  git('checkout', '-q', '--detach', head)
  let answer
  const url = await serve(t, () => answer)
  const page200 = { headers: { 'content-type': 'text/html' }, body: '<!doctype html>' }
  const file = (text) => ({ headers: { 'content-type': 'application/json' }, body: text })

  answer = page200
  assert.deepEqual(await cli('live', '--url', url, `--fallback=${live}`), { code: 0, stdout: `commit=${live}\n` })
  for (const wrong of ['', '0'.repeat(40), live.slice(0, 12), live.toUpperCase(), `${live}\nx=y`, 'dev', '--help']) {
    const { code, stdout, stderr } = await cli('live', '--url', url, `--fallback=${wrong}`)
    assert.deepEqual([code, stdout], [1, ''], JSON.stringify(wrong))
    assert.match(stderr, /manual run .*live_commit/, 'says what to do next')
  }
  const other = await cli('live', '--url', url, `--fallback=${elsewhere}`)
  assert.deepEqual([other.code, other.stdout], [1, ''])
  assert.match(other.stderr, /not an earlier commit/)

  // Only the launcher's own page means that the file is not there yet.
  const others = [['text/plain', '<!doctype html>'], ['application/octet-stream', '<!doctype html>'], [undefined, '<!doctype html>'], ['text/html', '<h1>Try again later</h1>'], ['application/problem+json', JSON.stringify({ commit: live })]]
  const strange = await serve(t, (address) => {
    const [type, body] = address === '/release.json' ? others[0] : ['text/html', '<!doctype html>']
    return { headers: type && { 'content-type': type }, body }
  })
  while (others.length) {
    const { code, stdout, stderr } = await cli('live', '--url', strange, `--fallback=${live}`)
    assert.deepEqual([code, stdout], [1, ''], others[0].join(' '))
    assert.match(stderr, /release\.json came as .*neither JSON nor the launcher's page/)
    others.shift()
  }

  // A file on the site always wins, and a broken one stops the run whatever was given.
  answer = file(JSON.stringify({ commit: live }))
  assert.equal((await cli('live', '--url', url, `--fallback=${guess}`)).stdout, `commit=${live}\n`)
  for (const broken of [JSON.stringify({ commit: elsewhere }), '{}', 'not json']) {
    answer = file(broken)
    const { code, stdout } = await cli('live', '--url', url, `--fallback=${live}`)
    assert.deepEqual([code, stdout], [1, ''], broken)
  }
})

test('the check command: only the named files, numbers for the times, and a red exit', async (t) => {
  const { cli } = await repository(t)
  const dir = await folder(t, oldFiles)
  const seen = new Set()
  let other = ''
  const url = await serve(t, async (address) => {
    const name = address.slice(1) || 'index.html'
    seen.add(name)
    return { headers: { 'content-type': TYPES[path.extname(name)] }, body: name === other ? 'other' : await readFile(path.join(dir, name)) }
  })
  const all = await cli('check', '--url', url, '--dir', dir, '--steady', '0', '--limit', '30', '--pause', '0')
  assert.equal(all.code, 0, all.stderr)
  assert.match(all.stdout, /Round 3: 4 files are right\n$/)
  seen.clear()
  assert.equal((await cli('check', '--url', url, '--dir', dir, '--only', 'index.html,assets/same.css', '--pause', '0')).code, 0)
  assert.deepEqual([...seen].sort(), ['assets/same.css', 'index.html'])
  other = 'assets/same.css'
  const failed = await cli('check', '--url', url, '--dir', dir, '--limit', '0')
  assert.equal(failed.code, 1)
  assert.match(failed.stderr, /assets\/same\.css has other contents/)
  for (const name of ['--limit', '--steady', '--pause']) {
    const wrong = await cli('check', '--url', url, '--dir', dir, `${name}=soon`)
    assert.equal(wrong.code, 1)
    assert.match(wrong.stderr, new RegExp(`${name} needs a whole number of seconds`))
  }
  assert.equal((await cli('gone')).code, 1)
})

test('another Worker or other settings stop the release before anything is deployed', async (t) => {
  const { dir, commit, cli } = await repository(t)
  const live = await commit({ 'worker.js': 'worker()', 'wrangler.jsonc': '{}', page: 'old' })
  await commit({ page: 'new' })
  assert.deepEqual(await cli('same-worker', '--old-commit', live), { code: 0, stdout: 'The live launcher and this release use the same worker.js and wrangler.jsonc.\n' })
  // Only commits count: a build script cannot hide or cause a difference.
  await writeFile(path.join(dir, 'worker.js'), 'changed by a build')
  assert.equal((await cli('same-worker', '--old-commit', live)).code, 0)
  for (const [change, name] of [[{ 'worker.js': 'worker(2)' }, 'worker\\.js'], [{ 'worker.js': 'worker()', 'wrangler.jsonc': '{"a":1}' }, 'wrangler\\.jsonc']]) {
    await commit(change)
    const { code, stdout, stderr } = await cli('same-worker', '--old-commit', live)
    assert.deepEqual([code, stdout], [1, ''])
    assert.match(stderr, new RegExp(`^${name} changed since the live launcher.*Nothing was deployed.*A changed Worker`, 's'))
  }
  assert.equal((await cli('same-worker', '--old-commit', 'dev')).code, 1)
  assert.equal((await cli('same-worker', '--old-commit', 'f'.repeat(40))).code, 1)
})
