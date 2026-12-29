import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('./state-browser-check.mjs', import.meta.url), 'utf8')

test('a later check retries failed downloads and reuses a successful runtime file', async () => {
  const statuses = [404, 500, 200]
  const serve = runInNewContext(source.slice(source.indexOf('const launcher'), source.indexOf('async function prepare')) + '\nserveRuntime', {
    URL, Buffer, AbortSignal, DEFAULT_RECIPE: {}, persistedSitesKey: () => 'sites',
    fetch: async () => new Response('asset', { status: statuses.shift() }),
  })
  const results = []
  const response = { setHeader() {}, writeHead(status) { results.push(status) }, end() {} }
  for (let i = 0; i < 4; i++) await serve({ url: '/runtime.js', method: 'GET' }, response)
  assert.deepEqual(results, [404, 500, 200, 200])
})
