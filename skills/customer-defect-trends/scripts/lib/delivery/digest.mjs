import { createHash } from 'node:crypto'

const bytesOf = (value) => (typeof value === 'string' ? value : JSON.stringify(value ?? null))

export function digestOf(value) {
  return createHash('sha256').update(bytesOf(value)).digest('hex')
}

export function bindLink({ snapshotId, sourceIdentity, content } = {}) {
  return {
    snapshotId,
    sourceDigest: digestOf(sourceIdentity),
    contentDigest: digestOf(content),
    locator: sourceIdentity?.locator ?? null,
  }
}

const timeMs = (value) => {
  if (value == null) return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

const matchesPath = (path, prefixes) => {
  if (!Array.isArray(prefixes) || prefixes.length === 0) return true
  return prefixes.some((prefix) => String(path ?? '').startsWith(prefix))
}

const inSearchScope = (item, scope = {}) => {
  if (scope.product && item.product !== scope.product) return false
  if (scope.repo && item.repo !== scope.repo) return false
  if (!matchesPath(item.path, scope.paths)) return false
  const occurred = timeMs(item.occurredAt)
  const from = timeMs(scope.from)
  const to = timeMs(scope.to)
  if (from != null && (occurred == null || occurred < from)) return false
  if (to != null && (occurred == null || occurred > to)) return false
  return true
}

export function invalidateAbsence({ previousAbsence, newlyIndexedEvidence } = {}) {
  const evidence = Array.isArray(newlyIndexedEvidence) ? newlyIndexedEvidence : []
  const hits = evidence.filter((item) => inSearchScope(item, previousAbsence?.searchScope))
  if (hits.length === 0) {
    return { ...previousAbsence, status: previousAbsence?.status ?? 'no-evidence' }
  }
  return {
    ...previousAbsence,
    status: 'invalidated',
    reason: 'newly-indexed-evidence',
  }
}
