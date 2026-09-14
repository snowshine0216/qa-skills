import { originMembers, projectCustomerOrigins } from '../projection/origins.mjs'
import { deriveOriginSourceObservations } from '../projection/sourceObservations.mjs'
import { parseOriginRequest, sameContext } from './originContext.mjs'
import { readOriginSources } from './originSources.mjs'
import { sanitizeOriginCase, sanitizeOriginRow } from './originSanitize.mjs'

const LIST = '/api/origins'
const MEMBERS = '/api/origins/members'

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

function selectedMembers(projection, filter = {}) {
  if (filter.bucket || filter.sourceRelease != null || filter.sourceReleaseState === 'unknown') {
    return originMembers(projection, filter.bucket ?? filter)
  }
  return {
    memberIds: [...(projection.scope?.populationIds ?? [])],
    count: projection.counts?.population ?? null,
  }
}

function listPayload(projection) {
  const observations = deriveOriginSourceObservations(projection)
  return {
    ...projection,
    cases: (projection.cases ?? []).map(sanitizeOriginCase),
    sourceObservations: observations.rows,
    sourceObservationState: { status: observations.state, reason: observations.reason },
  }
}

function membersPayload({ projection, parsed, previewByKey, jiraBrowseBase }) {
  const selected = selectedMembers(projection, parsed.filter)
  if (parsed.key && !selected.memberIds.includes(parsed.key)) return { error: 'not_found' }
  const memberIds = parsed.key ? [parsed.key] : [...selected.memberIds]
  const cases = new Map((projection.cases ?? []).map((row) => [row.key, row]))
  return {
    schemaVersion: projection.schemaVersion,
    context: projection.context,
    scope: projection.scope,
    filter: parsed.filter,
    memberIds,
    count: parsed.key ? (selected.count == null ? null : 1) : selected.count,
    rows: memberIds.map((key) => sanitizeOriginRow({
      row: cases.get(key) ?? { key },
      preview: previewByKey?.get(key) ?? null,
      jiraBrowseBase,
    })),
  }
}

function projectFrom(source, scope) {
  return projectCustomerOrigins({
    records: source.records,
    acceptedDecisions: source.stamps,
    lineage: source.lineage,
    proposals: source.proposals,
    scope,
    context: source.context,
    population: source.population,
    refreshManifest: source.refreshManifest,
    searchReceipt: source.searchReceipt,
    originScope: source.originScope,
  })
}

async function originRead(options, load, parsed, members) {
  const first = await load(parsed.context)
  if (first.error) return first
  const projection = projectFrom(first, parsed.scope)
  const second = await load(parsed.context ?? first.context)
  if (second.error) return second
  if (!sameContext(first.context, second.context)) {
    return { error: 'stale_context', expected: parsed.context ?? first.context, actual: second.context }
  }
  return members
    ? membersPayload({
      projection, parsed, previewByKey: first.previewByKey, jiraBrowseBase: options.jiraBrowseBase,
    })
    : listPayload(projection)
}

export function createOriginHandlers(options = {}) {
  const load = options.readOriginSources ?? ((requestedContext) => readOriginSources({
    outputRoot: options.outputRoot, requestedContext,
  }))
  return Object.freeze({
    list: (parsed) => originRead(options, load, parsed, false),
    members: (parsed) => originRead(options, load, parsed, true),
  })
}

export async function dispatchOriginRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  if (url.pathname === MEMBERS) {
    const parsed = parseOriginRequest(url, { members: true })
    if (parsed.error) return parsed
    return handlers.members(parsed)
  }
  if (url.pathname === LIST) {
    const parsed = parseOriginRequest(url)
    if (parsed.error) return parsed
    return handlers.list(parsed)
  }
  return null
}
