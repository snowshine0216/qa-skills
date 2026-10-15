import { digestValue } from '../../evidence/codec.mjs'
import { sourceUsable } from './mapping.mjs'

const uniqueWorks = records => [...new Map(records.flatMap(record => record.works ?? [])
  .map(work => [digestValue(work), structuredClone(work)])).values()]

export function deduplicate(snapshot) {
  const keys = [...new Set(snapshot.issues.map(issue => issue.key))]
  const issues = keys.map(key => {
    const records = snapshot.issues.filter(issue => issue.key === key)
    const identities = new Set(records.map(record => digestValue({ ...record, works: [] })))
    return identities.size === 1 ? { ...records[0], works: uniqueWorks(records) } :
      { key, sourceConflict: true, competing: structuredClone(records), works: uniqueWorks(records) }
  })
  const inventoryKeys = snapshot.inventory.keys ?? []
  const missing = inventoryKeys.filter(key => !keys.includes(key)).map(key => ({ key, missingInventorySource: true }))
  const inventoryComplete = snapshot.inventory.status === 'complete' && snapshot.inventory.authoritative === true &&
    sourceUsable(snapshot, snapshot.inventory.sourceId, true) && snapshot.inventory.total === inventoryKeys.length &&
    new Set(inventoryKeys).size === inventoryKeys.length && !missing.length && keys.every(key => inventoryKeys.includes(key))
  return { ...snapshot, issues: [...issues, ...missing], inventoryComplete,
    sourceConflicts: issues.filter(issue => issue.sourceConflict).map(issue => issue.key) }
}
