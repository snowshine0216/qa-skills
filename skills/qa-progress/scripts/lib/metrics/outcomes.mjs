// Start-cohort outcome arithmetic (spec R07, AC16): every recorded start is in S
// exactly once; a zero denominator never yields a ratio.
const count = (tasks, predicate) => tasks.filter(predicate).length
const NAMED_PENDING_REASONS = ['blocked', 'flaky', 'rerun-failed', 'obligation-has-no-failed-test']

export function outcomeSummary(tasks) {
  const S = tasks.length
  const V = count(tasks, task => task.disposition === 'V')
  const pendingTasks = tasks.filter(task => task.disposition === 'P')
  return { S, V, U: count(tasks, task => task.disposition === 'U'), P: pendingTasks.length,
    pending: { blocked: count(pendingTasks, task => task.pendingReason === 'blocked'),
      flaky: count(pendingTasks, task => task.pendingReason === 'flaky'),
      rerunFailed: count(pendingTasks, task => task.pendingReason === 'rerun-failed'),
      noFailedTest: count(pendingTasks, task => task.pendingReason === 'obligation-has-no-failed-test'),
      unknown: count(pendingTasks, task => !NAMED_PENDING_REASONS.includes(task.pendingReason)) },
    verifiedShare: S === 0 ? { state: 'unavailable', reason: 'no-qualifying-starts' } : { state: 'available', value: V / S },
    startCapture: 'results-among-recorded-tasks' }
}

export function firstAttemptRate(tasks) {
  if (tasks.length === 0) return { state: 'unavailable', reason: 'no-qualifying-starts' }
  if (tasks.some(task => task.attempts.bound !== 'exact')) return { state: 'unavailable', reason: 'incomplete-attempt-history' }
  return { state: 'available', value: count(tasks, task => task.disposition === 'V' && task.gate.attempt === 1) / tasks.length }
}
