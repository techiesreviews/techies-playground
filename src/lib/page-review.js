// Reads one page's HTML for problems in accessibility and security that show in the code alone.
// The page is parsed, never run: DOMParser starts no scripts and loads nothing. So it says only what
// is certain from the code; colors, keyboard use and parts added by scripts are not looked at.

// WordPress's own toolbar and Query Monitor's panel are only there for a signed-in developer.
const TOOLS = '#wpadminbar, #query-monitor-main, #query-monitor-container, #query-monitor'
// WordPress hides parts with these two classes. Styles are not read here, so a part with one of them is
// left out, even if a style shows it after all: better to miss a problem than to name one nobody has.
const HIDDEN_CLASS = '.hidden, .hide-if-js'
const UNSEEN = `${TOOLS}, ${HIDDEN_CLASS}, [hidden], [aria-hidden="true"], [inert], template, noscript`
const HIDDEN_STYLE = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i

function isShown(element) {
  if (element.closest(UNSEEN)) return false
  for (let node = element; node; node = node.parentElement) {
    if (HIDDEN_STYLE.test(node.getAttribute('style') || '')) return false
  }
  return true
}

const attribute = (element, name) => (element.getAttribute(name) || '').trim()

// The words a screen reader gets from an element's content: its text and the names of pictures in it.
function spokenText(node) {
  if (node.nodeType === 3) return node.data
  if (node.nodeType !== 1 || ['SCRIPT', 'STYLE'].includes(node.tagName) || attribute(node, 'aria-hidden') === 'true') return ''
  if (attribute(node, 'aria-label')) return attribute(node, 'aria-label')
  if (node.tagName === 'IMG') return attribute(node, 'alt') || attribute(node, 'title')
  return [...node.childNodes].map(spokenText).join(' ')
}

function hasName(element) {
  // WordPress blocks can fill in the name when the page starts (Interactivity API).
  if (element.hasAttribute('data-wp-bind--aria-label')) return true
  if (attribute(element, 'aria-label') || attribute(element, 'title')) return true
  const labels = attribute(element, 'aria-labelledby').split(/\s+/).filter(Boolean)
  return labels.some((id) => element.ownerDocument.getElementById(id)?.textContent.trim())
}

// The ids that a label with words points to. Read once: a page can have thousands of fields.
function labelledIds(doc) {
  return new Set([...doc.querySelectorAll('label[for]')].filter((label) => label.htmlFor && spokenText(label).trim()).map((label) => label.htmlFor))
}

function hasLabel(field, labelled) {
  if (hasName(field)) return true
  const wrapping = field.closest('label')
  if (wrapping && spokenText(wrapping).trim()) return true
  return labelled.has(attribute(field, 'id'))
}

// Names an element by its tag, id, name and first class. Never its value, text or full address: those
// can hold a license key.
function describe(element) {
  const tag = element.tagName.toLowerCase()
  const id = attribute(element, 'id') // not element.id: in a form, a field named id takes its place
  const parts = [id && `id="${id}"`, attribute(element, 'name') && `name="${attribute(element, 'name')}"`]
  const [firstClass] = attribute(element, 'class').split(/\s+/)
  if (!parts.some(Boolean) && firstClass) parts.push(`class="${firstClass}"`)
  const lastPart = (address) => /^data:/i.test(address) ? 'inline picture' : address.split(/[?#]/)[0].split('/').filter(Boolean).pop()
  if (tag === 'img') parts.push(lastPart(attribute(element, 'src')))
  if (tag === 'a' && !parts.some(Boolean)) parts.push(`to ${lastPart(attribute(element, 'href')) || '/'}`)
  return `<${[tag, ...parts.filter(Boolean)].join(' ')}>`.slice(0, 120)
}

// One line per kind of problem: how often, the first few elements, and what to do.
function issue(status, kind, elements, fix, names = elements.map(describe)) {
  const unique = [...new Set(names)]
  const more = unique.length - 3
  return {
    status,
    kind,
    total: elements.length,
    message: unique.slice(0, 3).join('\n') + (more > 0 ? `\nand ${more} more` : ''),
    fix,
  }
}

const NO_LABEL_NEEDED = new Set(['hidden', 'submit', 'reset', 'button', 'image'])

export function reviewAccessibility(doc, { admin = false } = {}) {
  const shown = (selector) => [...doc.querySelectorAll(selector)].filter(isShown)
  const found = []
  const add = (status, kind, elements, fix, names) => { if (elements.length) found.push(issue(status, kind, elements, fix, names)) }

  const labelled = labelledIds(doc)
  const html = doc.documentElement
  if (!attribute(html, 'lang')) add('fail', 'Page has no language', [html], 'Add lang to the html element, so a screen reader uses the right voice.')
  if (!doc.title.trim()) add('fail', 'Page has no title', [doc.head], 'Give the page a title: it is the first thing a screen reader says.')
  add('fail', 'Picture without a text alternative', shown('img:not([alt])').filter((image) => !hasName(image) && !['presentation', 'none'].includes(attribute(image, 'role'))),
    'Describe the picture in alt. Use an empty alt when it is only decoration.')
  add('fail', 'Field without a label', shown('input, select, textarea').filter((field) => !NO_LABEL_NEEDED.has(attribute(field, 'type').toLowerCase()) && !hasLabel(field, labelled)),
    'Connect a label to the field. A placeholder is not a label.')
  add('fail', 'Button without a name', shown('button, [role="button"], input[type="image"]').filter((button) => {
    if (hasName(button)) return false
    return button.tagName === 'INPUT' ? !attribute(button, 'alt') : !spokenText(button).trim() && !hasLabel(button, labelled)
  }), 'Add text or an aria-label that says what the button does.')
  add('fail', 'Link without a name', shown('a[href]').filter((link) => !hasName(link) && !spokenText(link).trim()),
    'Add text or an aria-label that says where the link goes.')
  const viewport = attribute(doc.querySelector('meta[name="viewport"]') || html, 'content')
  const maximum = /maximum-scale\s*=\s*([\d.]+)/i.exec(viewport)
  if (/user-scalable\s*=\s*(?:no|0)\b/i.test(viewport) || (maximum && Number(maximum[1]) < 2)) {
    add('fail', 'Zooming is blocked', [doc.querySelector('meta[name="viewport"]')], 'Remove user-scalable and maximum-scale, so people can make the text larger.')
  }
  const headings = shown('h1, h2, h3, h4, h5, h6')
  if (!admin && !headings.some((heading) => heading.tagName === 'H1')) {
    add('warn', 'Page has no main heading', [doc.body], 'Give the page one h1 that says what it is about.', ['No <h1> found'])
  }
  const skipped = headings.filter((heading, index) => index > 0 && Number(heading.tagName[1]) > Number(headings[index - 1].tagName[1]) + 1)
  add('warn', 'Heading level skipped', skipped, 'Go down one level at a time, for example from h2 to h3.', skipped.map((heading) => `<${heading.tagName.toLowerCase()}> after <${headings[headings.indexOf(heading) - 1].tagName.toLowerCase()}>`))
  return found
}

// Keys that must never be in a page every visitor can read. Only the kind is reported, never the key.
const SECRETS = [
  ['Stripe secret key', /\b[rs]k_live_[0-9A-Za-z]{16,}/],
  ['Amazon access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[0-9A-Za-z]{36}/],
  ['Anthropic key', /\bsk-ant-[\w-]{20,}/],
  ['OpenAI key', /\bsk-proj-[\w-]{20,}/],
  ['Private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
]

export function reviewSecurity(doc, { home = '', admin = false } = {}) {
  const found = []
  const add = (status, kind, elements, fix, names) => { if (elements.length) found.push(issue(status, kind, elements, fix, names)) }
  const all = (selector) => [...doc.querySelectorAll(selector)].filter((element) => !element.closest(TOOLS))
  let site = null
  try { site = new URL(home) } catch { /* without the site's address, no address can be compared with it */ }
  const address = (element, name) => {
    try { return new URL(attribute(element, name), site || 'https://site.invalid') } catch { return null }
  }
  const outside = (url) => Boolean(site && url) && /^https?:$/.test(url.protocol) && url.host !== site.host
  // The site's own address counts too when the site itself is on https: a common leftover after a move.
  const open = (url) => Boolean(site && url) && url.protocol === 'http:' && (outside(url) || site.protocol === 'https:')
  const own = (url) => Boolean(site && url) && url.host === site.host
  const hosts = (elements, name) => elements.map((element) => address(element, name).host)

  const code = [...all('script[src]').map((element) => [element, 'src']), ...all('iframe[src]').map((element) => [element, 'src']), ...all('link[rel~="stylesheet"][href]').map((element) => [element, 'href'])]
    .filter(([element, name]) => open(address(element, name)))
  add('fail', 'Code loaded without encryption', code.map(([element]) => element), 'Load it over https. On http, others on the network can change it.', code.map(([element, name]) => `${describe(element).split(' ')[0].replace('>', '')}> from ${address(element, name).host}`))
  const forms = all('form[action]').filter((form) => open(address(form, 'action')))
  add('fail', 'Form sent without encryption', forms, 'Send the form to an https address.', hosts(forms, 'action'))
  if (!admin) {
    const visitors = doc.documentElement.cloneNode(true)
    visitors.querySelectorAll(TOOLS).forEach((part) => part.remove())
    const text = visitors.outerHTML
    const secrets = SECRETS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)
    add('fail', 'Secret key in the page', secrets, 'If visitors get this page, they can read this key. Then replace it and keep the new one on the server.', secrets)
  } else {
    // Asked from the field's side: a field named elements would take the place of form.elements.
    const guarded = new Set([...doc.querySelectorAll('input[name*="nonce" i]')].map((field) => field.form))
    const unguarded = all('form').filter((form) => attribute(form, 'method').toLowerCase() === 'post' && own(address(form, 'action')) && !guarded.has(form))
    add('warn', 'Form may accept forged requests', unguarded, 'It has no WordPress nonce field. Without one, another site can send this form in your name.')
  }
  const scripts = all('script[src]').filter((script) => outside(address(script, 'src')) && !open(address(script, 'src')) && !attribute(script, 'integrity'))
  add('warn', 'Scripts from other sites', scripts, 'These sites can change what runs on this page. Keep only the ones you trust.', hosts(scripts, 'src'))
  const pictures = all('img[src]').filter((image) => open(address(image, 'src')))
  add('warn', 'Pictures loaded without encryption', pictures, 'Load them over https.', hosts(pictures, 'src'))
  if (!site) found.push({ status: 'warn', kind: 'Addresses not checked', total: 0, message: 'The site did not give its own address.', fix: 'Run the checks again, or look at this page by hand.' })
  return found
}

export function reviewPage(html, { home, admin, parse = (text) => new DOMParser().parseFromString(text, 'text/html') } = {}) {
  const doc = parse(html)
  return { accessibility: reviewAccessibility(doc, { admin }), security: reviewSecurity(doc, { home, admin }) }
}
