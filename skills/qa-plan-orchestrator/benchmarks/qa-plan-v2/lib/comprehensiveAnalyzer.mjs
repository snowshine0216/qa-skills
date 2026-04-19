export function classifyFailureType(validators) {
  for (const validator of validators) {
    if (!validator.ok) {
      const message = validator.message || ''

      if (message.includes('heading') || message.includes('section') ||
          message.includes('structure') || validator.name.includes('hierarchy')) {
        return 'structural'
      }

      if (message.includes('JSON') || message.includes('format') ||
          message.includes('parse') || validator.name.includes('format')) {
        return 'format'
      }

      if (message.includes('steps') || message.includes('content') ||
          message.includes('actionable') || validator.name.includes('steps')) {
        return 'content'
      }
    }
  }
  return 'unknown'
}

export function analyzeValidatorPatterns(rounds) {
  const validatorStats = new Map()

  for (const round of rounds) {
    if (!round.ok && round.validators) {
      for (const validator of round.validators) {
        if (!validatorStats.has(validator.name)) {
          validatorStats.set(validator.name, { total: 0, failed: 0, rounds: [] })
        }
        const stats = validatorStats.get(validator.name)
        stats.total++
        if (!validator.ok) {
          stats.failed++
          stats.rounds.push(round.round)
        }
      }
    }
  }

  const persistent = []
  const emerging = []
  const summary = []

  for (const [name, stats] of validatorStats) {
    if (stats.failed === stats.total && stats.total > 1) {
      persistent.push(name)
      summary.push(`${name} failed in all ${stats.total} rounds`)
    } else if (stats.failed > 0 && !stats.rounds.includes(1)) {
      emerging.push(name)
      summary.push(`${name} failed in ${stats.failed} of ${stats.total} rounds`)
    } else if (stats.failed > 0) {
      summary.push(`${name} failed in ${stats.failed} of ${stats.total} rounds`)
    }
  }

  return { persistent, emerging, summary, validatorStats }
}

export async function generateFailureAnalysis({ phaseId, featureId, rounds, sessionActions = [] }) {
  const allValidators = rounds.flatMap(r => r.validators || [])
  const failureType = classifyFailureType(allValidators.filter(v => !v.ok))
  const patterns = analyzeValidatorPatterns(rounds)

  const report = []

  report.push(`# Eval Failure Analysis - ${featureId} ${phaseId}`)
  report.push('')
  report.push(`## Executive Summary`)
  report.push(`- **Failure Type**: ${failureType}`)
  report.push(`- **Total Rounds**: ${rounds.length}`)
  report.push(`- **Outcome**: All rounds failed`)
  report.push('')

  report.push(`## Validator Pattern Analysis`)
  if (patterns.persistent.length > 0) {
    report.push(`**Persistent Issues** (failed in all rounds):`)
    for (const v of patterns.persistent) report.push(`- ${v}`)
    report.push('')
  }

  if (patterns.emerging.length > 0) {
    report.push(`**Emerging Issues** (new in later rounds):`)
    for (const v of patterns.emerging) report.push(`- ${v}`)
    report.push('')
  }

  report.push(`**Summary**: ${patterns.summary.join(', ')}`)
  report.push('')

  report.push(`## Round-by-Round Details`)
  for (const round of rounds) {
    report.push(`### Round ${round.round}`)
    report.push(`Status: ${round.ok ? 'PASSED' : 'FAILED'}`)
    if (!round.ok && round.validators) {
      report.push(`Failed validators:`)
      for (const v of round.validators) {
        if (!v.ok) report.push(`- **${v.name}**: ${v.message || 'Unknown error'}`)
      }
    }
    report.push('')
  }

  if (sessionActions.length > 0) {
    report.push(`## Interactive Session Actions`)
    for (const action of sessionActions) {
      report.push(`- **${action.command}** (${action.timestamp}): ${action.args || 'no args'}`)
    }
    report.push('')
  }

  return report.join('\n')
}
