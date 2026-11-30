// The Northstar practice page's one script. The button already works without it (it points at
// the production blueprint); on HTTPS sites this points it at the blueprint served by the site you
// are on, so the preview opens the preview's copy.
export const NORTHSTAR_BLUEPRINT_PATH = '/northstar/blueprint.json'

export function northstarLaunchUrl(origin) {
  const url = new URL('https://playground.wordpress.net/')
  url.searchParams.set('storage', 'temp')
  url.searchParams.set('blueprint-url', new URL(NORTHSTAR_BLUEPRINT_PATH, origin).href)
  return url.href
}

// The public Playground cannot fetch a Blueprint from a plain-http origin (a local dev server),
// so those keep the production link.
export function northstarButtonHref({ protocol, origin }) {
  return northstarLaunchUrl(protocol === 'https:' ? origin : 'https://play.techies.tools')
}

if (typeof document !== 'undefined') {
  const button = document.getElementById('open-practice-site')
  if (button) button.href = northstarButtonHref(location)
}
