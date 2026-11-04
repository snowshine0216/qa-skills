import { verificationInstant } from './instant.mjs'

function labelList(value) {
  if (value == null || value === '') return []
  if (typeof value !== 'string' || !/^[\w, -]+$/.test(value)) return null
  return value.split(/[,\s]+/).filter(Boolean)
}

// Pure: provider label changes newest first, or null when any entry is malformed, unorderable or after observation.
export function transitionsOf(observation) {
  if ((observation.history?.entries ?? []).some(entry => entry.items != null && !Array.isArray(entry.items))) return null
  const transitions = (observation.history?.entries ?? []).flatMap(entry => (entry.items ?? [])
    .filter(item => typeof item?.field === 'string' && item.field.toLowerCase() === 'labels').map(item => ({
      at: verificationInstant(entry.created), created: entry.created ?? null,
      from: labelList(item.fromString), to: labelList(item.toString), id: entry.id ?? null,
    })))
  const observed = verificationInstant(observation.observedAt)
  if (transitions.some(item => item.at == null || !item.from || !item.to || (observed != null && item.at > observed))) return null
  if (new Set(transitions.map(item => item.at)).size !== transitions.length) return null
  return transitions.toSorted((left, right) => right.at - left.at)
}
