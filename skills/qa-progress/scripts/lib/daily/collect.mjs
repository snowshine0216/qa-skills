import { readSource } from '../collection/read.mjs'
import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { dailyDefinitions } from './definitions.mjs'
import { dailyPullRequests } from './pull-requests.mjs'
import { normalizeRead } from './normalize.mjs'
const SUPPORTED = ['ai-verify', 'ai-label', 'ai-close', 'pull-request', 'qa-plans']
async function readDailySource(definition, readers, window) {
  if (!SUPPORTED.includes(definition.kind)) return { status: 'unavailable', observed: [], gaps: [{ code: 'daily-source-unavailable',
    message: 'This source has no admitted daily outcome contract.' }], pages: [] }
  const raw = await readSource({ definition, readers, previous: null, periodStart: window.start, now: window.end })
  const pulls = definition.kind === 'pull-request' ? await dailyPullRequests(raw.search, readers.github) : null
  const search = pulls?.search ?? raw.search
  const projected = normalizeRead({ definition, search, histories: raw.histories, window })
  const read = pulls ? { ...projected, status: pulls.gaps.length && projected.status === 'complete' ? 'partial' : projected.status,
    gaps: [...projected.gaps, ...pulls.gaps], observed: projected.observed.map(item => ({ ...item, suggestion: pulls.suggestions[item.number] })) } : projected
  try { assertSafeContent({ observed: read.observed, candidateEvents: read.candidateEvents, knownItems: read.knownItems }) }
  catch { return { status: 'failed', observed: [], gaps: [{ code: 'unsafe-content', message: 'Unsafe source content withheld.' }], pages: search.pages } }
  return { ...read, pages: search.pages }
}
export async function collectDaily(input, { readers, window }) {
  let sources = [], observations = [], receipts = [], gaps = [], candidateEvents = [], knownItems = []
  for (const definition of dailyDefinitions(input.sources, window)) {
    const read = await readDailySource(definition, readers, window)
    const sourceGaps = read.gaps.map(gap => ({ ...gap, sourceId: definition.sourceId,
      message: gap.message ?? gap.action ?? gap.code }))
    sources = [...sources, { id: definition.sourceId, state: read.status, reason: sourceGaps.map(gap => gap.message).join('; '), gaps: sourceGaps }]
    observations = [...observations, ...read.observed]
    knownItems = [...knownItems, ...(read.knownItems ?? [])]
    candidateEvents = [...candidateEvents, ...(read.candidateEvents ?? [])]
    receipts = [...receipts, { sourceId: definition.sourceId, query: definition.query, state: read.status, pages: read.pages }]
    gaps = [...gaps, ...sourceGaps]
  }
  return { schema: 'qa-progress-daily-collection/v1', window, sources, observations, knownItems, candidateEvents, receipts, gaps, provenance: [] }
}
