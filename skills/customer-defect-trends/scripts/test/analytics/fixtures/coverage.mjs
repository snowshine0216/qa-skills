export const GOLDEN_CUTOFF_AT = '2026-02-01T00:00:00.000Z'

export const METRIC_CONTEXT = Object.freeze({
  snapshotId: 'snap-analytics-1',
  cohortId: 'cohort-1',
  sourceDigests: Object.freeze({ coverage: 'abc' }),
  window: Object.freeze({ days: 60, asOf: '2026-03-01T00:00:00.000Z', mature: true }),
})

export function cell(id, status, extra = {}) {
  return { id, status, ...extra }
}

export function freezeCells(cells) {
  return Object.freeze((cells ?? []).map((row) => Object.freeze({ ...row })))
}

export function freezeChecks(checks) {
  return Object.freeze((checks ?? []).map((row) => Object.freeze({ ...row })))
}

export function goldenRequirementCells() {
  return freezeCells([
    cell('r1', 'covered'),
    cell('r2', 'covered'),
    cell('r3', 'covered'),
    cell('r4', 'covered'),
    cell('r5', 'covered'),
    cell('r6', 'covered'),
    cell('r7', 'gap'),
    cell('r8', 'unknown'),
    cell('r9', 'unknown'),
    cell('r10', 'unknown'),
  ])
}

export function executionCells() {
  return freezeCells([
    cell('s1', 'covered', { scenarioId: 's1' }),
    cell('s2', 'covered', { scenarioId: 's2' }),
    cell('s3', 'gap', { scenarioId: 's3' }),
    cell('s4', 'unknown', { scenarioId: 's4' }),
  ])
}

export function executionChecks() {
  return freezeChecks([
    { scenarioId: 's1', result: 'passed' },
    { scenarioId: 's2', result: 'failed' },
    { scenarioId: 's3', result: 'skipped' },
    { scenarioId: 's4', result: 'blocked' },
    { scenarioId: 's-extra', result: 'waived' },
    { scenarioId: 's-cancelled', result: 'cancelled' },
  ])
}

export function passCells() {
  return freezeCells([
    cell('p1', 'covered', { scenarioId: 'p1' }),
    cell('p2', 'covered', { scenarioId: 'p2' }),
    cell('p3', 'covered', { scenarioId: 'p3' }),
    cell('p4', 'covered', { scenarioId: 'p4' }),
  ])
}

export function passChecks() {
  return freezeChecks([
    { scenarioId: 'p1', result: 'passed', availableAt: '2026-01-15T00:00:00.000Z' },
    {
      scenarioId: 'p2',
      result: 'passed',
      availableAt: '2026-01-15T00:00:00.000Z',
      contradictoryFailureAt: '2026-03-01T00:00:00.000Z',
    },
    {
      scenarioId: 'p3',
      result: 'passed',
      availableAt: '2026-01-15T00:00:00.000Z',
      contradictoryFailureAt: '2026-01-15T00:00:00.000Z',
    },
    { scenarioId: 'p4', result: 'failed', availableAt: '2026-01-15T00:00:00.000Z' },
  ])
}
