import { expect } from 'vitest'

export function assertFrozenPhaseValidation(run, traceRows, expectedPhases) {
  expect(run.validation_history.reduce((count, row) => count + row.validators.length, 0)).toBe(74)
  expect(run.unsatisfied_request_requirements).toEqual([])
  for (const phase of ['phase4c', 'phase6']) {
    const strictChecks = run.validation_history.filter((row) => row.phase === phase)
      .flatMap((row) => row.validators)
      .filter((validator) => validator.name === 'strict_source_obligation_proof')
    expect(strictChecks).toHaveLength(1)
    expect(strictChecks[0]).toMatchObject({ ok: true, failures: [] })
  }
  const closedStages = traceRows.filter((row) => row.kind === 'stage' && row.lifecycle === 'close')
    .map((row) => row.stage)
  expect(expectedPhases).toHaveLength(14)
  expect(closedStages).toEqual(expectedPhases)
}
