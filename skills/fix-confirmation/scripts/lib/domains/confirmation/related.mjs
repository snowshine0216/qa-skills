import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { initialState, closeoutCard } from './state.mjs'

const boundary = state => ({ target: state.target, scope: state.scope, symptom: state.symptom,
  expectedBehavior: state.expectedBehavior, checks: [...state.checks].sort((a, b) => a.id.localeCompare(b.id)) })
export const changedBoundary = (previous, changes) => digestValue(boundary(previous)) !== digestValue(boundary({ ...previous, ...changes }))
const INTAKE_FIELDS = ['apiVersion', 'permitted', 'taskKind', 'jiraKey', 'symptom', 'expectedBehavior', 'scope',
  'target', 'checks', 'trackedFixes', 'goalLinks', 'sourceKind', 'materialConflicts', 'residualRisk', 'nextOwner',
  'neededDecision', 'dueTime', 'executionFingerprint', 'evidenceFingerprint']

export async function relatedWork(input, saved, sourceResult, { store, clock }) {
  const previous = saved.snapshot, changes = input.changes ?? {}
  const workId = 'work-' + digestValue([previous.workId, input.sourceKey, boundary({ ...previous, ...changes })])
  const existing = await store.read(workId)
  if (existing) {
    if (existing.snapshot.invocationDigest !== digestValue(input)) throw new Error('SOURCE_CONFLICT')
    return { result: closeoutCard({ ...existing, receipt: { ...existing.receipt, replay: true } }, existing.snapshot.lifecycle === 'completed' ? 0 : 3) }
  }
  const intake = Object.fromEntries(INTAKE_FIELDS.filter(key => previous[key] !== undefined).map(key => [key, previous[key]]))
  const supplied = { ...intake, ...changes, sourceKey: input.sourceKey, actor: input.actor, workId,
    relatedIdentities: [...(previous.relatedIdentities ?? []), { kind: 'fc-work', id: previous.workId,
      revisionId: saved.revisionId, digest: saved.digest, relation: 'changed-target-or-scope' }],
    ...(input.effort ? { effort: input.effort } : {}), ...(input.usage ? { usage: input.usage } : {}) }
  return { saved: null, state: { ...initialState(supplied, sourceResult, clock()),
    invocationSourceKey: input.sourceKey, invocationDigest: digestValue(input),
    resumedFrom: { workId: previous.workId, revisionId: saved.revisionId, attemptId: previous.attemptId } } }
}
