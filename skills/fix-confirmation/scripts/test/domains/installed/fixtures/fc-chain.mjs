import { dispatch, direct, api } from './processes.mjs'
import { bundle, review } from './fc-input.mjs'

const script = 'skills/fix-confirmation/scripts/review.mjs'
const confirmation = 'skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'
export function fcChain(f) {
  const supplied = bundle(), first = dispatch(f, 'fix-confirmation', [], supplied)
  const initial = direct(f, script, ['read', '--id', first.workId])
  const accepted = direct(f, script, ['review'], review(initial, 'installed:fc:accept'))
  const request = { id: initial.id, expectedRevision: accepted.headRevisionId, revisionId: initial.resultRevisionId,
    digest: initial.digest, sourceKey: 'installed:fc:correction', actor: 'fixture-operator',
    recordedAt: '2026-10-16T10:30:00+08:00', actualAt: '2026-10-16T10:25:00+08:00',
    source: 'Explicit supplied recheck', reason: 'New supplied failure contradicts previous symptom pass',
    changes: { observations: [{ ...supplied.observations.repro, checkId: 'repro', status: 'fail', observed: 'Prompt still fails' }] } }
  const corrected = direct(f, script, ['correction'], request)
  const historical = direct(f, script, ['read', '--id', first.workId, '--revision', accepted.headRevisionId])
  const negative = direct(f, script, ['review'], review(corrected, 'installed:fc:accept-negative'))
  const secondInput = { apiVersion: 'q4-workflow/v1', permitted: true, actor: 'fixture-operator',
    sourceKey: 'installed:fc:attempt2', resume: { workId: first.workId, revisionId: negative.headRevisionId, digest: negative.save.digest } }
  const interrupted = api(f, { module: confirmation, operation: 'runFixConfirmation', input: secondInput,
    observations: supplied.observations, abortCheck: 'regression-1', now: '2026-10-16T11:00:00+08:00' }, 3)
  const thirdInput = { ...secondInput, sourceKey: 'installed:fc:attempt3', resume: {
    workId: first.workId, revisionId: interrupted.revisionId, digest: interrupted.snapshotDigest } }
  const resumed = api(f, { module: confirmation, operation: 'runFixConfirmation', input: thirdInput,
    observations: supplied.observations, now: '2026-10-16T11:15:00+08:00' })
  const replay = api(f, { module: confirmation, operation: 'runFixConfirmation', input: thirdInput,
    observations: supplied.observations, now: '2026-10-16T11:15:00+08:00' })
  const current = direct(f, script, ['read', '--id', first.workId])
  return { supplied, first, initial, accepted, request, corrected, historical, negative, interrupted, resumed, replay, current }
}
