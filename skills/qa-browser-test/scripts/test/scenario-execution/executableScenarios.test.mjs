import { describe, it, expect } from 'vitest'
import { partitionExecutableScenarios } from '../../lib/scenario-execution/executableScenarios.mjs'

// Workstream A (#1): the Stage-6 dispatch filter used to be
//   status !== 'skipped' && (steps.length>0 || checks.length>0)
// which silently dropped v2 units carrying `setup_steps` but no `Iterates:` checks
// (steps=[] & checks=[]). On the BCIN-8171 run that excluded 37 of 59 units, and the
// run declared "execution complete" after only the check-bearing units. This helper
// makes setup-only units executable AND separates the genuinely-empty units so the
// caller can warn loudly instead of dropping silently.

const v1StepsUnit = { id: 'v1', status: 'pending', steps: [{ text: 'do x' }] }
const v2CheckUnit = { id: 'v2c', status: 'pending', setup_steps: [], checks: [{ check_id: 'C1' }] }
const v2SetupOnlyUnit = { id: 'v2s', status: 'pending', setup_steps: [{ text: 'open editor' }], checks: [] }
const skippedUnit = { id: 'sk', status: 'skipped', setup_steps: [{ text: 'x' }], checks: [{ check_id: 'C9' }] }
const emptyUnit = { id: 'mt', status: 'pending', setup_steps: [], checks: [], steps: [] }

describe('partitionExecutableScenarios', () => {
  it('makes a v2 setup-only unit (setup_steps, no checks, no steps) executable', () => {
    const { executable, empty } = partitionExecutableScenarios([v2SetupOnlyUnit])
    expect(executable.map(s => s.id)).toEqual(['v2s'])
    expect(empty).toEqual([])
  })

  it('keeps v1 (steps) and v2 (checks) units executable — byte-identical to the old filter', () => {
    const { executable } = partitionExecutableScenarios([v1StepsUnit, v2CheckUnit])
    expect(executable.map(s => s.id)).toEqual(['v1', 'v2c'])
  })

  it('excludes skipped units regardless of their content, and does not count them as empty', () => {
    const { executable, empty } = partitionExecutableScenarios([skippedUnit])
    expect(executable).toEqual([])
    expect(empty).toEqual([])
  })

  it('routes a genuinely-empty non-skipped unit to `empty`, not `executable`', () => {
    const { executable, empty } = partitionExecutableScenarios([emptyUnit])
    expect(executable).toEqual([])
    expect(empty.map(s => s.id)).toEqual(['mt'])
  })

  it('partitions a mixed plan into both classes without loss', () => {
    const { executable, empty } = partitionExecutableScenarios([
      v1StepsUnit, v2CheckUnit, v2SetupOnlyUnit, skippedUnit, emptyUnit,
    ])
    expect(executable.map(s => s.id)).toEqual(['v1', 'v2c', 'v2s'])
    expect(empty.map(s => s.id)).toEqual(['mt'])
  })

  it('tolerates undefined/absent fields and an empty list', () => {
    expect(partitionExecutableScenarios([])).toEqual({ executable: [], empty: [] })
    const { executable, empty } = partitionExecutableScenarios([{ id: 'bare', status: 'pending' }])
    expect(executable).toEqual([])
    expect(empty.map(s => s.id)).toEqual(['bare'])
  })
})
