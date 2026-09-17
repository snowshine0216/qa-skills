import { createHash } from 'node:crypto'
import { canonicalValueDigest } from '../../../scripts/lib/contract/dispatch.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => Buffer.from(JSON.stringify(value))
const artifact = (path, value, artifacts) => {
  const bytes = json(value)
  artifacts.set(path, bytes)
  return { path, sha256: digest(bytes) }
}

export const limitationFixture = (options = {}) => {
  const artifacts = new Map()
  const sources = new Map([['src/mandatory.mjs', Buffer.from('current source')]])
  const decision = artifact('decision.json', {
    schema: 'cdt-stage7-user-decision/v1', userDecisionRef: 'user-message:approved',
    decisions: { 'A7.2': 'accepted-with-evidence-limit', 'D7-LIVE': 'served-acceptance-open' },
  }, artifacts)
  const stdout = Buffer.from('full run stdout'); const stderr = Buffer.from('full run stderr')
  const stdout2 = Buffer.from('selected run stdout'); const stderr2 = Buffer.from('selected run stderr')
  artifacts.set('npm-test/run-1/stdout.txt', stdout); artifacts.set('npm-test/run-1/stderr.txt', stderr)
  artifacts.set('npm-test/run-2/stdout.txt', stdout2); artifacts.set('npm-test/run-2/stderr.txt', stderr2)
  const summary = artifact('attempts/a72.json', {
    workItemId: 'A7.2', stageId: '7', command: 'npm test', status: 'open', runs: [{ id: 'run-1', exitCode: 1,
      stdoutSha256: digest(stdout), stderrSha256: digest(stderr), gates: { vitest: { failedTests: 17 } } },
    { id: 'run-2', exitCode: 1, stdoutSha256: digest(stdout2), stderrSha256: digest(stderr2),
      gates: { vitest: { failedTests: 5, passedTests: 27608, skippedTests: 21 } } }],
  }, artifacts)
  const reconciliation = artifact('attempts/skips.json', { schema: 'cdt-stage7-skip-reconciliation/v1',
    workItemId: 'A7.2', status: 'reconciled-current-source-historical-attribution-inferred',
    retainedRun2: { exitCode: 1, vitest: { failedTests: 5, skippedTests: 21 } },
    approvedPolicy: { remainingCount: 20 }, reconciliation: { observedAggregateDifference: 1,
      historicalAttribution: 'inferred' }, proposedLimitation: { dispositionIfAccepted: 'accepted-with-evidence-limit' } }, artifacts)
  const liveUrl = 'http://127.0.0.1:4320/?view=statistics'
  const a73 = artifact('attempts/a73.json', { id: 'A7.3', exitCode: 3,
    argv: ['node', 'capture.mjs', '--stage', '7', '--url', liveUrl, '--mode', 'live'] }, artifacts)
  const captureValue = {
    schema: 'cdt-browser-capture/v1', stageId: '7', evidenceId: 'E7.1', mode: 'live',
    url: liveUrl,
    sourceMode: 'live', realInstanceAcceptance: false, e71Accepted: false,
    liveInstance: { status: 'unavailable' }, unresolvedLimits: ['live-instance-unavailable'],
    servedIdentity: null, journeys: [], artifacts: [], observations: [],
  }
  const capture = artifact('attempts/capture.json', captureValue, artifacts)
  const probe = artifact('attempts/probe.json', { schema: 'cdt-live-listener-probe/v1', url: liveUrl,
    listening: false, readOnly: true, productionStarted: false }, artifacts)
  const expectedTests = ['mandatory one', 'mandatory two']
  const reportValue = { success: true, numFailedTests: 0, numPendingTests: 0,
    testResults: [{ assertionResults: options.assertions
      ?? expectedTests.map(title => ({ title, status: 'passed' })) }] }
  const report = artifact('proof/report.json', reportValue, artifacts)
  const proofReceipt = artifact('proof/receipt.json', { exitCode: 0, allMandatoryPassed: true,
    reportSha256: report.sha256, expectedTitles: expectedTests.map(expectedTitle => ({ expectedTitle,
      matches: [{ title: expectedTitle, status: 'passed' }] })),
    sourceFiles: [{ path: 'src/mandatory.mjs', sha256: digest(sources.get('src/mandatory.mjs')) }] }, artifacts)
  const raw = (evidenceId, actual) => [{ code: 'AUTOMATED_ATTEMPT_EXIT_NONZERO', requirementId: null,
    evidenceId, expected: 0, actual }]
  const base = (decisionId, evidenceId, technicalStatus, exitCode, sourceAttempts, rawIssues) => ({
    schema: 'cdt-stage-evidence-limitation/v1', decisionId, stageId: '7', evidenceId,
    technicalStatus, exitCode, decisionArtifact: decision,
    sourceAttempts, rawIssues, rawIssueDigest: canonicalValueDigest(rawIssues),
  })
  const policies = [
    { ...base('A7.2', 'A7.2', 'failed', 1, [summary, reconciliation], raw('A7.2', 1)),
      requiredTestsProof: { receipt: proofReceipt, report, format: 'Vitest JSON assertionResults plus bound receipt',
        expectedTests, observed: { failed: 0, skipped: 0 }, refreshRule: 'refresh after source changes' } },
    base('D7-LIVE', 'A7.3', 'unavailable', 3, [a73, capture], raw('A7.3', 3)),
    { ...base('D7-LIVE', 'E7.1', 'live-unavailable', 3, [capture, probe], [
      { code: 'FIXTURE_AS_LIVE', requirementId: null, evidenceId: 'E7.1',
        expected: 'observed live source without unresolved limits', actual: captureValue },
      { code: 'INVALID_BROWSER_JOURNEYS', requirementId: null, evidenceId: 'E7.1',
        expected: 'unique journey receipts', actual: [] },
    ]), realInstanceAcceptance: false, e71Accepted: false, servedIdentity: null },
  ]
  const rows = policies.map(policy => ({ evidenceId: policy.evidenceId,
    technicalStatus: policy.technicalStatus, acceptedLimitation: structuredClone(policy),
    ...(policy.evidenceId === 'E7.1' ? { rawCapture: captureValue, rawIssues: policy.rawIssues } : {}) }))
  const stage = { id: '7', automated: [
    { id: 'A7.2', argv: ['npm', 'test'], cwd: '.', expectedTests: options.stageExpectedTests ?? expectedTests },
    { id: 'A7.3', argv: ['node', 'capture.mjs'], cwd: '.', expectedTests: ['live capture'] },
  ], visual: [{ id: 'E7.1' }], evidenceLimitPolicies: policies }
  return { artifacts, sources, policies, rows, stage }
}

export const rebindSourceAttempt = (value, evidenceId, index, body) => {
  const policyIndex = value.policies.findIndex(row => row.evidenceId === evidenceId)
  const policy = value.policies[policyIndex]; const path = policy.sourceAttempts[index].path
  const bytes = json(body); const sha256 = digest(bytes); value.artifacts.set(path, bytes)
  policy.sourceAttempts[index] = { ...policy.sourceAttempts[index], sha256 }
  const row = value.rows.find(item => item.evidenceId === evidenceId)
  row.acceptedLimitation.sourceAttempts[index] = { ...row.acceptedLimitation.sourceAttempts[index], sha256 }
}
