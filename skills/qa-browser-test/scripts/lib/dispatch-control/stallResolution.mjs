const exhaustedResult = (unit) => ({
  scenario_id: unit.id,
  status: 'blocked',
  status_reason: {
    code: 'RETRY_EXHAUSTED',
    detail: 'No valid output_path update for 45 minutes across 3 attempts',
  },
  steps_total: unit.steps_total ?? 0,
  steps_pass: 0,
  observations: ['Executor exhausted after a Silent-child stall.'],
  errors: [],
})

export function resolveStall({ observation, attempt, maxAttempts = 3, unit }) {
  if (observation?.kind !== 'stalled') return { kind: 'wait' }
  if (attempt < maxAttempts) return { kind: 'retry', nextGeneration: attempt + 1 }
  return { kind: 'exhausted', syntheticResult: exhaustedResult(unit) }
}
