import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { initialState, closeoutCard } from './state.mjs'
import { readSuppliedSource } from './sources.mjs'
import { resumedPredecessor } from './attempts.mjs'
import { changedBoundary, relatedWork } from './related.mjs'
import { carryObservations } from './compatibility.mjs'

export async function prepareWork(input, { store, source, clock, evidenceReader }) {
  const workId = input.resume?.workId ?? input.workId ?? 'work-' + digestValue(input.sourceKey)
  const saved = await store.read(workId)
  if (saved) {
    const replay = saved.history.find(record => (record.snapshot.invocationSourceKey ?? record.snapshot.sourceKey) === input.sourceKey)
    if (replay) {
      if ((replay.snapshot.invocationDigest ?? replay.snapshot.inputDigest) !== digestValue(input)) throw new Error('SOURCE_CONFLICT')
      return { result: closeoutCard({ ...saved, receipt: { ...saved.receipt, replay: true } }, saved.snapshot.lifecycle === 'completed' ? 0 : 3) }
    }
  }
  if (!input.resume) {
    if (saved) {
      if (saved.snapshot.inputDigest !== digestValue(input)) throw new Error('SOURCE_CONFLICT')
      return { result: closeoutCard({ ...saved, receipt: { ...saved.receipt, replay: true } }, saved.snapshot.lifecycle === 'completed' ? 0 : 3) }
    }
    const sourceResult = await readSuppliedSource(input, source, clock())
    return { state: initialState(input, structuredClone(sourceResult), clock()), saved: null }
  }
  if (!saved) throw new Error('REVISION_NOT_FOUND')
  if (saved.revisionId !== input.resume.revisionId || saved.digest !== input.resume.digest) throw new Error('STALE_REVISION')
  const sourceResult = await readSuppliedSource({ ...saved.snapshot, ...input, ...(input.changes ?? {}) }, source, clock())
  if (changedBoundary(saved.snapshot, input.changes ?? {})) return relatedWork(input, saved, sourceResult, { store, clock })
  const previous = resumedPredecessor(saved.snapshot)
  const state = { ...previous, ...(input.changes ?? {}), attemptId: 'attempt-' + digestValue([workId, input.sourceKey]),
    invocationSourceKey: input.sourceKey, invocationDigest: digestValue(input), lifecycle: 'running', verdict: null,
    review: { state: 'pending' }, observations: [], endedAt: null, interruption: null,
    gaps: [...(previous.intakeGaps ?? []), ...(sourceResult.receipt.status === 'complete' ? [] : ['Source coverage: ' + sourceResult.receipt.status])],
    sources: [...previous.sources, structuredClone(sourceResult.receipt)],
    materialConflicts: [...previous.materialConflicts, ...(sourceResult.materialConflicts ?? [])],
    resumedFrom: { workId, revisionId: saved.revisionId, attemptId: previous.attemptId },
    effort: input.effort ?? { state: 'unknown', reason: 'Resumed attempt effort not supplied' },
    usage: input.usage ?? { state: 'unknown', reason: 'Resumed attempt usage not supplied' },
    intakeAt: { value: clock(), provenance: 'injected-clock', timezone: 'offset-in-value' } }
  const observations = await carryObservations(state, previous, evidenceReader)
  return { saved, state: { ...state, observations, outstandingChecks: state.checks.filter(check =>
    !observations.some(item => item.checkId === check.id)).map(check => check.id) } }
}
