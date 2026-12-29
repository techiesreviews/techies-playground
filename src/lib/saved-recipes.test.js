import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecipeLibrary } from './recipe-library.js'
import { parseSavedRecipes, replaceSavedRecipe, SAVED_RECIPES_KEY, serializeSavedRecipes, updateSavedRecipes, upsertSavedRecipe } from './saved-recipes.js'
import { validateRecipe } from './recipe.js'

test('saves and replaces recipes by their normalized name', () => {
  const first = upsertSavedRecipe([], { name: 'Unblock stack', plugins: ['unblock'] }, 'first')
  const second = upsertSavedRecipe(first, { name: 'Unblock stack', plugins: ['unblock', 'seo'] }, 'second')
  assert.equal(second.length, 1)
  assert.equal(second[0].savedAt, 'second')
  assert.deepEqual(second[0].recipe.plugins, ['unblock', 'seo'])
})

test('updates and renames an existing saved recipe without leaving the old record', () => {
  const records = upsertSavedRecipe([], { name: 'Old name', plugins: ['one'] }, 'first')
  const updated = replaceSavedRecipe(records, 'old-name', { name: 'New name', plugins: ['two'] }, 'second')
  assert.equal(updated.length, 1)
  assert.equal(updated[0].id, 'new-name')
  assert.deepEqual(updated[0].recipe.plugins, ['two'])
})

test('round trips safe saved recipes and drops invalid records', () => {
  const records = upsertSavedRecipe([], { name: 'Safe stack', plugins: [] }, 'now')
  assert.deepEqual(parseSavedRecipes(serializeSavedRecipes(records)), records)
  assert.deepEqual(parseSavedRecipes('[{"recipe":{"licenseKey":"unsafe"}}]'), [])
  assert.deepEqual(parseSavedRecipes(JSON.stringify([...records, { recipe: { licenseKey: 'unsafe' } }])), records)
})

test('unreadable saved recipe lists report an error and cannot be overwritten', async () => {
  for (const raw of ['{damaged', '{}', 'null', '42', '"recipes"', '']) {
    let stored = raw
    const storage = { getItem: () => stored, setItem: (_key, value) => { stored = value } }
    assert.throws(() => parseSavedRecipes(raw), /Saved recipes could not be read/)
    await assert.rejects(updateSavedRecipes(storage, (records) => upsertSavedRecipe(records, { name: 'New' }), null), /Saved recipes could not be read/)
    assert.equal(storage.getItem(SAVED_RECIPES_KEY), raw)
  }
  assert.deepEqual(parseSavedRecipes(null), [])
  assert.deepEqual(parseSavedRecipes('[]'), [])
})

for (const [existing, incoming] of [['A', 'A'], ['Café!', ' Café! '], ['東京', ' 東京 ']]) {
  test(`a new draft named ${incoming} needs permission to replace ${existing}`, async () => {
    const records = upsertSavedRecipe([], { name: existing }, 'first')
    let writes = 0
    const library = createRecipeLibrary({
      getItem: () => serializeSavedRecipes(records),
      setItem: () => { writes += 1 },
    }, null)
    await assert.rejects(library.save({ name: incoming }), {
      code: 'RECIPE_NAME_TAKEN', existingName: existing,
    })
    assert.equal(writes, 0)
  })
}

test('a save checks for names taken while it waited for the storage lock', async () => {
  let raw = null
  let writes = 0
  const library = createRecipeLibrary({
    getItem: () => raw,
    setItem: () => { writes += 1 },
  }, {
    request(key, write) {
      assert.equal(key, SAVED_RECIPES_KEY)
      raw = serializeSavedRecipes(upsertSavedRecipe([], { name: 'A' }))
      return write()
    },
  })
  await assert.rejects(library.save({ name: 'A' }), { code: 'RECIPE_NAME_TAKEN', existingName: 'A' })
  assert.equal(writes, 0)
})

test('short IDs stay unique even when another name uses the first suffix', () => {
  for (const [first, second] of [['Shop', 'Shop!'], ['Café!', 'CAF'], ['東京', '서울'], ['a'.repeat(65), 'a'.repeat(66)]]) {
    const start = upsertSavedRecipe([], { name: first })
    const [, original] = upsertSavedRecipe(start, { name: second })
    assert.deepEqual(original, start[0])
    const [taken] = upsertSavedRecipe(start, { name: second })
    const records = upsertSavedRecipe([{ ...taken, recipe: { name: 'Third' } }, ...start], { name: second })
    assert.equal(new Set(records.map(row => row.id)).size, 3)
    assert.ok(records[0].id.length <= 64)
  }
})

test('legacy rows with duplicate or absent IDs keep their own contents after a write', () => {
  const rows = parseSavedRecipes(JSON.stringify([
    { id: 'recipe', recipe: { name: '東京' } },
    { id: 'recipe', recipe: { name: '大阪' } },
    { recipe: { name: '서울' } },
    { id: 'recipe-2', recipe: { name: 'Shop' } },
  ]))
  assert.equal(new Set(rows.map(row => row.id)).size, 4)
  assert.equal(rows[3].id, 'recipe-2')
  const updated = upsertSavedRecipe(rows, { name: '大阪', siteTitle: 'New' })
  assert.equal(updated[0].id, rows[1].id)
  assert.deepEqual(parseSavedRecipes(serializeSavedRecipes(updated)).map(row => row.recipe.name), ['大阪', '東京', '서울', 'Shop'])
})

test('a chosen duplicate from an older launcher updates only the version opened', async () => {
  const first = upsertSavedRecipe([], { name: '東京' })[0]
  const second = { ...first, id: 'recipe-2' }
  let raw = serializeSavedRecipes([first, second])
  const library = createRecipeLibrary({ getItem: () => raw, setItem: (_, value) => { raw = value } }, null)
  const rows = await library.save({ name: '東京', siteTitle: 'New' }, undefined, JSON.stringify(second))
  assert.equal(rows[0].id, second.id)
  assert.deepEqual(rows[1], first)
})

test('a full-length base that already ends in the first suffix leaves room for another ID', () => {
  const name = 'x'.repeat(62) + '-2'
  const original = upsertSavedRecipe([], { name })
  const [copy, first] = upsertSavedRecipe(original, { name: name + '!' })
  assert.equal(first.id, name)
  assert.equal(copy.id, 'x'.repeat(62) + '-3')
})

test('two Unicode spellings of a name keep a recipe and a site each', async () => {
  const { siteIdentity } = await import('./playground-persistence.js')
  const [first, second] = ['NFC', 'NFD'].map(form => validateRecipe({ name: 'ガイド'.normalize(form), plugins: [] }))
  const rows = upsertSavedRecipe(upsertSavedRecipe([], first), second)
  assert.deepEqual(rows.map(row => row.recipe.name), [second.name, first.name])
  assert.notEqual(rows[0].id, rows[1].id)
  assert.notEqual(siteIdentity(first), siteIdentity(second))
})
