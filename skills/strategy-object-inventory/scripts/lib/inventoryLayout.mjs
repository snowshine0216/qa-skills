import { inventoryError } from './inventoryErrors.mjs'

export const INVENTORY_CATEGORIES = Object.freeze(['report', 'dashboard', 'document', 'user', 'others'])
export const SHARD_FILES = Object.freeze({ report: 'report.json', dashboard: 'dashboard.json', document: 'document.json', user: 'user.json', others: 'others.json' })

export function categoryForObjectType(type) {
  return ['report', 'dashboard', 'document', 'user'].includes(type) ? type : 'others'
}

export function partitionObjects(objects = []) {
  const initial = Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, []]))
  return objects.reduce((result, object, position) => {
    const category = categoryForObjectType(object?.object_type)
    return { ...result, [category]: [...result[category], { position, object }] }
  }, initial)
}

function validateEntry(entry, category) {
  if (Object.keys(entry ?? {}).sort().join(',') !== 'object,position') throw inventoryError('INVENTORY_LAYOUT_INVALID', `invalid entry in ${category}`)
  if (!Number.isInteger(entry.position) || entry.position < 0) throw inventoryError('INVENTORY_LAYOUT_INVALID', `invalid position in ${category}`)
  if (categoryForObjectType(entry.object?.object_type) !== category) throw inventoryError('INVENTORY_LAYOUT_INVALID', `object stored in wrong category ${category}`)
}

export function validateShardMap(shards) {
  if (Object.keys(shards ?? {}).sort().join(',') !== [...INVENTORY_CATEGORIES].sort().join(',')) throw inventoryError('INVENTORY_LAYOUT_INVALID', 'expected exactly five categories')
  for (const category of INVENTORY_CATEGORIES) {
    if (!Array.isArray(shards[category])) throw inventoryError('INVENTORY_LAYOUT_INVALID', `${category} must be an array`)
    shards[category].forEach((entry) => validateEntry(entry, category))
  }
  return shards
}

export function assembleObjects(shards) {
  validateShardMap(shards)
  const entries = INVENTORY_CATEGORIES.flatMap((category) => shards[category]).sort((a, b) => a.position - b.position)
  entries.forEach((entry, expected) => {
    if (entry.position !== expected) throw inventoryError('INVENTORY_LAYOUT_INVALID', 'positions must be contiguous and unique')
  })
  return entries.map(({ object }) => object)
}
