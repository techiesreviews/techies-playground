import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { buildPreviewPlugin, createLauncherScope, installPreviewLinks, parsePreviewUrl } from './playground-preview.js'
import { PLAYGROUND_ORIGIN } from './playground-host.js'

const scope = 'launcher-test-123'
const site = `${PLAYGROUND_ORIGIN}/scope:${scope}/`
const base = 'https://play.techies.tools/#preview='

function browser() {
  const listeners = {}
  const opened = []
  const win = {
    location: new URL(site + 'wp-admin/edit.php'),
    open: (...args) => { opened.push(args); return 'window' },
    document: { addEventListener: (name, listener) => { listeners[name] = listener } },
  }
  return { win, listeners, opened }
}

function click(listeners, { href = site + 'sample-page/?preview=true#content', target = '', type = 'click', button = 0, ctrlKey = false, metaKey = false, download = false, defaultPrevented = false } = {}) {
  const event = { type, button, ctrlKey, metaKey, defaultPrevented,
    target: { closest: () => ({ href, target, hasAttribute: () => download }) },
    preventDefault() { this.defaultPrevented = true },
  }
  listeners[type](event)
  return event
}

test('preview URL preserves path, query and fragment, and rejects other origins/scopes', () => {
  const url = site + 'sample-page/?preview=true&preview_nonce=abc#content'
  assert.deepEqual(parsePreviewUrl('#preview=' + encodeURIComponent(url)), { url, scope })
  const host = new URL(PLAYGROUND_ORIGIN).host
  for (const value of ['https://evil.test/', `https://${host}.evil.test/scope:launcher-test/`, `https://user@${host}/scope:launcher-test/`, `${PLAYGROUND_ORIGIN}/remote.html`, 'https://playground.wordpress.net/scope:launcher-test/', 'javascript:alert(1)']) {
    assert.equal(parsePreviewUrl('#preview=' + encodeURIComponent(value)), null)
  }
  assert.equal(parsePreviewUrl('#preview=%'), null)
})

test('Ctrl/Cmd-click, middle-click and target blank open the scoped page in the launcher wrapper', () => {
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { type: 'auxclick', button: 1 }, { target: '_blank' }]) {
    const { win, listeners, opened } = browser()
    installPreviewLinks(base, scope, win)
    assert.equal(click(listeners, options).defaultPrevented, true)
    assert.equal(opened.length, 1)
    assert.equal(opened[0][0], base + encodeURIComponent(site + 'sample-page/?preview=true#content'))
    assert.deepEqual(opened[0].slice(1), ['_blank', 'noopener'])
  }
})

test('ordinary navigation, downloads, external links, other sites and handled clicks are preserved', () => {
  for (const options of [{}, { ctrlKey: true, download: true }, { ctrlKey: true, href: 'https://wordpress.org/' }, { ctrlKey: true, href: `${PLAYGROUND_ORIGIN}/scope:launcher-another/` }, { ctrlKey: true, defaultPrevented: true }]) {
    const { win, listeners, opened } = browser()
    installPreviewLinks(base, scope, win)
    click(listeners, options)
    assert.equal(opened.length, 0)
  }
})

test('script-opened previews are wrapped without changing self-navigation or external windows', () => {
  const { win, opened } = browser()
  installPreviewLinks(base, scope, win)
  assert.equal(win.open(site + '?p=2&preview=true', '_blank'), 'window')
  assert.equal(opened[0][0], base + encodeURIComponent(site + '?p=2&preview=true'))
  win.open(site, '_self')
  win.open('https://wordpress.org/', '_blank')
  assert.equal(opened[1][0], site)
  assert.equal(opened[2][0], 'https://wordpress.org/')
})

test('the generated mu-plugin script executes independently of module scope', () => {
  const plugin = buildPreviewPlugin('https://play.techies.tools/?ignored=1#ignored', scope)
  const script = plugin.match(/<script>([\s\S]*)<\/script>/)[1]
  const { win, listeners, opened } = browser()
  vm.runInNewContext(script, { window: win, URL })
  click(listeners, { ctrlKey: true })
  assert.equal(opened[0][0], base + encodeURIComponent(site + 'sample-page/?preview=true#content'))
  assert.match(plugin, /add_action\('admin_head'/)
  assert.match(plugin, /add_action\('wp_head'/)
})

test('launcher scopes keep Playground URLs within the IDNA label limit', () => {
  const scopes = new Set(Array.from({ length: 50 }, () => createLauncherScope()))
  assert.equal(scopes.size, 50)
  for (const value of scopes) {
    assert.match(value, /^launcher-[a-f0-9]{12}$/)
    const url = `${PLAYGROUND_ORIGIN}/scope:${value}/wp-admin/admin.php?page=elementor-connect&app=library&action=authorize`
    // Mirrors Elementor's Str::encode_idn_url → WpOrg\Requests\IdnaEncoder::encode.
    for (const label of url.replace(/^https?:\/\//, '').split('.')) assert.ok(label.length < 64, label)
    assert.deepEqual(parsePreviewUrl(`#preview=${encodeURIComponent(`${PLAYGROUND_ORIGIN}/scope:${value}/`)}`)?.scope, value)
  }
})

test('only a live session answers the scope saved by an earlier launcher', async t => {
  const { hostPreviewSession, previewSessionAlive } = await import('./playground-preview.js')
  const stop = hostPreviewSession(scope)
  t.after(stop)
  assert.equal(await previewSessionAlive(scope, 500), true)
  assert.equal(await previewSessionAlive('launcher-other', 20), false)
})
