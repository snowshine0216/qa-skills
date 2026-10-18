// Required-item stage completion (AC37/AC38). Execution, passed behavior and
// prevention stay distinct; unknown applicability blocks conditional rates.
export function stageCompletion({ required = [], executions = [] } = {}) {
  if (required.some(item => item.applicability === 'unknown')) {
    return { execution: 'unknown', passed: 'unknown', prevention: 'unknown',
      conditionalRate: { state: 'unavailable', reason: 'unknown-stage-applicability' } }
  }
  const executed = new Set(executions.map(item => item.scenarioId))
  const allExecuted = required.every(item => executed.has(item.scenarioId))
  if (!allExecuted) return { execution: 'incomplete', passed: 'incomplete', prevention: 'incomplete' }
  const allPassed = required.every(item => executions.find(run => run.scenarioId === item.scenarioId)?.result === 'pass')
  return { execution: 'complete', passed: allPassed ? 'complete' : 'incomplete',
    prevention: allPassed ? 'eligible-for-claim' : 'not-complete' }
}

export function preventionClaim({ basis, linked } = {}) {
  if (basis === 'no-recurrence-link' || linked === true && basis !== 'executed-passing-required-items') {
    return { claimed: false, reason: 'link-or-no-recurrence-alone-insufficient' }
  }
  return { claimed: false, reason: 'insufficient-evidence' }
}

export function visibleStages({ lessons = [], proposals = [], regressions = [] } = {}) {
  return { rejectedLessons: lessons.filter(item => item.decision === 'reject').length,
    unexecutedProposals: proposals.filter(item => item.state === 'unexecuted').length,
    failedRegressions: regressions.filter(item => item.result === 'fail').length }
}
