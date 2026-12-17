// WordPress Playground prints PHP output before our marker, then a JSON line (or a value)
// after it. Each reader finds the last marker and takes what follows up to the line break.
export function readMarkerLine(text, marker) {
  if (typeof text !== 'string') return null
  const index = text.lastIndexOf(marker)
  if (index < 0) return null
  return text.slice(index + marker.length).split(/\r?\n/, 1)[0]
}
