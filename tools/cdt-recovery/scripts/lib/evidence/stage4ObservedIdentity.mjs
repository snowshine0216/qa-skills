import { orderAssetSet } from './stage3Evidence.mjs'

const listed = value => (Array.isArray(value) ? value : [])
const evidenceOf = journey => journey?.journeyEvidence ?? journey?.observations?.[0] ?? journey ?? {}
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E4.1', expected, actual })
const copyRow = row => (row == null || typeof row !== 'object' ? row : { ...row })

function uniqueRows(rows) {
  return [...listed(rows).reduce((acc, row) => {
    if (row == null || typeof row !== 'object') return acc
    const key = `${row.path}\0${row.sha256}`
    return acc.has(key) ? acc : acc.set(key, { ...row })
  }, new Map()).values()]
}

function hashesByPath(rows) {
  return listed(rows).reduce((acc, row) => {
    if (typeof row?.path !== 'string') return acc
    const hashes = acc.get(row.path) ?? new Set()
    return acc.set(row.path, new Set([...hashes, row.sha256]))
  }, new Map())
}

function conflictingRows(rows) {
  return [...hashesByPath(rows)].flatMap(([path, hashes]) => (
    hashes.size > 1 ? [{ path, sha256: [...hashes] }] : []
  ))
}

export function collectObservedAssetIssues(observed) {
  const conflicts = [...conflictingRows(observed?.scripts), ...conflictingRows(observed?.styles)]
  if (conflicts.length === 0) return []
  return [issue('SERVED_ASSET_HASH_CONFLICT', 'single sha256 per observed path', conflicts)]
}

function actualObservedAssetSet(observed) {
  if (observed == null || typeof observed !== 'object' || Array.isArray(observed)) return observed
  return orderAssetSet({
    ...observed,
    ...(observed.index === undefined ? {} : { index: copyRow(observed.index) }),
    scripts: uniqueRows(observed.scripts),
    styles: uniqueRows(observed.styles),
  })
}

export function projectObservedAssetSet(observed, expected) {
  if (expected == null) return orderAssetSet(observed)
  return actualObservedAssetSet(observed)
}

function observedBundleVersion(row, evidence) {
  return evidence.matrixPins?.['release-entry']?.context?.bundleVersion
    ?? evidence.matrixPins?.['case-entry']?.context?.bundleVersion
    ?? row.manager?.bundleVersion
    ?? ''
}

export function observedStage4Identity(journeys, staticSha, expectedIdentity) {
  const row = journeys.find(item => item.manager) ?? journeys[0] ?? {}
  const evidence = evidenceOf(row)
  const assets = row.servedAssets ?? evidence.servedAssets
  return {
    candidateRevision: row.identity?.candidateRevision,
    staticSha: staticSha ?? row.identity?.staticSha,
    snapshotId: row.manager?.snapshotId, bundleVersion: observedBundleVersion(row, evidence),
    reviewRevision: row.manager?.reviewRevision,
    originContext: row.queue?.context ?? evidence.queue?.context,
    queueContext: row.queue?.context ?? evidence.queue?.context,
    assetSet: projectObservedAssetSet(assets, expectedIdentity?.assetSet),
    casePins: row.casePins ?? evidence.casePins,
    testEvidencePins: evidence.testEvidencePins, releaseBundlePins: evidence.releaseBundlePins,
  }
}
