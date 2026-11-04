import { readSearch } from '../../sources/search.mjs'
import { AI_VERIFY_SOURCE_IDS, definitionsFor, JIRA_SITE } from '../../sources/definitions.mjs'
import { readError } from '../../sources/read-status.mjs'
import { readOffsetEvidence } from './traversal.mjs'
import { validIssueKey } from './identity.mjs'
import { verificationRequest } from './transport.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const completeInline = page => Array.isArray(page?.comments) && page.startAt === 0 &&
  page.comments.every(comment => comment && typeof comment === 'object' && !Array.isArray(comment)) &&
  new Set(page.comments.map(comment => comment.id).filter(id => id != null)).size === page.comments.filter(comment => comment.id != null).length &&
  Number.isSafeInteger(page.total) && page.total >= 0 && page.total === page.comments.length
const unavailable = () => ({ status: 'unavailable', terminalReached: false, issues: [], pages: [],
  error: { code: 'SOURCE_UNCONFIGURED', status: null } })

async function enrich(issue, request) {
  const inline = issue.fields?.comment
  const comments = completeInline(inline)
    ? { status: 'complete', terminalReached: true, entries: inline.comments, pages: [], mode: 'inline', sha256: digestValue(inline) }
    : await readOffsetEvidence(issue.key, 'comments', request)
  const history = await readOffsetEvidence(issue.key, 'history', request)
  return { issue, comments, history }
}

async function guardedSearch(definition, request) {
  let pageCount = 0
  return readSearch(definition, async (...args) => {
    const response = await request(...args)
    if (++pageCount > 1000 || !Array.isArray(response?.issues) ||
      (response.nextPageToken != null && (typeof response.nextPageToken !== 'string' || (response.nextPageToken !== '' && !response.nextPageToken.trim())))) {
      throw Object.assign(new Error('INVALID_SEARCH_PAGE'), { type: 'INVALID_SEARCH_PAGE' })
    }
    return response
  })
}

// One provider request's timing. Kept beside the sealed request log: durations differ on every read, and the sealed
// evidence hash is the source identity that identical replays must reproduce.
const timing = (index, method, path, startedMs, durationMs, error) => ({ index, method, path,
  startedMs: Math.round(startedMs), durationMs: Math.round(durationMs), ok: !error,
  status: error ? readError(error).status : null, code: error ? readError(error).code : null })

const fullDefinitions = () => definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId })))

export async function readVerificationEvidence({ request, clock, now = () => performance.now(), site = JIRA_SITE, mode = 'live',
  observedAt = null, knowledgeCutoff = null, definitions = fullDefinitions() }) {
  if (!['live', 'replay'].includes(mode)) throw new Error('INVALID_READ_MODE')
  const readAt = clock(), upstreamObservation = mode === 'live' ? readAt : observedAt
  const readStart = now()
  let sources = [], observations = [], requests = [], timings = []
  const scopedRequest = verificationRequest(async (config, method, path, body) => {
    const receipt = { method, path, requestSha256: digestValue(body ?? null) }
    const startedAt = now()
    const record = error => { timings = [...timings, timing(timings.length, method, path, startedAt - readStart, now() - startedAt, error)] }
    try {
      const response = await request(config, method, path, body)
      record(null)
      requests = [...requests, { ...receipt, responseSha256: digestValue(response) }]
      return response
    } catch (error) {
      record(error)
      requests = [...requests, { ...receipt, error: readError(error) }]
      throw error
    }
  })
  for (const definition of definitions) {
    const search = request ? await guardedSearch(definition, scopedRequest) : unavailable()
    const rejectedMembers = search.issues.flatMap((issue, index) => validIssueKey(issue?.key) ? [] :
      [{ sourceId: definition.sourceId, index, code: 'INVALID_ISSUE_SHAPE' }])
    sources = [...sources, { ...definition, search, rejectedMembers }]
    for (const issue of search.issues.filter(issue => validIssueKey(issue?.key))) observations = [...observations, { ...await enrich(issue, scopedRequest), site,
      sourceId: definition.sourceId, observedAt: upstreamObservation }]
  }
  return { schema: 'qa-progress-rtt-evidence/v1', sources, observations, requests, timings, mode, readAt,
    observedAt: upstreamObservation, knowledgeCutoff,
    coverage: { historicalCoverage: 'partial', completeEmpty: false, gaps: [
      { code: 'current-state-only', action: 'Current labels cannot recover formerly labelled historical issues.' },
      { code: 'permission-population-unproven', action: 'A terminal read does not prove exhaustive permissions.' },
    ] } }
}
