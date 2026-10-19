import { RERUNS_PER_BATCH, isText } from '../recorder/contract.mjs'

// Verification gate (spec R-T11-02, ADR-0039 §1): the latest candidate needs a
// rerun batch of its failed test with 3/3 clean runs and passing siblings,
// resolved semantic exceptions and, for shared changes, a candidate-associated
// complete premerge pass. 2/3 is flaky and fewer is failed. Nothing is inferred
// from green CI.
const ofKind = (events, kind) => events.filter(event => event.kind === kind)
const isClean = run => run.result === 'pass' && run.retries === 0 && run.visibleFailures === 0
export const cleanRunCount = batch => batch.runs.filter(isClean).length

const RERUN_REASONS = { flaky: 'flaky-2-of-3', failed: 'fewer-than-2-of-3-clean' }

function rerunState(clean) {
  if (clean === RERUNS_PER_BATCH) return 'qualified'
  return clean === RERUNS_PER_BATCH - 1 ? 'flaky' : 'failed'
}

export const latestBatchFor = (events, revision) =>
  ofKind(events, 'rerun-batch').filter(batch => batch.candidateRevision === revision).at(-1)

// Every failed test an obligation names: the deduplicated union of failedTcs and
// failedTc. Neither field takes precedence, so no named test can go unrerun (M4);
// a legacy null or blank value names no test.
export function failedTestsOf(obligation) {
  const listed = Array.isArray(obligation?.failedTcs) ? obligation.failedTcs : []
  return [...new Set([...listed, obligation?.failedTc].filter(isText))]
}

// A batch proves the fix only if it reran every failed test (spec story 5).
function failedTestCoverage(batch, obligation) {
  const failedTests = failedTestsOf(obligation)
  if (failedTests.length === 0) return 'no-failed-test'
  return failedTests.every(test => batch.configuration.tests.includes(test)) ? 'covered' : 'missing-test'
}

const COVERAGE_REASONS = { 'no-failed-test': 'obligation-has-no-failed-test',
  'missing-test': 'rerun-batch-does-not-cover-failed-test' }

function batchReason(batch, rerun) {
  if (batch.failedTests !== 'covered') return COVERAGE_REASONS[batch.failedTests]
  return RERUN_REASONS[rerun] ?? (batch.siblings === 'pass' ? undefined : 'sibling-tests-failed')
}

function rerunGate(events, revision, obligation) {
  const latest = latestBatchFor(events, revision)
  if (!latest) {
    const stale = ofKind(events, 'rerun-batch').length > 0
    return { rerun: 'none', reason: stale ? 'no-rerun-batch-on-current-candidate' : 'no-rerun-batch' }
  }
  const batch = { clean: cleanRunCount(latest), runs: latest.runs.length, siblings: latest.siblingResult,
    failedTests: failedTestCoverage(latest, obligation), receiptRef: latest.receiptRef }
  const rerun = rerunState(batch.clean)
  return { rerun, batch, reason: batchReason(batch, rerun), at: latest.eventTime }
}

function premergeGate(events, revision, shared) {
  if (!shared) return { premerge: 'not-required' }
  const pass = ofKind(events, 'premerge-evidence').find(item => item.candidateRevision === revision && item.result === 'pass' &&
    item.association === 'candidate-associated' && item.scope === 'complete')
  return pass ? { premerge: 'qualified', at: pass.eventTime }
    : { premerge: 'insufficient', reason: 'shared-change-needs-associated-premerge-pass' }
}

function unresolvedException(events, revision) {
  const latest = new Map(ofKind(events, 'semantic-exception').filter(item => item.candidateRevision === revision)
    .map(item => [item.reviewRef, item.state]))
  return [...latest.values()].includes('unresolved')
}

export function verificationGate(events, obligation) {
  const candidate = ofKind(events, 'candidate').at(-1)
  if (!candidate) return { qualified: false, rerun: 'none', premerge: 'not-evaluated', reason: 'no-candidate' }
  const revision = candidate.candidateRevision
  const rerun = rerunGate(events, revision, obligation)
  const premerge = premergeGate(events, revision, obligation?.sharedChange === true)
  const reason = rerun.reason ?? (unresolvedException(events, revision) ? 'unresolved-semantic-exception' : premerge.reason)
  const at = [rerun.at, premerge.at].filter(Boolean).sort().at(-1)
  return { qualified: reason === undefined, candidateRevision: revision, attempt: candidate.attempt, rerun: rerun.rerun,
    ...(rerun.batch ? { batch: rerun.batch } : {}), premerge: premerge.premerge, ...(reason ? { reason } : { verifiedAt: at }) }
}
