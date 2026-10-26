import { readSource } from '../collection/read.mjs'
import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { dailyDefinitions } from './definitions.mjs'
import { dailyPullRequests } from './pull-requests.mjs'
import { instant } from './window.mjs'
import { normalizeRead } from './normalize.mjs'
const SUPPORTED = ['ai-verify', 'ai-label', 'ai-close', 'pull-request', 'qa-plans']
async function readDailySource(definition, readers, window, clock) {
  if (!SUPPORTED.includes(definition.kind)) return { status: 'unavailable', observed: [], gaps: [{ code: 'daily-source-unavailable',
    message: 'This source has no admitted daily outcome contract.' }], pages: [] }
  const raw = await readSource({ definition, readers, previous: null, periodStart: window.start, now: window.end })
  const pulls = definition.kind === 'pull-request' ? await dailyPullRequests(raw.search, readers.github) : null
  const observedAt = raw.search.error?.code === 'SOURCE_UNCONFIGURED' ? null : clock()
  if (observedAt !== null && !instant(observedAt)) throw new Error('INVALID_OBSERVATION_CLOCK')
  const search = pulls?.search ?? raw.search
  const projected = normalizeRead({ definition, search, histories: raw.histories, window })
  const read = pulls ? { ...projected, status: pulls.gaps.length && projected.status === 'complete' ? 'partial' : projected.status,
    gaps: [...projected.gaps, ...pulls.gaps], observed: projected.observed.map(item => ({ ...item, suggestion: pulls.suggestions[item.number] })) } : projected
  try { assertSafeContent({ observed: read.observed, candidateEvents: read.candidateEvents, knownItems: read.knownItems }) }
  catch { return { status: 'failed', observedAt, observed: [], gaps: [{ code: 'unsafe-content', message: 'Unsafe source content withheld.' }], pages: search.pages } }
  return { ...read, observedAt, pages: search.pages,
    observed: read.observed.map(item => ({ ...item, observedAt })),
    knownItems: (read.knownItems ?? []).map(item => ({ ...item, observedAt })) }
}
export async function collectDaily(input, { readers, window, clock = readers.clock ?? (() => new Date().toISOString()) }) {
  let sources = [], observations = [], receipts = [], gaps = [], candidateEvents = [], knownItems = []
  for (const definition of dailyDefinitions(input.sources, window)) {
    const read = await readDailySource(definition, readers, window, clock)
    const sourceGaps = read.gaps.map(gap => ({ ...gap, sourceId: definition.sourceId,
      message: gap.message ?? gap.action ?? gap.code }))
    sources = [...sources, { id: definition.sourceId, observedAt: read.observedAt ?? null, state: read.status, reason: sourceGaps.map(gap => gap.message).join('; '), gaps: sourceGaps }]
    observations = [...observations, ...read.observed]
    knownItems = [...knownItems, ...(read.knownItems ?? [])]
    candidateEvents = [...candidateEvents, ...(read.candidateEvents ?? [])]
    receipts = [...receipts, { sourceId: definition.sourceId, observedAt: read.observedAt ?? null, query: definition.query, state: read.status, pages: read.pages }]
    gaps = [...gaps, ...sourceGaps]
  }
  const observedAt = sources.map(source => source.observedAt).filter(instant).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null
  return { schema: 'qa-progress-daily-collection/v1', observedAt, window, sources, observations, knownItems, candidateEvents, receipts, gaps, provenance: [] }
}
