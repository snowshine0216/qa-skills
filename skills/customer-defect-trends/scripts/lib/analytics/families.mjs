const uniqueSorted = (values) => [...new Set(values)].sort()

const createUnionFind = () => {
  const parent = new Map()
  const find = (id) => {
    if (!parent.has(id)) parent.set(id, id)
    if (parent.get(id) !== id) parent.set(id, find(parent.get(id)))
    return parent.get(id)
  }
  const union = (left, right) => {
    const rootLeft = find(left)
    const rootRight = find(right)
    if (rootLeft === rootRight) return
    if (rootLeft < rootRight) parent.set(rootRight, rootLeft)
    else parent.set(rootLeft, rootRight)
  }
  return { find, union }
}

const groupByRoot = (list, find) =>
  list.reduce((groups, row) => {
    const root = find(row.id)
    groups.set(root, [...(groups.get(root) ?? []), row])
    return groups
  }, new Map())

const earliestTimestamp = (values) => {
  const times = values.filter((value) => value != null && !Number.isNaN(Date.parse(value)))
  if (times.length === 0) return null
  return [...times].sort((a, b) => Date.parse(a) - Date.parse(b) || String(a).localeCompare(String(b)))[0]
}

const mergeBeforeRelease = (rows) => {
  if (rows.some((row) => row.beforeRelease === true)) return true
  if (rows.every((row) => row.beforeRelease === false)) return false
  return null
}

const channelOf = (rows, channel) => {
  const members = rows.filter((row) => row.channel === channel)
  if (members.length === 0) return null
  const keys = uniqueSorted(members.map((row) => row.id))
  const firstDetectedAt = earliestTimestamp(members.map((row) => row.firstDetectedAt))
  if (channel === 'test') {
    return { keys, firstDetectedAt, beforeRelease: mergeBeforeRelease(members) }
  }
  return { keys, firstDetectedAt }
}

const familyConfirmation = (members) => {
  const unresolvedAlias = members.some((row) =>
    row.aliasEvidence === 'unresolved' && (row.aliases ?? []).length > 0)
  if (unresolvedAlias) return 'unresolved'
  return members.every((row) => row.confirmed === true) ? 'confirmed' : 'unresolved'
}

const familyIdOf = (members) => {
  const confirmed = members.filter((row) => row.confirmed === true).map((row) => row.id)
  const pool = confirmed.length > 0 ? confirmed : members.map((row) => row.id)
  return uniqueSorted(pool)[0]
}

const mergeCdaProof = (members) => {
  const proofs = members.map((row) => row.cdaProof).filter(Boolean)
  const proven = proofs.find((proof) => (
    proof.status === 'proven'
    && proof.claim === 'introduction'
    && proof.applicable !== false
  ))
  return proven ?? proofs[0] ?? null
}

const buildFamily = (members) => ({
  familyId: familyIdOf(members),
  aliases: uniqueSorted([
    ...members.map((row) => row.id),
    ...members.flatMap((row) => row.aliases ?? []),
  ]),
  confirmation: familyConfirmation(members),
  channels: {
    test: channelOf(members, 'test'),
    customer: channelOf(members, 'customer'),
  },
  linkedChangeIds: uniqueSorted(members.flatMap((row) => row.linkedChangeIds ?? [])),
  surfaces: uniqueSorted(members.flatMap((row) => row.surfaces ?? [])),
  cdaProof: mergeCdaProof(members),
})

export function joinDefectFamilies(findings) {
  const list = Array.isArray(findings) ? findings : []
  if (list.length === 0) return []
  const { find, union } = createUnionFind()
  for (const row of list) {
    find(row.id)
    if (row.aliasEvidence !== 'supported') continue
    for (const alias of row.aliases ?? []) union(row.id, alias)
  }
  return [...groupByRoot(list, find).values()]
    .map(buildFamily)
    .sort((a, b) => a.familyId.localeCompare(b.familyId))
}

const detectedBeforeRelease = (family, cutoffAt) => {
  const test = family.channels?.test
  if (!test) return false
  if (test.beforeRelease === true) return true
  if (test.beforeRelease === false) return false
  if (test.firstDetectedAt == null || cutoffAt == null) return false
  return Date.parse(test.firstDetectedAt) <= Date.parse(cutoffAt)
}

export function partitionFamilies(families, { cutoffAt } = {}) {
  const list = Array.isArray(families) ? families : []
  const unresolved = list
    .filter((family) => family.confirmation !== 'confirmed')
    .map((family) => family.familyId)
  const confirmed = list.filter((family) => family.confirmation === 'confirmed')
  const T = confirmed
    .filter((family) => detectedBeforeRelease(family, cutoffAt))
    .map((family) => family.familyId)
  const C = confirmed
    .filter((family) => family.channels?.customer)
    .map((family) => family.familyId)
  const tSet = new Set(T)
  const cSet = new Set(C)
  return {
    T: uniqueSorted(T),
    C: uniqueSorted(C),
    O: uniqueSorted(T.filter((id) => cSet.has(id))),
    unresolved: uniqueSorted(unresolved),
    testOnly: uniqueSorted(T.filter((id) => !cSet.has(id))),
    customerOnly: uniqueSorted(C.filter((id) => !tSet.has(id))),
  }
}
