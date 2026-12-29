import { fullRecipeName, normalizePluginId, validateRecipe } from './recipe.js'

export const SAVED_RECIPES_KEY = 'private-playground-launcher:saved-recipes'
export const SAVED_RECIPES_READ_ERROR = 'Saved recipes could not be read. Stored data was kept.'

function availableId(name, used) {
  const base = normalizePluginId(name) || 'recipe'
  if (!used.has(base)) return base
  // Try one more suffix than there are IDs. The base itself may already end in -2.
  for (let number = 2; number <= used.size + 2; number++) {
    const suffix = '-' + number
    const id = base.slice(0, 64 - suffix.length).replace(/-$/, '') + suffix
    if (!used.has(id)) return id
  }
  throw new Error('Could not choose a recipe ID.')
}

export function parseSavedRecipes(serialized) {
  if (serialized == null) return []
  try {
    const records = JSON.parse(serialized)
    if (!Array.isArray(records)) throw new Error(SAVED_RECIPES_READ_ERROR)
    const valid = records.flatMap((record) => {
      try {
        if (!record || typeof record !== 'object') return []
        return [{
          id: String(record.id || ''),
          savedAt: String(record.savedAt || ''),
          recipe: validateRecipe(record.recipe),
        }]
      } catch {
        return []
      }
    })
    // Reserve all explicit IDs before assigning missing or repeated ones.
    const reserved = new Set(valid.map(row => row.id))
    const seen = new Set()
    for (const row of valid) {
      if (!row.id || seen.has(row.id)) {
        row.id = availableId(row.recipe.name, reserved)
        reserved.add(row.id)
      }
      seen.add(row.id)
    }
    return valid
  } catch {
    throw new Error(SAVED_RECIPES_READ_ERROR)
  }
}

export function planRecipeSave(records, recordId, candidate, approvedVersion, savedAt = new Date().toISOString()) {
  const recipe = validateRecipe(candidate)
  const fullName = fullRecipeName(recipe.name)
  const matches = records.filter(row => fullRecipeName(row.recipe.name) === fullName)
  // Older launchers can leave two rows with the same name. Prefer the one opened.
  const destination = matches.find(row => row.id === recordId) ||
    (approvedVersion && matches.find(row => JSON.stringify(row) === approvedVersion)) ||
    matches[0]
  const remaining = records.filter(row => row.id !== recordId && row !== destination)
  const id = destination?.id ?? availableId(recipe.name, new Set(remaining.map(row => row.id)))
  return { destination, records: [{ id, savedAt, recipe }, ...remaining] }
}

export function upsertSavedRecipe(records, candidate, savedAt) {
  return replaceSavedRecipe(records, '', candidate, savedAt)
}

export function replaceSavedRecipe(records, recordId, candidate, savedAt) {
  return planRecipeSave(records, recordId, candidate, undefined, savedAt).records
}

export function serializeSavedRecipes(records) {
  return JSON.stringify(records.map((record) => ({
    id: record.id,
    savedAt: record.savedAt,
    recipe: validateRecipe(record.recipe),
  })))
}

export async function updateSavedRecipes(storage, update, locks = globalThis.navigator?.locks) {
  // Return a rejected promise on conflict so Node releases the Web Lock before a retry.
  const write = async () => {
    const records = update(parseSavedRecipes(storage.getItem(SAVED_RECIPES_KEY)))
    storage.setItem(SAVED_RECIPES_KEY, serializeSavedRecipes(records))
    return records
  }
  // Serialize cooperating tabs where Web Locks are available; always read at write time.
  return locks ? locks.request(SAVED_RECIPES_KEY, write) : write()
}
