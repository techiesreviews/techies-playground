import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../worker.js'
import { NORTHSTAR_BLUEPRINT_PATH, northstarButtonHref, northstarLaunchUrl } from '../public/northstar/northstar.js'

const page = readFileSync(new URL('../public/northstar/index.html', import.meta.url), 'utf8')
const blueprint = JSON.parse(readFileSync(new URL('../public/northstar/blueprint.json', import.meta.url), 'utf8'))
const text = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

const env = { ASSETS: { fetch: async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }) } }

test('the Northstar launch link opens the public Playground with the blueprint from the same site', () => {
  const url = new URL(northstarLaunchUrl('https://preview-play.techies.tools'))
  assert.equal(url.origin, 'https://playground.wordpress.net')
  assert.equal(url.searchParams.get('storage'), 'temp')
  assert.equal(url.searchParams.get('blueprint-url'), `https://preview-play.techies.tools${NORTHSTAR_BLUEPRINT_PATH}`)
  assert.equal(NORTHSTAR_BLUEPRINT_PATH, '/northstar/blueprint.json')
})

test('the button opens the page\'s own blueprint on https and keeps the production link on plain http', () => {
  assert.equal(
    northstarButtonHref({ protocol: 'https:', origin: 'https://preview-play.techies.tools' }),
    northstarLaunchUrl('https://preview-play.techies.tools'),
  )
  assert.equal(
    northstarButtonHref({ protocol: 'http:', origin: 'http://127.0.0.1:8799' }),
    northstarLaunchUrl('https://play.techies.tools'),
  )
})

test('the page button works without its script and points at the production blueprint', () => {
  const button = page.match(/<a\b[^>]*\bid="open-practice-site"[^>]*>/)?.[0]
  assert.ok(button, 'the page has the open button')
  const href = button.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&')
  assert.equal(href, northstarLaunchUrl('https://play.techies.tools'))
  assert.match(page, />\s*Open the practice site\s*</)
})

test('the page runs under the launcher CSP: no inline script and only its own script file', () => {
  const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
  assert.equal(scripts.length, 1)
  assert.match(scripts[0][1], /\bsrc="\/northstar\/northstar\.js"/)
  assert.match(scripts[0][1], /\btype="module"/)
  assert.equal(scripts[0][2].trim(), '')
  assert.doesNotMatch(page, /\son[a-z]+=/i, 'no inline event handlers')
  assert.doesNotMatch(page, /javascript:/i)
  for (const [, url] of page.matchAll(/(?:src|href)="(https?:[^"]+)"/g)) {
    assert.ok(url.startsWith('https://playground.wordpress.net/'), `only the Playground link leaves the site: ${url}`)
  }
})

test('the page names the four challenges, the start steps, the email viewer and the practice logins', () => {
  for (const words of [
    'Check a security warning',
    'Find who changed the site',
    'WP Activity Log',
    'Password rules',
    'Melapress Login Security',
    'Two-step login',
    'WP 2FA',
    'Tools → Lab settings',
    'Dev Tools → Email',
    'lab_admin', 'Bramble-Lab-Only!2026',
    'rescue_admin', 'Bramble-Rescue-Only!2026',
    'repair_owner', 'Northstar-Owner-Only!2026',
  ]) assert.ok(text.includes(words), words)
  assert.doesNotMatch(text, /(?<!WP )Activity Log/, 'always "WP Activity Log"')
})

test('every login cell carries its column name, for the stacked layout on narrow screens and large text', () => {
  const cells = [...page.matchAll(/<td\b([^>]*)>/g)].map((match) => match[1])
  assert.equal(cells.length, 6)
  cells.forEach((attributes, index) => {
    assert.match(attributes, new RegExp(`data-label="${index % 2 ? 'Password' : 'Username'}"`))
  })
})

test('the practice logins on the page are the ones the lab blueprint creates', () => {
  const lab = blueprint.steps.find((step) => step.step === 'writeFile').data
  for (const [login, password] of [
    ['lab_admin', 'Bramble-Lab-Only!2026'],
    ['rescue_admin', 'Bramble-Rescue-Only!2026'],
    ['repair_owner', 'Northstar-Owner-Only!2026'],
  ]) assert.ok(lab.includes(`'${login}' => array('administrator', '${password}')`), login)
})

test('the blueprint is the Northstar lab: the mu-plugin, the three free plugins, and lab_admin signed in', () => {
  assert.equal(blueprint.features.networking, true)
  const write = blueprint.steps.find((step) => step.step === 'writeFile')
  assert.equal(write.path, '/wordpress/wp-content/mu-plugins/bramble-lab.php')
  assert.match(write.data, /Plugin Name: Northstar Computer Repair/)
  assert.ok(write.data.includes("add_management_page('Lab settings'"), 'the page tells viewers to open Tools → Lab settings')
  const slugs = blueprint.steps.filter((step) => step.step === 'installPlugin').map((step) => step.pluginData.slug)
  assert.deepEqual(slugs.sort(), ['melapress-login-security', 'wp-2fa', 'wp-security-audit-log'])
  assert.deepEqual(blueprint.steps.at(-1), { step: 'login', username: 'lab_admin', password: 'Bramble-Lab-Only!2026' })
})

test('Playground may fetch the Northstar blueprint from another origin, and nothing else gets CORS', async () => {
  for (const host of ['https://play.techies.tools', 'https://preview-play.techies.tools']) {
    const blueprintResponse = await worker.fetch(new Request(`${host}/northstar/blueprint.json`), env)
    assert.equal(blueprintResponse.headers.get('Access-Control-Allow-Origin'), '*')
    for (const path of ['/', '/northstar/', '/recipes/starter.recipe.json']) {
      const other = await worker.fetch(new Request(`${host}${path}`), env)
      assert.equal(other.headers.get('Access-Control-Allow-Origin'), null, path)
    }
  }
})
