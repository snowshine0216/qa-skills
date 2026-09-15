import { buildCasePacket } from '../investigation/casePacket.mjs'
import { projectCasePacket } from '../investigation/caseProjection.mjs'
import { projectCustomerOrigins } from '../projection/origins.mjs'
import { readCasePacket } from '../refresh/caseEvidence.mjs'
import { originContextForCase, parseCaseRequest } from './caseContext.mjs'
import { sameContext } from './originContext.mjs'
import { readOriginSources } from './originSources.mjs'
import { sanitizeOriginRow } from './originSanitize.mjs'

const LIST = '/api/cases'
const DETAIL = /^\/api\/cases\/([^/]+)$/
const QUEUE_SCHEMA = 'customer-defect-trends-case-queue/v1'
const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

function projectFrom(source, scope) {
  return projectCustomerOrigins({
    records: source.records, acceptedDecisions: source.stamps, lineage: source.lineage,
    proposals: source.proposals, scope, context: source.context, population: source.population,
    refreshManifest: source.refreshManifest, searchReceipt: source.searchReceipt,
    originScope: source.originScope,
  })
}

async function loadPinned(load, context) {
  const requested = originContextForCase(context)
  const first = await load(requested)
  if (first.error) return first
  const second = await load(requested ?? first.context)
  if (second.error) return second
  if (!sameContext(first.context, second.context)) {
    return { error: 'stale_context', expected: requested ?? first.context, actual: second.context }
  }
  return first
}

function availabilityOf(pointer, originContext) {
  if (pointer == null || pointer.caseRevision == null) {
    return { availability: 'not-collected', caseRevision: null, artifactDigest: null, reason: 'not-collected' }
  }
  const stale = pointer.lineageRevision !== originContext.lineageRevision
    || pointer.snapshotId !== originContext.snapshotId
    || pointer.reviewRevision !== originContext.reviewRevision
  return {
    availability: stale ? 'stale' : 'captured', caseRevision: pointer.caseRevision,
    artifactDigest: pointer.artifactDigest, reason: stale ? 'origin-context-changed' : null,
  }
}

function queueRow({ row, preview, jiraBrowseBase, read, originContext }) {
  const sanitized = sanitizeOriginRow({ row, preview, jiraBrowseBase })
  const base = {
    caseKey: row.key, summary: sanitized.summary, reportBuild: row.reportBuild, source: sanitized.source,
  }
  if (read?.error === 'case_materialization_corrupt') {
    return {
      ...base, availability: 'unavailable', caseRevision: read.pointer?.caseRevision ?? null,
      artifactDigest: read.pointer?.artifactDigest ?? null, reason: 'unavailable',
    }
  }
  return { ...base, ...availabilityOf(read?.missing ? null : read?.pointer, originContext) }
}

function uncollectedShell({ caseKey, context, originCase, preview, jiraBrowseBase }) {
  const sanitized = sanitizeOriginRow({ row: originCase, preview, jiraBrowseBase })
  const source = originCase.source == null ? null : {
    kind: originCase.source.kind, id: originCase.source.id, release: originCase.source.release,
    decisionState: originCase.decisionState,
  }
  return projectCasePacket(buildCasePacket({
    caseKey, context: { ...context, caseRevision: null }, availability: 'not-collected',
    complaint: { summary: sanitized.summary, reportBuild: originCase.reportBuild, behaviorContract: null },
    source,
  }), { jiraBrowseBase })
}

async function listCases(options, load, parsed) {
  const source = await loadPinned(load, parsed.context)
  if (source.error) return source
  const projection = projectFrom(source, parsed.scope)
  const rows = []
  for (const row of projection.cases) {
    const read = await readCasePacket({
      outputRoot: options.outputRoot, snapshotId: source.context.snapshotId, caseKey: originCaseKey(row),
    })
    rows.push(queueRow({
      row, preview: source.previewByKey?.get(row.key), jiraBrowseBase: options.jiraBrowseBase,
      read, originContext: source.context,
    }))
  }
  return {
    schemaVersion: QUEUE_SCHEMA, context: { ...source.context, caseRevision: null },
    scope: {
      kind: 'report-build', reportBuild: projection.scope.reportBuild,
      ...(projection.scope.reportBuildState ? { reportBuildState: projection.scope.reportBuildState } : {}),
    },
    rows: [...rows].toSorted((left, right) => left.caseKey.localeCompare(right.caseKey)),
    count: projection.scope.evaluationStatus === 'evaluated' ? rows.length : null,
  }
}

function originCaseKey(row) {
  return row.key
}

async function detailCase(options, load, parsed) {
  const source = await loadPinned(load, parsed.context)
  if (source.error) return source
  const projection = projectFrom(source, parsed.scope)
  const originCase = projection.cases.find((row) => row.key === parsed.key)
  if (originCase == null) return { error: 'not_found' }
  const requestedRevision = parsed.context?.caseRevision ?? null
  const read = await readCasePacket({
    outputRoot: options.outputRoot, snapshotId: source.context.snapshotId,
    caseKey: parsed.key, caseRevision: requestedRevision,
  })
  if (read.error) return read
  if (read.missing) {
    return uncollectedShell({
      caseKey: parsed.key, context: source.context, originCase,
      preview: source.previewByKey?.get(parsed.key), jiraBrowseBase: options.jiraBrowseBase,
    })
  }
  return projectCasePacket(read.packet, { jiraBrowseBase: options.jiraBrowseBase })
}

export function createCaseHandlers(options = {}) {
  const load = options.readOriginSources ?? ((requestedContext) => readOriginSources({
    outputRoot: options.outputRoot, requestedContext,
  }))
  return Object.freeze({
    list: (parsed) => listCases(options, load, parsed),
    detail: (parsed) => detailCase(options, load, parsed),
  })
}

export async function dispatchCaseRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  if (url.pathname === LIST) {
    const parsed = parseCaseRequest(url)
    return parsed.error ? parsed : handlers.list(parsed)
  }
  const detail = url.pathname.match(DETAIL)
  if (!detail) return null
  const parsed = parseCaseRequest(url, { detail: true })
  if (parsed.error) return parsed
  return handlers.detail(parsed)
}
