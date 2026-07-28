import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  synthesizeMissingResults,
  countScenarioStatuses,
  readUnitScenarioResults,
  collectScenarioTally,
} from '../../lib/run-reporting/finalReportScenarios.mjs'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-scenarios-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

function writeUnitResult(runDir, id, result) {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify(result))
}

describe('synthesizeMissingResults (pure)', () => {
  it('returns nothing when every planned scenario produced a result', () => {
    const planned = [{ id: 'scenario-01' }, { id: 'scenario-02' }]
    const resultIds = new Set(['scenario-01', 'scenario-02'])
    expect(synthesizeMissingResults({ plannedScenarios: planned, resultIds })).toEqual([])
  })

  it('synthesizes a blocked entry for a planned scenario with no result (D3: never vanishes)', () => {
    const planned = [{ id: 'scenario-01', steps_total: 4 }]
    const [entry] = synthesizeMissingResults({ plannedScenarios: planned, resultIds: new Set() })
    expect(entry).toEqual({
      scenario_id: 'scenario-01',
      status: 'blocked',
      status_reason: 'no result.json produced',
      steps_pass: 0,
      steps_total: 4,
      observations: ['Scenario produced no result.json (executor crash, retry-cap exhausted, or stranded dependency) — counted as blocked.'],
    })
  })

  it('defaults steps_total to 0 when the planned scenario does not carry one', () => {
    const [entry] = synthesizeMissingResults({ plannedScenarios: [{ id: 'scenario-01' }], resultIds: new Set() })
    expect(entry.steps_total).toBe(0)
    expect(entry.steps_pass).toBe(0)
  })

  it('renders a structured scheduling-block reason verbatim instead of the generic synthesis (Fix A2)', () => {
    const reason = { code: 'DEPENDENCY_UNMET', detail: 'scenario-01 did not pass' }
    const planned = [{ id: 'scenario-02', status: 'blocked', status_reason: reason, steps_total: 2 }]
    const [entry] = synthesizeMissingResults({ plannedScenarios: planned, resultIds: new Set() })
    expect(entry.status_reason).toBe(reason)
    expect(entry.observations).toEqual([`Scenario blocked before dispatch: ${JSON.stringify(reason)}`])
  })

  it('keeps the generic synthesis for a blocked scenario whose reason is an unrecognised code', () => {
    const planned = [{ id: 'scenario-02', status: 'blocked', status_reason: { code: 'NOT_A_SCHEDULING_CODE' } }]
    const [entry] = synthesizeMissingResults({ plannedScenarios: planned, resultIds: new Set() })
    expect(entry.status_reason).toBe('no result.json produced')
  })

  it('keeps the generic synthesis for a blocked scenario whose reason is a bare string', () => {
    const planned = [{ id: 'scenario-02', status: 'blocked', status_reason: 'something went wrong' }]
    const [entry] = synthesizeMissingResults({ plannedScenarios: planned, resultIds: new Set() })
    expect(entry.status_reason).toBe('no result.json produced')
  })

  it('does not mutate the planned scenarios it was given', () => {
    const planned = [{ id: 'scenario-01' }]
    const snapshot = JSON.parse(JSON.stringify(planned))
    synthesizeMissingResults({ plannedScenarios: planned, resultIds: new Set() })
    expect(planned).toEqual(snapshot)
  })
})

describe('countScenarioStatuses (pure)', () => {
  it('starts every bucket at zero for an empty result set', () => {
    expect(countScenarioStatuses([])).toEqual({ pass: 0, fail: 0, blocked: 0 })
  })

  it('tallies pass / fail / blocked', () => {
    const results = [{ status: 'pass' }, { status: 'pass' }, { status: 'fail' }, { status: 'blocked' }]
    expect(countScenarioStatuses(results)).toEqual({ pass: 2, fail: 1, blocked: 1 })
  })

  it('coerces a missing status to blocked, never pass (D3 pass-bias guard)', () => {
    expect(countScenarioStatuses([{ scenario_id: 'x' }])).toEqual({ pass: 0, fail: 0, blocked: 1 })
  })

  it('coerces an off-enum status to blocked, never pass', () => {
    expect(countScenarioStatuses([{ status: 'error' }])).toEqual({ pass: 0, fail: 0, blocked: 1 })
  })
})

describe('readUnitScenarioResults (I/O)', () => {
  it('reads each unit result.json in sorted unit-directory order', () => withRunDir((runDir) => {
    writeUnitResult(runDir, 'scenario-02', { scenario_id: 'scenario-02', status: 'fail' })
    writeUnitResult(runDir, 'scenario-01', { scenario_id: 'scenario-01', status: 'pass' })
    return expect(readUnitScenarioResults(runDir)).resolves.toEqual([
      { scenario_id: 'scenario-01', status: 'pass' },
      { scenario_id: 'scenario-02', status: 'fail' },
    ])
  }))

  it('skips a unit directory that produced no result.json', () => withRunDir((runDir) => {
    writeUnitResult(runDir, 'scenario-01', { scenario_id: 'scenario-01', status: 'pass' })
    mkdirSync(join(runDir, 'scenarios', 'scenario-02'), { recursive: true })
    return expect(readUnitScenarioResults(runDir)).resolves.toEqual([{ scenario_id: 'scenario-01', status: 'pass' }])
  }))

  it('returns nothing when the run has no scenarios directory at all', () => withRunDir((runDir) =>
    expect(readUnitScenarioResults(runDir)).resolves.toEqual([])))
})

describe('collectScenarioTally (I/O composition)', () => {
  it('for a v1 run (no manifest) plans exactly task.scenarios', () => withRunDir(async (runDir) => {
    writeUnitResult(runDir, 'scenario-01', { scenario_id: 'scenario-01', status: 'pass' })
    const tally = await collectScenarioTally({
      runDir,
      taskScenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }],
      coverageManifest: null,
    })
    expect(tally.scenarioResults).toEqual([{ scenario_id: 'scenario-01', status: 'pass' }])
    expect(tally.allScenarioResults).toHaveLength(2)
    expect(tally.allScenarioResults[1].scenario_id).toBe('scenario-02')
    expect(tally.counts).toEqual({ pass: 1, fail: 0, blocked: 1 })
  }))

  it('appends the synthesized blocked entries AFTER the real results', () => withRunDir(async (runDir) => {
    writeUnitResult(runDir, 'scenario-02', { scenario_id: 'scenario-02', status: 'pass' })
    const tally = await collectScenarioTally({
      runDir,
      taskScenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }],
      coverageManifest: null,
    })
    expect(tally.allScenarioResults.map(r => r.scenario_id)).toEqual(['scenario-02', 'scenario-01'])
  }))

  it('tolerates a task with no scenarios array', () => withRunDir(async (runDir) => {
    const tally = await collectScenarioTally({ runDir, taskScenarios: [], coverageManifest: null })
    expect(tally.allScenarioResults).toEqual([])
    expect(tally.counts).toEqual({ pass: 0, fail: 0, blocked: 0 })
  }))
})
