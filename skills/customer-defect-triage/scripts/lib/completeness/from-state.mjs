import { publishCompleteGeneration } from './publish.mjs'
import { validateCompleteness } from './validate.mjs'

const markValue = (value) => value?.watermark ?? value

const journalsFrom = (state) => {
  const marks = state.highWaterMarks
  if (Array.isArray(marks)) return marks
  if (!marks || typeof marks !== 'object') return []
  return Object.entries(marks).map(([id, highWaterMark]) => ({
    id, highWaterMark: markValue(highWaterMark),
  }))
}

const fingerprintsFrom = (state) => state.fingerprints
  ?? (state.ledger?.reservations ?? []).map((row) => row.issueFingerprint).filter(Boolean)

const projectionsFrom = (state) => {
  if (state.projections) return state.projections
  const journals = journalsFrom(state)
  return journals.length === 0 ? [] : [{
    id: 'candidate',
    highWaterMarks: Object.fromEntries(journals.map((row) => [row.id, row.highWaterMark])),
  }]
}

export const fromRunState = (state = {}) => ({
  phaseManifest: state.phases,
  costEvents: state.costEvents ?? [],
  journals: journalsFrom(state),
  receipts: state.receipts ?? [],
  mutations: state.mutations,
  artifacts: state.artifacts ?? [],
  prePublicationReport: state.prePublicationReport ?? null,
  residualFindings: state.residualFindings ?? [],
  runStatus: state.runStatus ?? 'finalized',
  traceRecords: state.traceRecords ?? [],
  dispatches: state.dispatches ?? [],
  fingerprints: fingerprintsFrom(state),
  decisions: state.ledger?.decisions ?? state.decisions ?? [],
  projections: projectionsFrom(state),
  candidateProjection: state.candidateProjection,
  outbox: state.outbox,
  lastKnownGood: state.lastKnownGood,
})

export const bindCompletenessRuntime = (runtime = {}) => ({
  ...runtime,
  validateCompleteness: runtime.validateCompleteness
    ?? (async (state) => validateCompleteness(fromRunState(state))),
  publishProjection: runtime.publishProjection ?? (async (state) => {
    const outcome = await publishCompleteGeneration({
      ...fromRunState(state), lastKnownGood: state.lastKnownGood,
    })
    return outcome.publishedProjection
  }),
})
