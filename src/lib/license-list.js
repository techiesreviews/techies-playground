// The launcher's copy of the License vault's key list, and the one rule built on it: a
// setup with uploaded plugins may not launch until that list has been read without an
// error, so a launch never skips a saved key. The list state is
// { records, error, loading }; records stays null until the first read succeeds.
export const LICENSE_LIST_READ_ERROR = 'Saved license keys could not be read. Launch is paused for setups with uploaded plugins so saved keys are not skipped.'
export const LICENSE_LIST_RETRY_ERROR = 'Saved license keys still could not be read. Launch is paused for setups with uploaded plugins so saved keys are not skipped.'
export const LICENSE_READ_TIMEOUT_MS = 10000

export const UNREAD_LICENSE_LIST = Object.freeze({ records: null, error: '', loading: true })

export function licenseListUnavailable(list) {
  return list.records === null || Boolean(list.error) || list.loading
}

export function licenseListBlocksLaunch(recipe, list) {
  return Boolean(recipe?.plugins?.length) && licenseListUnavailable(list)
}

// savedKeyPackages is null while the list is unread, so the saved count shows as unknown.
export function keyCounts(recipe, savedKeyPackages) {
  return {
    total: recipe.plugins.length + (recipe.theme ? 1 : 0),
    saved: savedKeyPackages === null ? null : recipe.plugins.filter((id) => savedKeyPackages.has(`plugin:${id}`)).length + (recipe.theme && savedKeyPackages.has(`theme:${recipe.theme}`) ? 1 : 0),
  }
}

// Use only public metadata. The same label identifies an entry in the chooser and manager.
export function licenseRecordLabel(record, records) {
  const duplicates = records.filter(item => item.name === record.name && item.pluginId === record.pluginId)
  if (duplicates.length < 2) return record.name
  const date = record.createdAt || 'Unknown date'
  const ordinal = duplicates.map(item => item.id).sort().indexOf(record.id) + 1
  return `${ordinal} · ${record.name} · ${date}`
}
