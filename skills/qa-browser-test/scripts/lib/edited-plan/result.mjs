const TERMINAL = new Set(['pass', 'fail', 'blocked'])
const RANK = { pass: 0, blocked: 1, fail: 2 }

function nonempty(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function assertVerification(row, expected, index) {
  if (!row || typeof row !== 'object') throw new Error(`EDITED_PLAN_RESULT_INVALID: verification ${index + 1}`)
  if (row.step !== expected) throw new Error(`EDITED_PLAN_RESULT_INVALID: authored check ${index + 1} changed`)
  if (!TERMINAL.has(row.status)) throw new Error(`EDITED_PLAN_RESULT_INVALID: verification status ${index + 1}`)
  if (!nonempty(row.observed)) throw new Error(`EDITED_PLAN_RESULT_INVALID: observed verification ${index + 1} is empty`)
  const evidence = [...(Array.isArray(row.evidence) ? row.evidence : []), ...(Array.isArray(row.screenshots) ? row.screenshots : [])]
  if (!evidence.some(nonempty)) throw new Error(`EDITED_PLAN_RESULT_INVALID: evidence ${index + 1} is empty`)
  return row.status
}

export function validateEditedPlanResult(result, unit) {
  if (!Array.isArray(unit.checks) || unit.checks.length === 0) {
    throw new Error('EDITED_PLAN_RESULT_INVALID: no authored checks were parsed')
  }
  if (result?.scenario_id !== unit.id) throw new Error('EDITED_PLAN_RESULT_INVALID: scenario_id mismatch')
  if (result?.execution_mode !== 'edited_plan') throw new Error('EDITED_PLAN_RESULT_INVALID: execution_mode must be edited_plan')
  if (!TERMINAL.has(result?.status)) throw new Error('EDITED_PLAN_RESULT_INVALID: terminal status required')
  if (!Array.isArray(result.verification) || result.verification.length !== unit.checks.length) {
    throw new Error('EDITED_PLAN_RESULT_INVALID: verification must cover all authored checks')
  }
  const statuses = result.verification.map((row, index) => assertVerification(row, unit.checks[index], index))
  const derived = statuses.reduce((current, status) => RANK[status] > RANK[current] ? status : current, 'pass')
  if (result.status !== derived) throw new Error(`EDITED_PLAN_RESULT_INVALID: status must be ${derived}`)
  return result
}
