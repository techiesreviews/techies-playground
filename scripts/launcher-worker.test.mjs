import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.js'

const env = { ASSETS: { fetch: async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }) } }

function directives(response) {
  return Object.fromEntries(response.headers.get('Content-Security-Policy').split(';').map((part) => {
    const [name, ...values] = part.trim().split(/\s+/)
    return [name, values]
  }))
}

test('the production launcher may load and frame only the production Playground host', async () => {
  const csp = directives(await worker.fetch(new Request('https://play.techies.tools/'), env))
  for (const directive of ['script-src', 'frame-src']) {
    assert.ok(csp[directive].includes('https://wp.techies.tools'), directive)
    assert.ok(!csp[directive].includes('https://preview-wp.techies.tools'), directive)
  }
})

test('the preview launcher may load and frame only the preview Playground host', async () => {
  const csp = directives(await worker.fetch(new Request('https://preview-play.techies.tools/'), env))
  for (const directive of ['script-src', 'frame-src']) {
    assert.ok(csp[directive].includes('https://preview-wp.techies.tools'), directive)
    assert.ok(!csp[directive].includes('https://wp.techies.tools'), directive)
  }
})

test('both launchers keep the public Playground allowed for the switch back', async () => {
  for (const url of ['https://play.techies.tools/', 'https://preview-play.techies.tools/']) {
    const csp = directives(await worker.fetch(new Request(url), env))
    assert.ok(csp['script-src'].includes('https://playground.wordpress.net'))
    assert.ok(csp['frame-src'].includes('https://playground.wordpress.net'))
    assert.deepEqual(csp['frame-ancestors'], ["'self'"])
  }
})

test('the old Northstar address is gone: not found, with no redirect and no launcher', async () => {
  let assetRequests = 0
  const countingEnv = { ASSETS: { fetch: async () => { assetRequests += 1; return new Response('<!doctype html>') } } }
  for (const host of ['https://play.techies.tools', 'https://preview-play.techies.tools']) {
    for (const path of ['/northstar', '/northstar/', '/northstar?ref=video', '/northstar/blueprint.json', '/northstar/index.html']) {
      for (const method of ['GET', 'HEAD']) {
        const response = await worker.fetch(new Request(`${host}${path}`, { method }), countingEnv)
        assert.equal(response.status, 404, `${method} ${host}${path}`)
        assert.equal(response.headers.get('Location'), null, `${method} ${host}${path}`)
        assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff', `${method} ${host}${path}`)
        assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN', `${method} ${host}${path}`)
        assert.deepEqual(directives(response)['frame-ancestors'], ["'self'"], `${method} ${host}${path}`)
        assert.equal(response.headers.get('Access-Control-Allow-Origin'), null, `${method} ${host}${path}`)
      }
    }
  }
  assert.equal(assetRequests, 0, 'the SPA fallback never answers the old address')
})

test('no launcher path is readable from other origins', async () => {
  for (const host of ['https://play.techies.tools', 'https://preview-play.techies.tools']) {
    for (const path of ['/', '/recipes/starter.recipe.json']) {
      const response = await worker.fetch(new Request(`${host}${path}`), env)
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), null, path)
    }
  }
})

test('other addresses that only start with northstar still reach the app', async () => {
  for (const path of ['/northstarter', '/northstar-old']) {
    const response = await worker.fetch(new Request(`https://play.techies.tools${path}`), env)
    assert.equal(response.status, 200, path)
  }
})
