const COMPLETED = new Set(['passed', 'failed', 'pass', 'fail'])

const layer = (fields) => ({
  numerator: 0,
  denominator: 0,
  status: 'unknown',
  reason: null,
  ...fields,
})

const cellStatus = (cell) => {
  if (cell.status) return cell.status
  if (cell.covered === true) return 'covered'
  if (cell.covered === false) return 'gap'
  return 'unknown'
}

const checkId = (check) => check.scenarioId ?? check.id
const checkResult = (check) => String(check.result ?? check.status ?? '').toLowerCase()
const isCompleted = (check) => COMPLETED.has(checkResult(check))

function classifyBehavioral(cells) {
  if (!Array.isArray(cells) || cells.length === 0) {
    return layer({ status: 'not-applicable', reason: 'no-requirement-inventory' })
  }
  const statuses = cells.map(cellStatus)
  const covered = statuses.filter((status) => status === 'covered').length
  const gap = statuses.filter((status) => status === 'gap').length
  const unknown = statuses.filter((status) => status === 'unknown').length
  return layer({
    numerator: covered,
    denominator: cells.length,
    unknown,
    gap,
    status: unknown > 0 || gap > 0 ? 'partial' : 'complete',
    reason: unknown > 0 ? 'unknown-cells' : gap > 0 ? 'coverage-gap' : null,
  })
}

function classifyPlanExecution({ plannedScenarioIds, executedChecks, hasRequirements }) {
  const planned = Array.isArray(plannedScenarioIds) ? plannedScenarioIds : []
  const checks = Array.isArray(executedChecks) ? executedChecks : []
  const completedIds = new Set(checks.filter(isCompleted).map(checkId))
  const numerator = planned.filter((id) => completedIds.has(id)).length
  if (!hasRequirements) {
    return layer({
      numerator,
      denominator: planned.length,
      status: 'plan-execution-completeness',
      reason: 'no-requirement-inventory',
    })
  }
  const complete = planned.length > 0 && numerator === planned.length
  return layer({
    numerator,
    denominator: planned.length,
    status: complete ? 'complete' : 'partial',
    reason: null,
  })
}

function classifyInstrumentation({ instrumentedChangedLines, eligibleChangedLines }) {
  if (!Number.isFinite(instrumentedChangedLines) || !Number.isFinite(eligibleChangedLines)) {
    return layer({ status: 'unknown', reason: 'missing-instrumentation' })
  }
  const partial = instrumentedChangedLines < eligibleChangedLines
  return layer({
    numerator: instrumentedChangedLines,
    denominator: eligibleChangedLines,
    status: partial ? 'partial' : 'complete',
    reason: partial ? 'partial-instrumentation' : null,
  })
}

function classifyChangedCode({ instrumentedChangedLines, eligibleChangedLines, coveredChangedLines }) {
  const instrumentation = classifyInstrumentation({ instrumentedChangedLines, eligibleChangedLines })
  if (instrumentation.status === 'unknown') {
    return layer({ status: 'unknown', reason: 'missing-instrumentation' })
  }
  if (instrumentation.status === 'partial') {
    return layer({
      numerator: Number.isFinite(coveredChangedLines) ? coveredChangedLines : 0,
      denominator: eligibleChangedLines,
      status: 'partial',
      reason: 'partial-instrumentation',
    })
  }
  if (!Number.isFinite(coveredChangedLines)) {
    return layer({
      numerator: 0,
      denominator: instrumentedChangedLines,
      status: 'unknown',
      reason: 'missing-covered-lines',
    })
  }
  return layer({
    numerator: coveredChangedLines,
    denominator: instrumentedChangedLines,
    status: coveredChangedLines === instrumentedChangedLines ? 'complete' : 'partial',
    reason: null,
  })
}

export function classifyCoverage({
  requirementCells,
  plannedScenarioIds,
  executedChecks,
  instrumentedChangedLines,
  eligibleChangedLines,
  coveredChangedLines,
} = {}) {
  const hasRequirements = Array.isArray(requirementCells) && requirementCells.length > 0
  return {
    behavioral: classifyBehavioral(requirementCells),
    planExecution: classifyPlanExecution({ plannedScenarioIds, executedChecks, hasRequirements }),
    changedCode: classifyChangedCode({
      instrumentedChangedLines,
      eligibleChangedLines,
      coveredChangedLines,
    }),
    instrumentation: classifyInstrumentation({ instrumentedChangedLines, eligibleChangedLines }),
  }
}
