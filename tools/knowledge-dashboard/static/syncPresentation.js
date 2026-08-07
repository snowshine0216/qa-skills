const resultStatus = result => result.status ?? result.state ?? 'unknown'

const resultRecovery = result => Object.freeze({
  retryEligible: result.retry_eligible === true,
  resumeEligible: result.resume_eligible === true,
})

export const presentSyncTarget = result => Object.freeze({
  ...result,
  id: result.target_key ?? result.item_id ?? 'unknown-target',
  status: resultStatus(result),
  recovery: resultRecovery(result),
})

const explicitRecovery = recovery => Object.freeze({
  retryEligible: recovery?.retry_eligible === true,
  resumeEligible: recovery?.resume_eligible === true,
})

const targetRecovery = targets => Object.freeze({
  retryEligible: targets.some(target => target.recovery.retryEligible),
  resumeEligible: targets.some(target => target.recovery.resumeEligible),
})

export const presentSyncRun = run => {
  const targets = (run.target_results ?? run.items ?? []).map(presentSyncTarget)
  const recovery = run.recovery ? explicitRecovery(run.recovery) : targetRecovery(targets)
  return Object.freeze({ ...run, targets, recovery })
}
