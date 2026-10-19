import { FALSE_FIX_FINDINGS } from '../recorder/contract.mjs'
import { verificationGate } from './verification.mjs'

// Current task disposition V/U/P (spec R07, AC15/AC16; a flaky batch stays P, R-T11-02). A confirmed false fix
// keeps the prior claim and re-gates only on evidence recorded after the review.
const ofKind = (events, kind) => events.filter(event => event.kind === kind)
const UNSUCCESSFUL = ['no-code', 'no-pr', 'failed', 'abandoned']
const confirming = review => review.reviewed && FALSE_FIX_FINDINGS.includes(review.finding)

function falseFixState(events, obligation) {
  const reviews = ofKind(events, 'false-fix-review')
  const confirmed = reviews.filter(confirming)
  const ignored = reviews.filter(review => !confirming(review)).map(({ finding, reviewRef }) => ({ finding, reviewRef, reason: 'not-confirming' }))
  const first = confirmed[0]
  const prior = first && verificationGate(events.filter(event => event.eventTime <= first.eventTime), obligation)
  if (!prior?.qualified) return { events, priorClaims: [], falseFix: { confirmed: false, findings: [], ignored } }
  const later = events.filter(event => event.kind === 'task-start' || event.eventTime > first.eventTime)
  return { events: later, priorClaims: [{ disposition: 'V', candidateRevision: prior.candidateRevision, verifiedAt: prior.verifiedAt }],
    falseFix: { confirmed: true, findings: confirmed.map(review => review.finding), ignored } }
}

const RERUN_PENDING_REASONS = { flaky: 'flaky', failed: 'rerun-failed' }

function pendingReason(events, gate) {
  if (ofKind(events, 'blocked').length > 0) return 'blocked'
  if (gate.batch?.failedTests === 'no-failed-test') return 'obligation-has-no-failed-test'
  const coveredBatch = gate.batch?.failedTests === 'covered'
  return (coveredBatch && RERUN_PENDING_REASONS[gate.rerun]) || 'unknown'
}

export function taskOutcome(events, obligation) {
  const corrected = falseFixState(events, obligation)
  const gate = verificationGate(corrected.events, obligation)
  const end = ofKind(events, 'task-end').at(-1)
  const disposition = gate.qualified ? 'V' : UNSUCCESSFUL.includes(end?.disposition) ? 'U' : 'P'
  return { disposition, ...(disposition === 'P' ? { pendingReason: pendingReason(corrected.events, gate) } : {}), gate,
    priorClaims: corrected.priorClaims, falseFix: corrected.falseFix }
}
