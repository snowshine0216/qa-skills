const COMPLETED = new Set(['passed', 'failed', 'pass', 'fail'])
const PASSED = new Set(['passed', 'pass'])

const checkId = (check) => check.scenarioId ?? check.id
const checkResult = (check) => String(check.result ?? check.status ?? '').toLowerCase()
const isCompleted = (check) => COMPLETED.has(checkResult(check))
const isPassing = (check) => PASSED.has(checkResult(check))
const isApplicableCheck = (check) => check.applicable === true

const timeMs = (value) => {
  if (value == null) return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

const checkTime = (check) => timeMs(check.availableAt ?? check.finishedAt ?? check.occurredAt)

const relatedChecks = (cell, checks) => checks.filter((check) => (
  isApplicableCheck(check) && (checkId(check) === cell.id || checkId(check) === cell.scenarioId)
))

const contradictionCounts = (check, cutoffAt) => {
  const at = timeMs(check.contradictoryFailureAt)
  if (at == null) return false
  const cutoff = timeMs(cutoffAt)
  return !(cutoff != null && at > cutoff)
}

function latestTerminal(related, cutoffAt) {
  const cutoff = timeMs(cutoffAt)
  const completed = related.filter(isCompleted).filter((check) => {
    const at = checkTime(check)
    if (at == null) return cutoff == null
    return cutoff == null || at <= cutoff
  })
  if (completed.length === 0) return null
  const sorted = [...completed].sort((left, right) => (checkTime(left) ?? 0) - (checkTime(right) ?? 0))
  const latestAt = checkTime(sorted.at(-1))
  const tied = sorted.filter((check) => checkTime(check) === latestAt)
  const results = new Set(tied.map(checkResult))
  const conflict = tied.length > 1 && (results.has('failed') || results.has('fail'))
    && (results.has('passed') || results.has('pass'))
  return { check: sorted.at(-1), conflict }
}

export function cellHasCompleted(cell, checks) {
  return relatedChecks(cell, checks).some(isCompleted)
}

export function cellHasApplicablePass(cell, checks, cutoffAt) {
  const related = relatedChecks(cell, checks)
  if (related.some((check) => contradictionCounts(check, cutoffAt))) return false
  const latest = latestTerminal(related, cutoffAt)
  if (!latest || latest.conflict) return false
  return isPassing(latest.check)
}
