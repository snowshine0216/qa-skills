import { CORE_PROPERTIES, EXTRA_PROPERTIES } from './schema.mjs'

export function propertyRank(implicatedProperty) {
  if (implicatedProperty === 'applicability') return 0
  const coreIndex = CORE_PROPERTIES.indexOf(implicatedProperty)
  if (coreIndex >= 0) return coreIndex
  const extraIndex = EXTRA_PROPERTIES.indexOf(implicatedProperty)
  return 10 + (extraIndex >= 0 ? extraIndex : EXTRA_PROPERTIES.length)
}

export function itemPriority(item) {
  const kindRank = item.kind === 'contradictory_evidence' ? 0 : 1
  return kindRank * 100 + propertyRank(item.implicated_property)
}

export function sortClarificationItems(items) {
  return [...items]
    .sort((left, right) => {
      const delta = itemPriority(left) - itemPriority(right)
      if (delta !== 0) return delta
      return String(left.question_id).localeCompare(String(right.question_id))
    })
    .map((item) => ({ ...item, priority: itemPriority(item) }))
}
