// Run these checks from T3 preview_evaluate in a disposable localhost browser profile.
// This harness uses only synthetic credentials and never calls a license vendor.
export const pause = () => new Promise((resolve) => setTimeout(resolve, 80))
export function check(value, message) { if (!value) throw new Error(message) }
export function setValue(element, value) {
  check(element, 'Expected input exists')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}
export function button(text, root = document) {
  const element = [...root.querySelectorAll('button')].find((item) => item.textContent.trim() === text)
  check(element, `Expected button: ${text}`)
  return element
}
export async function ensureThemes() {
  if (!document.getElementById('theme-license-demo')) {
    [...document.querySelectorAll('button')].find((item) => item.textContent.startsWith('Choose themes')).click()
    await pause()
  }
}
export async function upload(paths, inputName = 'theme-zips') {
  const transfer = new DataTransfer()
  for (const path of paths) transfer.items.add(new File([await (await fetch(path)).blob()], path.split('/').pop(), { type: 'application/zip' }))
  const input = document.querySelector(`[name="${inputName}"]`)
  input.files = transfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await pause()
}
export async function saveFirst() {
  setValue(document.getElementById('add-key-theme-license-demo-password'), 'synthetic browser password')
  setValue(document.getElementById('add-key-theme-license-demo-confirm'), 'synthetic browser password')
  setValue(document.getElementById('add-key-theme-license-demo-key'), 'synthetic-theme-one')
  await pause()
  button('Save key').click()
  for (let count = 0; count < 30 && document.getElementById('add-key-theme-license-demo-key'); count++) await pause()
  check(!document.getElementById('add-key-theme-license-demo-key'), 'Save closes form')
  const vault = await import('/src/lib/license-vault.js')
  const records = await vault.listLicenseMetadata()
  check(records.length === 1 && records[0].pluginId === 'theme:license-demo', 'Saved one theme key')
  return { saved: true, packageId: records[0].pluginId }
}
export async function selectionChecks() {
  await ensureThemes()
  document.getElementById('theme-license-demo').click()
  await pause()
  document.getElementById('add-theme-key-button-license-demo').click()
  await pause()
  setValue(document.getElementById('add-key-theme-license-demo-key'), 'synthetic-unsaved')
  await upload(['/demo/license-other.zip'])
  for (let count = 0; count < 30 && document.getElementById('add-key-theme-license-demo-key'); count++) await pause()
  check(!document.getElementById('add-key-theme-license-demo-key'), 'Uploading another theme closes form')
  document.getElementById('add-theme-key-button-license-demo').click()
  await pause()
  const key = document.getElementById('add-key-theme-license-demo-key')
  check(key.value === '', 'Reopened form starts empty')
  setValue(key, 'synthetic-unsaved-import')
  const { DEFAULT_RECIPE } = await import('/src/lib/recipe.js')
  const transfer = new DataTransfer()
  transfer.items.add(new File([JSON.stringify({ ...DEFAULT_RECIPE, name: 'Synthetic imported recipe', theme: 'license-demo' })], 'synthetic.recipe.json', { type: 'application/json' }))
  const input = document.querySelector('[name=recipe]')
  input.files = transfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await pause()
  check(!document.getElementById('add-key-theme-license-demo-key'), 'Recipe import changes theme and closes form')
  return { uploadClosesForm: true, importClosesForm: true, reopenedEmpty: true }
}
export async function multipleKeys() {
  const vault = await import('/src/lib/license-vault.js')
  const session = await import('/src/lib/vault-session.js')
  await vault.addLicense(session.getVaultSessionKey(), { name: 'Second named key', pluginId: 'theme:license-demo', licenseKey: 'synthetic-theme-two' })
  // Refresh metadata through the manager's existing notification path by adding a named plugin key.
  button('Copy key in Licenses; enter it in WordPress').click()
  await pause()
  button('Add license').click()
  await pause()
  const select = document.getElementById('license-package')
  select.value = 'plugin:license-demo'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  await pause()
  setValue(document.getElementById('license-name'), 'Identical slug plugin')
  setValue(document.getElementById('license-key'), 'synthetic-plugin-only')
  await pause()
  button('Encrypt and save').click()
  await pause()
  await pause()
  document.querySelector('[aria-label="Close license manager"]').click()
  await new Promise((resolve) => setTimeout(resolve, 220))
  document.getElementById('add-theme-key-button-license-demo').click()
  await pause()
  const chooser = document.getElementById('add-key-theme-license-demo-replacement')
  check(chooser && chooser.options.length === 3 && chooser.value === '', 'Multiple keys require explicit choice')
  const target = [...chooser.options].find((option) => option.textContent === 'Second named key').value
  chooser.value = target
  chooser.dispatchEvent(new Event('change', { bubbles: true }))
  setValue(document.getElementById('add-key-theme-license-demo-key'), 'synthetic-replacement')
  await pause()
  button('Save key').click()
  await pause()
  await pause()
  const records = await vault.listLicenseMetadata()
  check(records.filter((record) => record.pluginId === 'theme:license-demo').length === 2, 'Replacement preserves other named key')
  check(records.some((record) => record.name === 'Second named key' && record.id !== target), 'Replacement preserves chosen name')
  return { explicitChoice: true, themeKeys: 2, pluginKeys: records.filter((record) => record.pluginId === 'plugin:license-demo').length }
}
export async function managerChecks() {
  // The dialog uses measured fixed positioning, so disable CSS anchor support at the style level too.
  const style = document.createElement('style')
  style.textContent = '* { anchor-name: none !important; position-anchor: auto !important; }'
  document.head.append(style)
  const trigger = button('Copy key in Licenses; enter it in WordPress')
  trigger.scrollIntoView({ block: 'center' })
  trigger.click()
  await pause()
  await new Promise((resolve) => setTimeout(resolve, 260))
  const dialog = document.querySelector('[role=dialog]')
  const rect = dialog.getBoundingClientRect()
  check(rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight, 'Dialog fits viewport without anchors')
  check(dialog.contains(document.activeElement), 'Opening moves focus into manager')
  const copy = dialog.querySelector('[aria-label="Copy Second named key (Theme) license key"]')
  const remove = dialog.querySelector('[aria-label="Delete Second named key (Theme) license"]')
  check(copy && remove, 'Copy and Delete include package kind')
  let copied = ''
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value) => { copied = value } } })
  copy.click()
  await pause()
  check(copied === 'synthetic-replacement', 'Copy returns chosen synthetic key')
  remove.click()
  await pause()
  check(dialog.textContent.includes('Delete Second named key (Theme)?'), 'Delete confirmation includes kind')
  button('Cancel', dialog).click()
  document.querySelector('[aria-label="Close license manager"]').click()
  await new Promise((resolve) => setTimeout(resolve, 220))
  check(document.activeElement === trigger, 'Closing restores visible trigger focus')
  return { visibleWithoutAnchors: true, focusInside: true, focusRestored: true, copyCorrect: true, deleteKind: true }
}
export async function narrowChecks() {
  check(matchMedia('(pointer: fine)').matches, 'Check uses mouse, not touch')
  const row = document.getElementById('add-theme-key-button-license-demo').parentElement
  const text = row.querySelector('input[type=radio]').closest('label')
  const rect = row.getBoundingClientRect()
  const name = text.getBoundingClientRect()
  check(getComputedStyle(row).flexWrap === 'wrap', 'Theme row wraps for mouse')
  check(name.width >= 160, 'Theme label keeps usable width')
  check(rect.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth, 'No horizontal overflow')
  return { mouse: true, width: innerWidth, labelWidth: name.width, noOverflow: true }
}
export async function openStaleAdd() {
  document.getElementById('add-theme-key-button-license-other').click()
  await pause()
  setValue(document.getElementById('add-key-theme-license-other-key'), 'synthetic-stale-tab')
  return { staleFormOpen: true }
}
export async function rejectStaleAdd() {
  button('Save key').click()
  await pause()
  await pause()
  check([...document.querySelectorAll('[role=alert]')].some((element) => element.textContent.includes('Saved keys changed')), 'Stale Add reports changed keys')
  const vault = await import('/src/lib/license-vault.js')
  const records = (await vault.listLicenseMetadata()).filter((record) => record.pluginId === 'theme:license-other')
  check(records.length === 1, 'Stale Add leaves other tab key intact')
  button('Cancel', document.querySelector('[role=group]')).click()
  await pause()
  return { rejected: true, preservedRecords: records.length }
}

// Return coordinates for a real T3 pointer click; never call element.click for evidence.
export async function pointerTarget(element) {
  check(element, 'Pointer target exists')
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  await new Promise(resolve => setTimeout(resolve, 220))
  const rect = element.getBoundingClientRect()
  const panel = element.closest('[role=dialog]')?.getBoundingClientRect()
  check(rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight, 'Entire control is visible')
  if (panel) check(rect.top >= panel.top && rect.bottom <= panel.bottom, 'Control is inside dialog viewport')
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  check(element.contains(document.elementFromPoint(x, y)), 'Control owns pointer target')
  check(Number(getComputedStyle(element).opacity) > 0, 'Control is not transparent')
  return { x, y, width: rect.width, height: rect.height }
}

export function confirmationTarget() {
  const dialog = document.querySelector('[role=dialog]')
  const label = dialog.querySelector('.bg-red-50 p')
  check(label && label.textContent.includes('(Theme)'), 'Confirmation identifies theme')
  check(label.scrollWidth <= label.clientWidth && getComputedStyle(label).textOverflow !== 'ellipsis', 'Confirmation text wraps without clipping')
  return pointerTarget(button('Delete', dialog))
}
