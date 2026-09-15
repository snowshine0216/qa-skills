import { sha256Hex } from '../evidence/identity.mjs'

export const EXECUTION_SEARCH_SCHEMA = 'cdt-historical-search-provenance/v1'

export function opaqueSourceRootId(canonicalRoot) {
  return sha256Hex(String(canonicalRoot))
}

export function opaqueRunIdentity(sourceRootId, runIdentity) {
  return sha256Hex(`${sourceRootId}${runIdentity}`)
}

export function addIo(left = {}, right = {}) {
  return {
    directoryList: (left.directoryList ?? 0) + (right.directoryList ?? 0),
    fileRead: (left.fileRead ?? 0) + (right.fileRead ?? 0),
    providerRequest: (left.providerRequest ?? 0) + (right.providerRequest ?? 0),
  }
}

export function requestCountOf(io = {}) {
  const values = [io.directoryList, io.fileRead, io.providerRequest]
  if (values.some((value) => value == null)) return null
  return values.reduce((sum, value) => sum + value, 0)
}

export function distinctContentDigests(files = []) {
  const seen = new Set()
  return files.flatMap((file) => {
    const key = `${file.relativePath}:${file.sha256}`
    if (file.sha256 == null || seen.has(key)) return []
    seen.add(key)
    return [{
      representation: 'local-file',
      contentDigest: file.sha256,
      byteLength: file.byteLength,
      wireBytesDigest: null,
      sanitizedDerivativeDigest: null,
    }]
  })
}

export function deriveExecutionSearchStatus({
  attempted = false, truncated = false, permissionDenied = false, missingRoot = false, itemCount = 0,
} = {}) {
  if (!attempted) return 'not-attempted'
  if (truncated) return 'truncated'
  if (permissionDenied) return 'permission-denied'
  if (missingRoot && itemCount === 0) return 'identity-unresolved'
  if (itemCount === 0) return 'not-found-in-scope'
  return 'captured'
}

function reasonOf(status, reason) {
  if (status === 'not-attempted') return 'execution-search-not-attempted'
  if (status === 'identity-unresolved') return reason ?? 'execution-root-not-found'
  if (status === 'truncated' || status === 'permission-denied') return reason ?? status
  return reason ?? null
}

function missingDimensionsOf(status) {
  if (status === 'not-attempted') return ['execution-source']
  if (status === 'identity-unresolved') return ['execution-root']
  if (status === 'truncated' || status === 'permission-denied') return ['execution-remainder']
  return []
}

export function buildExecutionSearch({
  featureKey, sourceRootIds = [], inspectedRunIds = [], skippedRunIds = [],
  status, reason, complete, io, contentDigests = [], maxRuns, maxFiles,
} = {}) {
  const truncated = status === 'truncated'
  return {
    schemaVersion: EXECUTION_SEARCH_SCHEMA,
    status,
    reason: reasonOf(status, reason),
    complete: truncated ? false : complete === true,
    inventoryComplete: false,
    truncated,
    scope: {
      featureKey: featureKey ?? null,
      sourceRootIds: [...sourceRootIds],
      inspectedRunIds: [...inspectedRunIds],
      skippedRunIds: [...skippedRunIds],
      missingDimensions: missingDimensionsOf(status),
    },
    limits: { maxRuns: maxRuns ?? null, maxFiles: maxFiles ?? null },
    requestCount: requestCountOf(io) ?? 0,
    pageCount: 0,
    itemCount: contentDigests.length,
    contentDigests: [...contentDigests],
  }
}
