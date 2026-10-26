import { requiredFields, presentFields, safeGap } from './coverage.mjs'
import { readHistoryPulls } from './github.mjs'
import { readSource } from '../collection/read.mjs'
import { dailyPullRequests } from '../daily/pull-requests.mjs'
import { normalizeRead } from '../daily/normalize.mjs'
import { observationOf } from './facts.mjs'
const SUPPORTED = ['ai-label', 'ai-close', 'ai-verify', 'pull-request', 'qa-plans']
export async function acquireSource(definition, { readers = {}, window, clock }) {
  const startedAt = clock()
  if (!SUPPORTED.includes(definition.kind)) return { sourceId: definition.sourceId, read: 'unavailable',
    historicalCoverage: 'unavailable', observations: [], pages: [], terminalReached: false, startedAt, observedAt: clock(),
    gaps: [{ code: 'unsupported-history', action: 'This source has no authoritative historical outcome contract.' }] }
  const raw = definition.transport === 'github'
    ? { search: await readHistoryPulls(definition, readers.github), histories: [] }
    : await readSource({ definition, readers, previous: null, periodStart: window.start, now: window.end })
  const pulls = definition.kind === 'pull-request' ? await dailyPullRequests(raw.search, readers.github) : null
  const search = pulls?.search ?? raw.search
  const projected = normalizeRead({ definition, search, histories: raw.histories, window })
  const observedAt = clock()
  const gaps = [...projected.gaps, ...(pulls?.gaps ?? []), ...(search.omissions ?? []), { code: 'current-state-only',
    action: 'Current selector or mutable files cannot reconstruct removed membership or past snapshots.' }]
  const read = pulls?.gaps.length || search.pages.length > 0 && ['failed', 'denied'].includes(search.status)
    ? 'partial' : search.status
  return { sourceId: definition.sourceId, read, historicalCoverage: ['complete', 'partial'].includes(projected.status) ? 'partial' : projected.status,
    observations: projected.observed.map(member => observationOf(member, definition, observedAt)),
    gaps: gaps.map(safeGap), requiredFields: requiredFields(definition.kind),
    presentFields: presentFields(definition.kind, search.issues), pages: search.pages, terminalReached: search.terminalReached, startedAt, observedAt,
    error: search.error ? { code: search.error.code, status: search.error.status ?? null } : null, omissions: search.omissions ?? [], temporalCapability: 'current-state-selected', fieldsRequested: definition.fields,
    query: definition.query, parameterVersion: definition.parameterVersion }
}
