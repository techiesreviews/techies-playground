import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { chromium } from 'playwright'

// The page review needs a real HTML parser, so it runs in Chromium. The deploy workflow has no browser and
// skips these; `npx playwright install chromium-headless-shell` turns them on for a local or landing run.
const source = readFileSync(new URL('../src/lib/page-review.js', import.meta.url), 'utf8')
let browser
let page
try {
  browser = await chromium.launch()
  page = await browser.newPage()
  await page.addScriptTag({ type: 'module', content: `${source}\nwindow.reviewPage = reviewPage` })
  await page.waitForFunction(() => window.reviewPage)
} catch (error) {
  if (existsSync(chromium.executablePath())) throw error
}
test.after(() => browser?.close())
const check = (name, run) => test(name, { skip: browser ? false : 'Chromium is not installed here' }, run)

const HOME = 'https://site.example/scope:one/'
const html = (body, { head = '<title>Page</title>', lang = ' lang="en"' } = {}) => `<!doctype html><html${lang}><head>${head}</head><body>${body}</body></html>`
const review = (text, options = {}) => page.evaluate(([text, options]) => window.reviewPage(text, options), [text, { home: HOME, admin: false, ...options }])
const kinds = (issues) => issues.map((issue) => [issue.status, issue.kind, issue.total])

const GOOD = `<h1>Shop</h1><h2>Tea</h2>
  <img src="a.png" alt="Green tea"><img src="line.png" alt=""><img src="b.png" role="presentation">
  <label for="mail">Email</label><input id="mail"><label>Name <input></label><input aria-label="Search"><input type="hidden" name="x">
  <span id="t">Total</span><input aria-labelledby="t"><input type="submit">
  <button>Buy</button><button aria-label="Close"><svg></svg></button><button data-wp-bind--aria-label="state.ariaLabel"><svg></svg></button><button><img src="c.png" alt="Menu"></button>
  <a href="/tea">Tea</a><a href="/"><img src="logo.png" alt="Home"></a><a name="anchor"></a>
  <form action="/search"><input title="Search"></form><script src="/wp-includes/a.js"></script>`

check('a page without problems gives none', async () => {
  assert.deepEqual(await review(html(GOOD)), { accessibility: [], security: [] })
})

check('names each kind of accessibility problem with how often it is there', async () => {
  const { accessibility } = await review(html(`<h2>Tea</h2><h4>Green</h4>
    <img src="https://cdn.example/x/tea.png?license_key=SECRET"><input id="mail" placeholder="Email" value="SECRET"><select name="size"></select>
    <button class="burger"><svg></svg></button><div role="button"></div><a href="/cart?key=SECRET"><i aria-hidden="true">x</i></a>`,
  { head: '<meta name="viewport" content="width=device-width, maximum-scale=1">', lang: '' }))
  assert.deepEqual(kinds(accessibility), [
    ['fail', 'Page has no language', 1], ['fail', 'Page has no title', 1], ['fail', 'Picture without a text alternative', 1],
    ['fail', 'Field without a label', 2], ['fail', 'Button without a name', 2], ['fail', 'Link without a name', 1],
    ['fail', 'Zooming is blocked', 1], ['warn', 'Page has no main heading', 1], ['warn', 'Heading level skipped', 1],
  ])
  assert.equal(accessibility[2].message, '<img tea.png>')
  assert.equal(accessibility[3].message, '<input id="mail">\n<select name="size">')
  assert.equal(accessibility[5].message, '<a to cart>')
  assert.equal(accessibility.at(-1).message, '<h4> after <h2>')
  assert.doesNotMatch(JSON.stringify(accessibility), /SECRET/, 'values and address queries can hold a key')
})

check('skips what nobody sees and the developer tools, and lists three examples at most', async () => {
  const { accessibility } = await review(html(`<h1>A</h1>
    <div hidden><img src="a"></div><div style="color:red; display:none"><input></div><div aria-hidden="true"><button></button></div>
    <template><img src="a"></template><noscript><img src="a"></noscript><div id="wpadminbar"><a href="/"></a></div><div id="query-monitor-main"><input></div>
    ${[1, 2, 3, 4, 5].map((n) => `<input id="f${n}">`).join('')}`))
  assert.deepEqual(kinds(accessibility), [['fail', 'Field without a label', 5]])
  assert.equal(accessibility[0].message, '<input id="f1">\n<input id="f2">\n<input id="f3">\nand 2 more')
})

check('leaves out what a style or a WordPress class hides', async () => {
  const { accessibility } = await review(html(`<h1>A</h1><div style="visibility:hidden"><input></div><div class="wrap hidden"><input></div><p class="hide-if-js"><button></button></p>
    <input class="hidden-fees">`))
  assert.deepEqual(accessibility.map((issue) => [issue.kind, issue.message]), [['Field without a label', '<input class="hidden-fees">']])
})

check('an empty label for names no field', async () => {
  const { accessibility } = await review(html('<h1>A</h1><label for="">Name</label><input><button></button>'))
  assert.deepEqual(accessibility.map((issue) => issue.kind), ['Field without a label', 'Button without a name'])
})

check('a page with thousands of fields is read quickly', async () => {
  const fields = Array.from({ length: 5000 }, (_, n) => `<label for="f${n}">Field ${n}</label><input id="f${n}">`).join('')
  const took = await page.evaluate((text) => {
    const start = performance.now()
    const { accessibility } = window.reviewPage(text, { home: 'https://site.example/' })
    return { ms: performance.now() - start, found: accessibility.length }
  }, html(`<h1>A</h1>${fields}`))
  assert.equal(took.found, 0)
  assert.ok(took.ms < 1500, `took ${Math.round(took.ms)} ms`)
})

check('an admin page needs no h1', async () => {
  assert.deepEqual((await review(html('<h2>Settings</h2>'), { admin: true })).accessibility, [])
})

check('names each kind of security problem, by site and never with the address', async () => {
  const { security } = await review(html(`<script src="http://old.example/a.js?key=SECRET"></script><iframe src="http://frame.example/"></iframe>
    <form action="http://forms.example/send?key=SECRET"></form><img src="http://img.example/a.png">
    <script src="https://cdn.example/a.js"></script><script src="//cdn.example/b.js"></script><script src="https://safe.example/c.js" integrity="sha384-x"></script>
    <p>sk_live_${'a1'.repeat(12)}</p>`))
  assert.deepEqual(kinds(security), [
    ['fail', 'Code loaded without encryption', 2], ['fail', 'Form sent without encryption', 1], ['fail', 'Secret key in the page', 1],
    ['warn', 'Scripts from other sites', 2], ['warn', 'Pictures loaded without encryption', 1],
  ])
  assert.equal(security[0].message, '<script> from old.example\n<iframe> from frame.example')
  assert.equal(security[2].message, 'Stripe secret key')
  assert.equal(security[3].message, 'cdn.example')
  assert.doesNotMatch(JSON.stringify(security), /SECRET|a1a1/)
})

check('the site’s own address over http counts when the site is on https', async () => {
  const code = html('<h1>A</h1><script src="http://site.example/a.js"></script>')
  assert.deepEqual(kinds((await review(code)).security), [['fail', 'Code loaded without encryption', 1]])
  const more = html('<h1>A</h1><form method="post" action="http://site.example/x"></form><img alt="" src="http://site.example/a.png">')
  assert.deepEqual(kinds((await review(more)).security), [['fail', 'Form sent without encryption', 1], ['warn', 'Pictures loaded without encryption', 1]])
  assert.deepEqual((await review(code, { home: 'http://site.example/' })).security, [], 'a site without https has no safer address to offer')
})

check('without the site’s address, no address is judged', async () => {
  const page = html('<h1>A</h1><script src="https://site.example/a.js"></script><script src="http://site.example/b.js"></script><form method="post" action="https://site.example/x"></form>')
  for (const admin of [false, true]) {
    assert.deepEqual(kinds((await review(page, { home: '', admin })).security), [['warn', 'Addresses not checked', 0]], 'and the row does not claim a clean page')
  }
})

check('in the admin, a form that changes something needs a nonce', async () => {
  const forms = `<form method="post" id="open"><input name="a"></form><form method="post"><input type="hidden" name="_wpnonce"></form>
    <form method="post"><input type="hidden" name="my_plugin_nonce"></form><form><input name="s"></form>`
  assert.deepEqual((await review(html(forms), { admin: true })).security.map((issue) => [issue.status, issue.kind, issue.message]), [
    ['warn', 'Form may accept forged requests', '<form id="open">'],
  ])
  assert.deepEqual((await review(html('<form method="post" action="https://pay.example/x"></form>'), { admin: true })).security, [], 'another site cannot use a WordPress nonce')
  assert.deepEqual((await review(html(forms))).security, [], 'a visitor’s form has no signed-in rights to misuse')
})

check('a key only the signed-in developer tools show is no finding', async () => {
  const key = `sk_live_${'a1'.repeat(12)}`
  assert.deepEqual((await review(html(`<div id="wpadminbar">${key}</div><div id="query-monitor-main">${key}</div>`))).security, [])
})

check('fields named like a form’s own properties do not hide the form', async () => {
  const forms = '<form method="post"><input name="elements"><input name="id"></form><form method="post"><input name="elements"><input name="_wpnonce"></form><form method="post" id="far"></form><input name="far_nonce" form="far">'
  assert.deepEqual((await review(html(forms), { admin: true })).security.map((issue) => [issue.total, issue.message]), [[1, '<form>']])
})

check('zooming counts as blocked only below twice the size', async () => {
  const zoom = async (head) => (await review(html('<h1>A</h1>', { head: `<title>A</title>${head}` }))).accessibility.map((issue) => issue.kind)
  assert.deepEqual(await zoom('<meta name="viewport" content="user-scalable=0">'), ['Zooming is blocked'])
  assert.deepEqual(await zoom('<meta name="viewport" content="maximum-scale=2">'), [])
  assert.deepEqual(await zoom(''), [])
})

check('a picture written into the page itself is named in words', async () => {
  assert.equal((await review(html('<h1>A</h1><img src="data:image/png;base64,iVBORw0KGgo/AAAA">'))).accessibility[0].message, '<img inline picture>')
})

check('parsing runs no script and loads nothing', async () => {
  const asked = []
  const listen = (request) => asked.push(request.url())
  page.on('request', listen)
  await review(html('<h1>A</h1><img src="https://img.example/a.png" onerror="window.ran = 1"><script>window.ran = 1</script>'))
  page.off('request', listen)
  assert.equal(await page.evaluate(() => window.ran), undefined)
  assert.deepEqual(asked, [])
})
