const isAttention = (record) => record.escalated === true || record.regression === true

export const isUnlabeled = (record) =>
  record.deliverySurface.length === 0
  || record.capability.length === 0
  || record.rcaClass === null

const keysOf = (records) => records.map((record) => record.key).toSorted()

export function buildQueue(records) {
  const list = records ?? []
  const attention = keysOf(list.filter((record) => isAttention(record) && isUnlabeled(record)))
  const attentionSet = new Set(attention)
  const restUnlabeled = keysOf(list.filter((record) =>
    !attentionSet.has(record.key) && isUnlabeled(record)))
  const labeled = keysOf(list.filter((record) => !isUnlabeled(record)))
  return { attention, rest: [...restUnlabeled, ...labeled] }
}
