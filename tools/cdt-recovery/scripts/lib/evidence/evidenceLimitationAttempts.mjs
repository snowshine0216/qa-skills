const list = value => Array.isArray(value) ? value : []
const arg = (argv, flag) => {
  const index = list(argv).indexOf(flag)
  return index >= 0 ? argv[index + 1] : undefined
}
const LIVE_URLS = new Set(['http://127.0.0.1:4320/?view=statistics'])
const declaredLiveUrl = value => {
  if (typeof value !== 'string' || value.length === 0) return false
  try { return LIVE_URLS.has(new URL(value).href) } catch { return false }
}
const unavailableCapture = (capture, url) => declaredLiveUrl(url)
  && capture?.schema === 'cdt-browser-capture/v1'
  && String(capture.stageId) === '7' && capture.evidenceId === 'E7.1'
  && capture.url === url && capture.mode === 'live' && capture.sourceMode === 'live'
  && capture.realInstanceAcceptance === false && capture.e71Accepted === false
  && capture.liveInstance?.status === 'unavailable' && capture.servedIdentity === null

const selectedRun2 = summary => list(summary?.runs).find(run => run?.id === 'run-2')
const a72Summary = (summary, exitCode) => {
  const run = selectedRun2(summary)
  return summary?.workItemId === 'A7.2' && String(summary.stageId) === '7'
    && summary.command === 'npm test' && summary.status === 'open' && run?.exitCode === exitCode
    && run.gates?.vitest?.failedTests === 5 && run.gates.vitest.passedTests === 27608
    && run.gates.vitest.skippedTests === 21
}
const a72Reconciliation = (value, summary) => value?.schema === 'cdt-stage7-skip-reconciliation/v1'
  && value.workItemId === 'A7.2'
  && value.status === 'reconciled-current-source-historical-attribution-inferred'
  && value.retainedRun2?.exitCode === 1 && value.retainedRun2?.vitest?.failedTests > 0
  && value.retainedRun2?.vitest?.skippedTests === 21
  && value.approvedPolicy?.remainingCount === 20
  && value.reconciliation?.observedAggregateDifference === 1
  && value.reconciliation?.historicalAttribution === 'inferred'
  && value.proposedLimitation?.dispositionIfAccepted === 'accepted-with-evidence-limit'
  && value.retainedRun2.exitCode === selectedRun2(summary)?.exitCode
  && value.retainedRun2.vitest.failedTests === selectedRun2(summary)?.gates?.vitest?.failedTests
  && value.retainedRun2.vitest.skippedTests === selectedRun2(summary)?.gates?.vitest?.skippedTests

const a73Command = value => {
  const argv = list(value?.argv); const url = arg(argv, '--url')
  return value?.id === 'A7.3' && value.exitCode === 3 && arg(argv, '--stage') === '7'
    && arg(argv, '--mode') === 'live' && declaredLiveUrl(url) ? url : null
}
const listenerProbe = (value, url) => declaredLiveUrl(url) && value?.schema === 'cdt-live-listener-probe/v1'
  && value.url === url && value.listening === false && value.readOnly === true
  && value.productionStarted === false

export const validateAttemptSources = ({ policy, attempts }) => {
  const [first, second] = attempts
  if (policy.evidenceId === 'A7.2') {
    return a72Summary(first, policy.exitCode) && a72Reconciliation(second, first)
  }
  if (policy.evidenceId === 'A7.3') {
    const url = a73Command(first)
    return url !== null && unavailableCapture(second, url)
  }
  if (policy.evidenceId === 'E7.1') {
    return unavailableCapture(first, first?.url) && listenerProbe(second, first.url)
  }
  return false
}
