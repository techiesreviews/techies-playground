// Releases the launcher in two steps, so its page never names a file a server does not have.
// While Cloudflare switches versions, one visit can reach the old and the new version. A
// missing file then answers 200 with the page itself, and the launcher stays empty.
//   bridge: the page that is live now, with the named files of both versions
//   final:  the new page, with the same named files
// Every file comes from a build of our own commits. The live site is only compared with
// them; nothing downloaded from it is ever deployed.
import { execFileSync } from 'node:child_process'
import { cp, lstat, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const COMMIT = /^(?!0{40})[0-9a-f]{40}$/
const RELEASE_FILE = 'release.json'
const TYPES = { '.js': 'javascript', '.css': 'css', '.html': 'html', '.json': 'json' }

async function readBuild(dir) {
  const files = new Map()
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (entry.isDirectory()) continue
    const file = path.join(entry.parentPath, entry.name)
    const name = path.relative(dir, file).split(path.sep).join('/')
    if (!(await lstat(file)).isFile()) throw new Error(`${name} is not a plain file.`)
    files.set(name, await readFile(file))
  }
  const page = files.get('index.html')
  if (!page) throw new Error(`index.html is missing in ${dir}.`)
  for (const [, name] of page.toString().matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) {
    if (!files.has(name)) throw new Error(`The page names ${name}, which the build does not hold.`)
  }
  return files
}

export async function assembleRelease({ oldDir, newDir, oldCommit, newCommit, out }) {
  const before = await readBuild(oldDir)
  const after = await readBuild(newDir)
  for (const files of [before, after]) {
    if (files.has(RELEASE_FILE)) throw new Error(`The build already holds ${RELEASE_FILE}.`)
  }
  for (const [name, contents] of after) {
    if (name.startsWith('assets/') && before.has(name) && !before.get(name).equals(contents)) {
      throw new Error(`${name} differs between the two versions.`)
    }
  }
  // Other files keep one name in every version, so each step uses those of its own page.
  const steps = { bridge: [oldCommit, [...after, ...before]], final: [newCommit, [...before, ...after]] }
  await rm(out, { recursive: true, force: true })
  for (const [step, [commit, files]] of Object.entries(steps)) {
    if (!COMMIT.test(commit)) throw new Error(`Not a full commit ID: ${commit}`)
    for (const [name, contents] of [...new Map(files), [RELEASE_FILE, JSON.stringify({ commit })]]) {
      const file = path.join(out, step, name)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, contents)
    }
  }
}

export async function useRelease({ from, to }) {
  await readBuild(from)
  await rm(to, { recursive: true, force: true })
  await cp(from, to, { recursive: true })
}

// The live site only says which commit to rebuild. It must be one of ours, from before this one.
export async function findLiveCommit({ url, fallback = '', fetcher = fetch, isAncestor }) {
  const response = await fetcher(new URL(RELEASE_FILE, url).href, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`${RELEASE_FILE} answered ${response.status}.`)
  // Launchers from before this file answer with their page: use the commit before this push.
  const commit = response.headers.get('content-type')?.includes('json') ? (await response.json()).commit : fallback
  if (!COMMIT.test(commit)) throw new Error('Found no commit for the live launcher.')
  if (!isAncestor(commit)) throw new Error(`The live launcher ${commit} is not an earlier commit of this release.`)
  return commit
}

// Needs three clean rounds in a row that together last `steady` seconds, within `limit` seconds.
export async function checkSite({
  url, dir, only, steady = 0, limit = 300, fetcher = fetch, log = console.log,
  now = Date.now, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const names = only ?? (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
  const files = await Promise.all(names.map(async (name) => {
    const contents = await readFile(path.join(dir, name)).catch(() => null)
    if (!contents) throw new Error(`${name} is not in ${dir}.`)
    return [name, contents]
  }))
  if (!files.length) throw new Error(`No files to check in ${dir}.`)

  const problemWith = async ([name, contents]) => {
    try {
      const address = new URL(name === 'index.html' ? '' : name.split('/').map(encodeURIComponent).join('/'), url)
      const response = await fetcher(address.href, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15_000) })
      const body = Buffer.from(await response.arrayBuffer())
      if (response.status !== 200) return `${name} answered ${response.status}`
      const type = response.headers.get('content-type') ?? 'no type'
      if (!type.includes(TYPES[path.extname(name)] ?? '')) return `${name} came as ${type}`
      return body.equals(contents) ? null : `${name} has other contents`
    } catch (error) {
      return `${name}: ${error.message}`
    }
  }

  const start = now()
  let cleanSince = null
  let clean = 0
  for (let round = 1; ; round++) {
    const roundStart = now()
    const problems = (await Promise.all(files.map(problemWith))).filter(Boolean)
    if (problems.length) {
      clean = 0
      cleanSince = null
    } else {
      clean++
      cleanSince ??= roundStart
    }
    const result = problems.slice(0, 5).join('; ') || `${files.length} files are right`
    log(`Round ${round}: ${result}`)
    if (clean >= 3 && now() - cleanSince >= steady * 1000) return round
    if (now() - start >= limit * 1000) throw new Error(`${url} was not clean for long enough. Last round: ${result}`)
    await sleep(10_000)
  }
}

function isAncestor(commit) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, 'HEAD'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

async function main([command, ...args]) {
  const text = { type: 'string' }
  const { values } = parseArgs({
    args,
    options: { url: text, dir: text, only: text, steady: text, limit: text, fallback: text, from: text, to: text, old: text, new: text, 'old-commit': text, 'new-commit': text, out: text },
  })
  if (command === 'live') {
    console.log(`commit=${await findLiveCommit({ url: values.url, fallback: values.fallback, isAncestor })}`)
  } else if (command === 'assemble') {
    await assembleRelease({ oldDir: values.old, newDir: values.new, oldCommit: values['old-commit'], newCommit: values['new-commit'], out: values.out })
  } else if (command === 'use') {
    await useRelease(values)
  } else if (command === 'check') {
    await checkSite({ url: values.url, dir: values.dir, only: values.only?.split(','), steady: Number(values.steady ?? 0), limit: Number(values.limit ?? 300) })
  } else {
    throw new Error('Use: live, assemble, use or check.')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
