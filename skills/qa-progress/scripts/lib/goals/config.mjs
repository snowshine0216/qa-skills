// Goal configuration selection by effective date (spec #981 / AC57–AC63).
const isInstant = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

export function assertConfig(config) {
  if (!config || !isInstant(config.effectiveFrom) || !Array.isArray(config.goals) || config.goals.length === 0) {
    throw new Error('INVALID_REQUEST')
  }
  if (config.effectiveTo !== null && config.effectiveTo !== undefined && !isInstant(config.effectiveTo)) {
    throw new Error('INVALID_REQUEST')
  }
  return config
}

function overlaps(left, right) {
  const leftEnd = left.effectiveTo ? Date.parse(left.effectiveTo) : Infinity
  const rightEnd = right.effectiveTo ? Date.parse(right.effectiveTo) : Infinity
  return Date.parse(left.effectiveFrom) < rightEnd && Date.parse(right.effectiveFrom) < leftEnd
}

export function validateConfigs(configs) {
  let blocked = []
  for (let index = 0; index < configs.length; index += 1) {
    for (let other = index + 1; other < configs.length; other += 1) {
      if (overlaps(configs[index], configs[other])) {
        const shared = configs[index].goals.filter(goal => configs[other].goals.some(item => item.id === goal.id))
        if (shared.length > 0) blocked = [...blocked, { goalIds: shared.map(goal => goal.id), reason: 'ambiguous-overlap' }]
      }
    }
  }
  return { blocked }
}

export function selectConfig(configs, asOf) {
  const at = Date.parse(asOf)
  const active = configs.filter(config => Date.parse(config.effectiveFrom) <= at &&
    (config.effectiveTo == null || Date.parse(config.effectiveTo) > at) && config.state === 'approved')
  if (active.length === 0) {
    return { state: 'awaiting-configuration', goals: [], metricsContinue: true,
      note: 'Recording and factual metric reporting continue; new-goal evaluation awaits configuration.' }
  }
  if (active.length > 1) {
    const validation = validateConfigs(active)
    if (validation.blocked.length > 0) {
      return { state: 'partial', goals: active.flatMap(config => config.goals)
        .filter(goal => !validation.blocked.some(item => item.goalIds.includes(goal.id))),
        blocked: validation.blocked, metricsContinue: true }
    }
  }
  return { state: 'active', goals: active[0].goals, configId: active[0].configId, metricsContinue: true }
}

export function segmentByVersion(changes, monthStart, monthEnd) {
  // Midmonth target changes segment by applicable version — never prorate.
  return changes.filter(change => Date.parse(change.at) >= Date.parse(monthStart) && Date.parse(change.at) < Date.parse(monthEnd))
    .map(change => ({ version: change.version, from: change.at, target: change.target, blended: false }))
}

export function crossQuarterTask({ startedAt, verifiedAt }) {
  const startMonth = startedAt.slice(0, 7)
  const verifyMonth = verifiedAt.slice(0, 7)
  return { startCohort: startMonth, activityMonth: verifyMonth, preservedSnapshotMonth: startMonth,
    automaticCurrentGoalAchievement: false }
}

export function metricRetirement({ expiredGoals = [], metrics = [] } = {}) {
  return metrics.map(metric => ({
    ...metric,
    retired: metric.explicitRetirement === true,
    retainedDespiteGoalExpiry: expiredGoals.length > 0 && metric.explicitRetirement !== true,
  }))
}
