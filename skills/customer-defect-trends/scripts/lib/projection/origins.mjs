import { isFullRefreshComplete } from '../refresh/status.mjs'
import { parseBuildNumber } from '../series/buildNumber.mjs'
import { classifyOriginState, orderOf, selectAcceptedOrigin } from './originDecisions.mjs'

const SCHEMA = 'customer-defect-trends-origins/v1'
const DEFINITION = 'customer-origins/v1'
const SCOPE_SCHEMA = 'customer-defect-trends-origin-scope/v1'
const BUCKETS = Object.freeze(['earlier-release', 'same-release', 'later-label', 'source-release-unknown', 'unknown'])
const LABELS = Object.freeze({
  'earlier-release': 'Earlier release', 'same-release': 'Same release',
  'later-label': 'Later source-release label.', 'source-release-unknown': 'Source release unknown',
  unknown: 'Unknown source',
})

const unique = (values) => [...new Set(values)]
const sorted = (values) => [...values].toSorted()
const lineageOf = (lineage, key) => (Array.isArray(lineage)
  ? lineage.find((row) => row?.key === key) : lineage?.[key]) ?? { key }

function parseReportBuild(raw) {
  const rawReportBuild = typeof raw === 'string' ? raw : ''
  const calendar = parseBuildNumber(rawReportBuild).calendar
  const reportBuild = calendar === '' ? null : calendar
  return { rawReportBuild, reportBuild, reportBuildState: reportBuild == null ? 'unknown' : 'known' }
}

function inScope(report, scope = {}) {
  if (scope.reportBuildState === 'unknown') return report.reportBuildState === 'unknown'
  return scope.reportBuild == null || report.reportBuild === scope.reportBuild
}

function requestedToken(scope = {}) {
  return scope.reportBuildState === 'unknown' ? 'unknown' : (scope.reportBuild ?? null)
}

function originScopeState({ originScope, population, context, token }) {
  if (originScope == null) return 'absent'
  const digest = population?.digest ?? population?.populationDigest
  const builds = originScope.reportBuilds
  const valid = originScope.schemaVersion === SCOPE_SCHEMA
    && originScope.snapshotId === context.snapshotId && originScope.complete === true
    && Array.isArray(builds) && typeof digest === 'string' && digest !== ''
    && originScope.populationDigest === digest
  if (!valid) return 'invalid'
  return token != null && builds.includes(token) ? 'covers' : 'valid'
}

function coverageOf({ records, population, refreshManifest, searchReceipt, originScope, context, scope }) {
  const keys = [...(population?.activeKeys ?? [])]
  const uniqueKeys = keys.length === new Set(keys).size
  const present = keys.every((key) => (records ?? []).some((row) => row.key === key))
  const snapshotOk = population?.snapshotId === context.snapshotId && refreshManifest?.snapshotId === context.snapshotId
  const refreshOk = isFullRefreshComplete(refreshManifest)
  const searchOk = searchReceipt?.complete === true && searchReceipt.itemCount === new Set(keys).size
  const token = requestedToken(scope)
  const meta = { fullRefreshComplete: refreshOk, manifestDigest: refreshManifest?.digest ?? null }
  const receipt = originScopeState({ originScope, population, context, token })
  if (receipt === 'invalid') return { ...meta, evaluationStatus: 'unknown', reason: 'origin-scope-invalid' }
  const scopedZero = receipt === 'covers'
  if ((records ?? []).length === 0 && !scopedZero) return { ...meta, evaluationStatus: 'not-evaluated' }
  if (!(uniqueKeys && present && snapshotOk && refreshOk && searchOk && keys.length > 0)) {
    return { ...meta, evaluationStatus: 'unknown', reason: 'unsupported-legacy-scope' }
  }
  const reports = (records ?? []).filter((row) => keys.includes(row.key)).map((row) => parseReportBuild(row.reportBuild))
  const observed = token === 'unknown'
    ? reports.some((row) => row.reportBuildState === 'unknown')
    : token == null || reports.some((row) => row.reportBuild === token)
  return { ...meta, evaluationStatus: observed || scopedZero ? 'evaluated' : 'not-evaluated' }
}

function pinContext(context = {}) {
  return {
    snapshotId: context.snapshotId ?? null, reviewRevision: context.reviewRevision ?? null,
    lineageRevision: context.lineageRevision ?? null, featureRelease: null, bundleVersion: null,
    caseRevision: null, definitionVersion: DEFINITION,
  }
}

function dedupe(rows) {
  const seen = new Set()
  return rows.filter((row) => !seen.has(row.key) && seen.add(row.key))
}

function labelsOf(values) {
  const map = new Map(values.map((row) => [`${row.state}:${row.value ?? ''}`, row]))
  const known = [...map.values()].filter((row) => row.state === 'known')
    .toSorted((left, right) => (orderOf(left.value) ?? 0) - (orderOf(right.value) ?? 0))
  return [...known, ...[...map.values()].filter((row) => row.state !== 'known')]
}

function withUnknown(labels) {
  return labels.some((row) => row.state === 'unknown') ? labels : [...labels, { value: null, state: 'unknown' }]
}

function sourceLabel(row) {
  return row.source?.release == null ? { value: null, state: 'unknown' } : { value: row.source.release, state: 'known' }
}

function cellMembers(cases, report, source) {
  return cases.filter((row) => {
    const reportMatch = report.state === 'unknown' ? row.reportBuildState === 'unknown' : row.reportBuild === report.value
    const sourceMatch = source.state === 'unknown' ? row.source?.release == null : row.source?.release === source.value
    return reportMatch && sourceMatch
  }).map((row) => row.key)
}

function matrixOf(cases, scope, evaluationStatus) {
  const token = requestedToken(scope)
  const observed = labelsOf(cases.map((row) => ({ value: row.reportBuild, state: row.reportBuildState })))
  const requested = token != null && token !== 'unknown' ? [{ value: token, state: 'known' }] : []
  const columns = withUnknown(labelsOf([...observed, ...requested]))
  const rows = withUnknown(labelsOf(cases.map(sourceLabel)))
  return {
    columns, rows,
    cells: columns.flatMap((report) => rows.map((source) => {
      const memberIds = sorted(cellMembers(cases, report, source))
      return {
        reportBuild: report.value, reportBuildState: report.state, sourceRelease: source.value,
        sourceReleaseState: source.state, evaluationStatus, memberIds,
        count: evaluationStatus === 'evaluated' ? memberIds.length : null, sourceAvailability: 'not-checked',
      }
    })),
  }
}

function countsOf(cases, evaluationStatus) {
  if (evaluationStatus !== 'evaluated') return { population: null, reviewed: null, knownOrigin: null, unknownOrigin: null }
  const knownOrigin = cases.filter((row) => row.knownOrigin).length
  return { population: cases.length, reviewed: cases.filter((row) => row.reviewed).length, knownOrigin, unknownOrigin: cases.length - knownOrigin }
}

function caseRow(record, lineage, acceptedDecisions, proposals, scope) {
  const report = parseReportBuild(record.reportBuild)
  if (!inScope(report, scope)) return null
  const entry = lineageOf(lineage, record.key)
  const decision = selectAcceptedOrigin({
    key: record.key, pointer: entry.pointer, edges: entry.edges, legacy: entry.legacy, scope,
    stamps: (acceptedDecisions ?? []).filter((stamp) => stamp?.key === record.key),
    proposals: (proposals ?? []).filter((row) => row?.key === record.key),
  })
  return {
    key: record.key, rawReportBuild: report.rawReportBuild, reportBuild: report.reportBuild,
    reportBuildState: report.reportBuildState, decisionState: decision.decisionState, source: decision.source,
    originState: classifyOriginState(decision.source, report.reportBuild), evidenceRefs: decision.evidenceRefs,
    proposals: decision.proposals, reviewed: decision.reviewed, knownOrigin: decision.knownOrigin,
  }
}

export function projectCustomerOrigins(input = {}) {
  const {
    records = [], acceptedDecisions = [], lineage = [], proposals = [], scope = {}, context = {},
    population = null, refreshManifest = null, searchReceipt = null, originScope = null,
  } = input
  const pinned = pinContext(context)
  const coverage = coverageOf({ records, population, refreshManifest, searchReceipt, originScope, context: pinned, scope })
  const allowed = new Set(population?.activeKeys ?? (records ?? []).map((row) => row.key))
  const cases = dedupe((records ?? []).filter((row) => allowed.has(row.key)))
    .map((record) => caseRow(record, lineage, acceptedDecisions, proposals, scope))
    .filter(Boolean).toSorted((left, right) => left.key.localeCompare(right.key))
  const evaluationStatus = coverage.evaluationStatus
  const token = requestedToken(scope)
  return {
    schemaVersion: SCHEMA, context: pinned,
    scope: {
      kind: 'report-build', reportBuild: token === 'unknown' ? null : (scope.reportBuild ?? null),
      ...(scope.reportBuildState === 'unknown' ? { reportBuildState: 'unknown' } : {}),
      populationIds: cases.map((row) => row.key), fullRefreshComplete: coverage.fullRefreshComplete,
      manifestDigest: coverage.manifestDigest, evaluationStatus,
      ...(coverage.reason ? { evaluationReason: coverage.reason } : {}),
    },
    counts: countsOf(cases, evaluationStatus),
    buckets: BUCKETS.map((id) => {
      const memberIds = cases.filter((row) => row.originState === id).map((row) => row.key)
      return { id, label: LABELS[id], memberIds, count: evaluationStatus === 'evaluated' ? memberIds.length : null }
    }),
    matrix: matrixOf(cases, scope, evaluationStatus),
    cases: cases.map(({ reviewed, knownOrigin, ...row }) => row),
  }
}

export function originMembers(projection, filter) {
  if (typeof filter === 'string' || filter?.bucket != null) {
    const bucket = (projection?.buckets ?? []).find((row) => row.id === (typeof filter === 'string' ? filter : filter.bucket))
    return { memberIds: [...(bucket?.memberIds ?? [])], count: bucket == null ? 0 : bucket.count }
  }
  const sourceUnknown = filter?.sourceRelease === 'unknown' || filter?.sourceReleaseState === 'unknown'
  const cells = (projection?.matrix?.cells ?? []).filter((cell) => (
    sourceUnknown ? cell.sourceReleaseState === 'unknown' : cell.sourceRelease === filter?.sourceRelease
  )).filter((cell) => {
    if (filter?.reportBuild === undefined) return true
    if (filter.reportBuild === 'unknown' || filter.reportBuildState === 'unknown') return cell.reportBuildState === 'unknown'
    return cell.reportBuild === filter.reportBuild
  })
  const memberIds = sorted(unique(cells.flatMap((cell) => cell.memberIds ?? [])))
  return { memberIds, count: cells.length > 0 && cells.every((cell) => cell.evaluationStatus === 'evaluated') ? memberIds.length : null }
}
