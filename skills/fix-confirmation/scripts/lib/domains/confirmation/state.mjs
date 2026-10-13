import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

export function initialState(input, sourceResult, recordedAt) {
  const workId = input.workId ?? 'work-' + digestValue(input.sourceKey)
  const attemptId = 'attempt-' + digestValue(input.sourceKey)
  return { ...input, target: input.target ?? null, symptom: input.symptom ?? null, scope: input.scope ?? null,
    expectedBehavior: input.expectedBehavior ?? null, workId, attemptId, inputDigest: digestValue(input), lifecycle: 'running', verdict: null,
    sources: [sourceResult.receipt], materialConflicts: [...(input.materialConflicts ?? []), ...(sourceResult.materialConflicts ?? [])],
    residualRisk: input.residualRisk ?? { state: 'unknown', reason: 'Residual risk not supplied' },
    nextOwner: input.nextOwner ?? { state: 'unknown', reason: 'Next owner not selected' },
    neededDecision: input.neededDecision ?? { state: 'known', value: 'Review exact revision', source: 'workflow' },
    dueTime: input.dueTime ?? { state: 'unknown', reason: 'No due time supplied' },
    intakeGaps: input.gaps ?? [], observations: [], outstandingChecks: input.checks.map(check => check.id), review: { state: 'pending' },
    relatedIdentities: input.relatedIdentities ?? [], trackedFixes: input.trackedFixes ?? [],
    goalLinks: input.goalLinks ?? [], sourceKind: input.sourceKind ?? 'imported-manual',
    intakeAt: { value: recordedAt, provenance: 'injected-clock', timezone: 'offset-in-value' },
    eventTime: { state: 'unknown', reason: 'No historical event instant supplied' },
    effort: input.effort ?? { state: 'unknown', reason: 'Whole-task person-minutes not supplied' },
    usage: input.usage ?? { state: 'unknown', reason: 'All-attempt usage not supplied' },
    gaps: [...(input.gaps ?? []), ...(sourceResult.receipt.status === 'complete' ? [] : ['Source coverage: ' + sourceResult.receipt.status])] }
}

export function closeoutCard(saved, exitCode = 0) {
  const state = saved.snapshot
  return { apiVersion: 'q4-workflow/v1', exitCode, workId: state.workId, attemptId: state.attemptId,
    revisionId: saved.revisionId, snapshotDigest: saved.digest, lifecycle: state.lifecycle, verdict: state.verdict,
    review: state.review, save: saved.receipt, target: state.target, scope: state.scope,
    effort: state.effort, usage: state.usage, limitations: state.limitations ?? [],
    residualRisk: state.residualRisk, nextOwner: state.nextOwner, dueTime: state.dueTime,
    gaps: state.gaps ?? [], outstandingChecks: state.outstandingChecks, completedChecks: state.observations.map(item => item.checkId),
    attemptCount: state.attempts?.length ?? 1, resumedFrom: state.resumedFrom ?? null, relatedIdentities: state.relatedIdentities,
    sourceReceipt: state.sources.at(-1), nextAction: state.lifecycle !== 'completed' ? 'Continue outstanding checks from saved work' :
      'Review exact revision: accept, correct, reject or defer', historyAvailable: true }
}
