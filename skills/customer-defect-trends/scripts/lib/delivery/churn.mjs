export const DEFAULT_CHURN_POLICY = Object.freeze({
  excludeKinds: Object.freeze(['generated', 'vendor', 'binary']),
  excludeMerges: true,
  renameHandling: 'content-delta',
})

const filesOf = (value) => (Array.isArray(value) ? value : value?.files ?? [])

const resolvePolicy = (policy) => ({
  ...DEFAULT_CHURN_POLICY,
  ...policy,
  excludeKinds: policy?.excludeKinds ?? DEFAULT_CHURN_POLICY.excludeKinds,
})

const isEligible = (file, policy) => !(policy.excludeKinds ?? []).includes(file.kind)

const countedForChurn = (file, policy) =>
  isEligible(file, policy) && !(policy.excludeMerges === true && file.isMerge === true)

export function isAggregatePlaceholder(file) {
  return file?.path === 'pr' && file?.kind === 'source' && file?.sha == null && file?.status == null
}

const sum = (files, key) => files.reduce((total, file) => total + (Number(file[key]) || 0), 0)

export function measureDeliveredChurn({ predecessor, delivered, policy } = {}) {
  const resolved = resolvePolicy(policy)
  const pred = filesOf(predecessor).filter((file) => isEligible(file, resolved))
  const counted = filesOf(delivered).filter((file) => countedForChurn(file, resolved))
  const added = sum(counted, 'added')
  const deleted = sum(counted, 'deleted')
  const churn = added + deleted
  const predecessorLoc = sum(pred, 'loc')
  if (predecessorLoc === 0) {
    return { added, deleted, churn, relative: null, category: 'new-component' }
  }
  return {
    added,
    deleted,
    churn,
    relative: churn / predecessorLoc,
    category: 'existing',
  }
}

const changeKey = (change) => change.canonicalId ?? change.changeId ?? null

const identityOf = (item) => {
  if (item == null) return null
  if (typeof item === 'string') return item
  return item.path ?? item.id ?? item.name ?? null
}

const distinctCount = (values) =>
  new Set((values ?? []).map(identityOf).filter((id) => id != null)).size

export function measureDevelopmentChurn({ changes, policy } = {}) {
  const resolved = resolvePolicy(policy)
  const seen = new Set()
  const counted = []
  for (const change of (Array.isArray(changes) ? changes : [])) {
    const id = changeKey(change)
    if (id != null) {
      if (seen.has(id)) continue
      seen.add(id)
    }
    if (resolved.excludeMerges === true && change.isMerge === true) continue
    counted.push(...filesOf(change).filter((file) => countedForChurn(file, resolved)))
  }
  const added = sum(counted, 'added')
  const deleted = sum(counted, 'deleted')
  return { added, deleted, churn: added + deleted }
}

export function measureChangeSpread({ files, components, contracts, fileInventoryStatus } = {}) {
  const eligible = filesOf(files).filter((file) => !isAggregatePlaceholder(file))
  const inventory = fileInventoryStatus?.status
  const fileCount = eligible.length === 0 && inventory != null && inventory !== 'complete'
    ? null
    : distinctCount(eligible)
  return {
    fileCount,
    componentCount: distinctCount(components),
    contractCount: distinctCount(contracts),
  }
}

export function measureRepeatedModification({
  files,
  canonicalChangeIdsByFile,
  threshold = 2,
  policy,
} = {}) {
  const resolved = resolvePolicy(policy)
  const eligible = filesOf(files).filter((file) => (
    isEligible(file, resolved) && !isAggregatePlaceholder(file)
  ))
  const repeated = eligible.filter((file) => {
    const ids = new Set(canonicalChangeIdsByFile?.[file.path] ?? [])
    return ids.size >= threshold
  })
  const eligibleCount = eligible.length
  return {
    threshold,
    repeatedCount: repeated.length,
    eligibleCount,
    share: eligibleCount === 0 ? null : repeated.length / eligibleCount,
  }
}
