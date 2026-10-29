export function formatStructuredHalt({ phaseId, reason, expectedInput, expectedOutput, nextAction, failures = [] } = {}) {
  const lines = [`HALT_REASON: ${reason || 'unknown'}`, `PHASE: ${phaseId || 'unknown'}`]
  if (expectedInput) lines.push(`EXPECTED_INPUT: ${expectedInput}`)
  if (expectedOutput) lines.push(`EXPECTED_OUTPUT: ${expectedOutput}`)
  if (nextAction) lines.push(`NEXT_ACTION: ${nextAction}`)
  const failureList = Array.isArray(failures)
    ? failures.filter((line) => String(line || '').trim().length > 0)
    : []
  if (failureList.length > 0) {
    lines.push('', 'VALIDATOR_FAILURES:')
    for (const failure of failureList) lines.push(`  - ${failure}`)
  }
  return lines.join('\n')
}
