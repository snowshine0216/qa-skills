import { resolveArtifactApplicability } from './artifact.mjs'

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

const groupStatus = (ids, unresolvedIds) => {
  if (ids.length > 1) return 'supported'
  if (ids.some((id) => unresolvedIds.has(id))) return 'unresolved'
  return 'unmapped'
}

export function mapFindingAliases({ findings, aliasPairs } = {}) {
  const list = Array.isArray(findings) ? findings : []
  const pairs = Array.isArray(aliasPairs) ? aliasPairs : []
  const { find, union } = createUnionFind()
  for (const row of list) find(row.id)
  const unresolvedIds = new Set()
  for (const pair of pairs) {
    find(pair.left)
    find(pair.right)
    if (pair.evidence === 'supported') union(pair.left, pair.right)
    else {
      unresolvedIds.add(pair.left)
      unresolvedIds.add(pair.right)
    }
  }
  const grouped = new Map()
  for (const id of uniqueSorted([
    ...list.map((row) => row.id),
    ...pairs.flatMap((pair) => [pair.left, pair.right]),
  ])) {
    const root = find(id)
    grouped.set(root, [...(grouped.get(root) ?? []), id])
  }
  const groups = [...grouped.values()]
    .map((memberIds) => {
      const ids = uniqueSorted(memberIds)
      return { ids, status: groupStatus(ids, unresolvedIds) }
    })
    .sort((left, right) => left.ids[0].localeCompare(right.ids[0]))
  return { groups }
}

export function mapArtifactIdentity({ tested, delivered, equivalence, manifest } = {}) {
  const result = resolveArtifactApplicability({
    testedArtifact: tested,
    deliveredArtifact: delivered,
    equivalence,
    manifest,
  })
  if (result.status !== 'applicable_equivalent') return result
  return { ...result, evidenceDigest: equivalence?.evidenceDigest ?? null }
}
