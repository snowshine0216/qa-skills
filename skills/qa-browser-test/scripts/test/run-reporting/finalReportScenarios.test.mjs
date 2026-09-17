import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  synthesizeMissingResults,
  countScenarioStatuses,
  countCaptureFailures,
  readUnitScenarioResults,
  collectScenarioTally,
} from '../../lib/run-reporting/finalReportScenarios.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-scenarios-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

function writeUnitResult(runDir, id, result) {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify(result))
}

describe('synthesizeMissingResults (pure)', () => {
  it('reports a frozen-scope exclusion as out_of_scope, never as a missing-result block', () => {
    const [entry] = synthesizeMissingResults({
      plannedScenarios: [{ id: 'scenario-p1', status: 'out_of_scope' }],
      resultIds: new Set(),
    })
    expect(entry).toMatchObject({ scenario_id: 'scenario-p1', status: 'out_of_scope', result_absent: true })
    expect(entry.observations.join(' ')).not.toMatch(/executor crash/i)
  })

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
      result_absent: true,
      steps_pass: 0,
      steps_total: 4,
      observations: ['Scenario produced no result.json (executor crash, retry-cap exhausted, or stranded dependency) — counted as blocked.'],
    })
  })

  // The marker exists so a report builder can tell "this scenario ran and
  // recorded nothing" from "this scenario never ran", which are different
  // findings pointing at different people. Every branch carries it, and a real
  // executor result never does — inferring it from `status_reason` instead would
  // key on a field that belongs to the workflow state, not to result.json.
  it('marks EVERY synthesized entry as having produced no result', () => {
    const planned = [
      { id: 'scenario-01' },
      { id: 'scenario-02', status: 'blocked', status_reason: { code: 'DEPENDENCY_UNMET', detail: 'x' } },
      { id: 'canary-01' },
    ]
    const entries = synthesizeMissingResults({
      plannedScenarios: planned,
      resultIds: new Set(),
      dormantCanaries: [{ unit_id: 'canary-01', master_unit_id: 'scenario-01' }],
    })

    expect(entries).toHaveLength(3)
    expect(entries.map((entry) => entry.result_absent)).toEqual([true, true, true])
    // All three branches are covered — the generic one, the scheduling block and
    // the dormant canary — so no future branch can be added without one.
    expect(entries.map((entry) => entry.status)).toEqual(['blocked', 'blocked', 'conditional'])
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
    expect(countScenarioStatuses([])).toEqual({ pass: 0, fail: 0, blocked: 0, unsupported: 0, conditional: 0, out_of_scope: 0 })
  })

  it('tallies pass / fail / blocked', () => {
    const results = [{ status: 'pass' }, { status: 'pass' }, { status: 'fail' }, { status: 'blocked' }]
    expect(countScenarioStatuses(results)).toEqual({ pass: 2, fail: 1, blocked: 1, unsupported: 0, conditional: 0, out_of_scope: 0 })
  })

  it('coerces a missing status to blocked, never pass (D3 pass-bias guard)', () => {
    expect(countScenarioStatuses([{ scenario_id: 'x' }])).toEqual({ pass: 0, fail: 0, blocked: 1, unsupported: 0, conditional: 0, out_of_scope: 0 })
  })

  it('coerces an off-enum status to blocked, never pass', () => {
    expect(countScenarioStatuses([{ status: 'error' }])).toEqual({ pass: 0, fail: 0, blocked: 1, unsupported: 0, conditional: 0, out_of_scope: 0 })
  })

  it('counts out_of_scope separately from blocked', () => {
    expect(countScenarioStatuses([{ status: 'out_of_scope' }])).toMatchObject({ blocked: 0, out_of_scope: 1 })
  })
})

describe('countCaptureFailures (pure)', () => {
  it('sums committed capture_failures arrays without changing status tally inputs', () => {
    const results = [
      { status: 'pass', capture_failures: [{ error_code: 'MALFORMED_JSON' }] },
      { status: 'fail', capture_failures: [{ error_code: 'RUN_NOT_ACTIVE' }, { error_code: 'MALFORMED_JSON' }] },
      { status: 'blocked' },
    ]
    const snapshot = structuredClone(results)

    expect(countCaptureFailures(results)).toBe(3)
    expect(countScenarioStatuses(results)).toMatchObject({ pass: 1, fail: 1, blocked: 1 })
    expect(results).toEqual(snapshot)
  })

  it('ignores malformed capture_failures fields instead of inflating the count', () => {
    expect(countCaptureFailures([
      { capture_failures: 'MALFORMED_JSON' },
      { capture_failures: null },
      {},
    ])).toBe(0)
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

  it('can restrict admission to the report consumer\'s selected units', () => withRunDir((runDir) => {
    writeUnitResult(runDir, 'scenario-01', { scenario_id: 'scenario-01', status: 'fail' })
    writeUnitResult(runDir, 'scenario-02', { scenario_id: 'scenario-02', status: 'pass', observations: 'malformed' })
    return expect(readUnitScenarioResults(runDir, { unitIds: ['scenario-01'] })).resolves.toEqual([
      { scenario_id: 'scenario-01', status: 'fail' },
    ])
  }))

  it('returns nothing when the run has no scenarios directory at all', () => withRunDir((runDir) =>
    expect(readUnitScenarioResults(runDir)).resolves.toEqual([])))

  it('rejects a late stale canonical result after a newer generation committed', () => withRunDir(async (runDir) => {
    const id = 'scenario-01'
    const committed = { scenario_id: id, status: 'pass', observations: ['generation 2'] }
    writeUnitResult(runDir, id, { scenario_id: id, status: 'fail', observations: ['late generation 1'] })
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id, attempt: 2 },
      {
        kind: 'scenario_end', stage: 'execution', id, attempt: 2,
        canonical_result_sha256: canonicalResultSha256(committed),
      },
    ].map((event) => JSON.stringify(event)).join('\n') + '\n')

    expect(await readUnitScenarioResults(runDir)).toEqual([])
    const tally = await collectScenarioTally({
      runDir, taskScenarios: [{ id, status: 'fail' }], coverageManifest: null,
    })
    expect(tally.counts).toMatchObject({ pass: 0, fail: 0, blocked: 1 })
    expect(tally.allScenarioResults[0]).toMatchObject({
      scenario_id: id, status: 'blocked', result_absent: true,
    })
  }))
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
    expect(tally.counts).toEqual({ pass: 1, fail: 0, blocked: 1, unsupported: 0, conditional: 0, out_of_scope: 0 })
    expect(tally.captureFailureCount).toBe(0)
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
    expect(tally.counts).toEqual({ pass: 0, fail: 0, blocked: 0, unsupported: 0, conditional: 0, out_of_scope: 0 })
  }))
})

// Fix A1 (Task 2) is defence in depth, and until this block it was not pinned anywhere.
// The one test that claimed to — runStageFinalReport.test.mjs's "totals derive from the
// manifest browser-unit count" — drives the whole stage as a subprocess, and every stage
// except init/reconcile runs reconcileFromDisk on entry (pipeline/stageEntryReconcile.mjs),
// which ALREADY materializes task.scenarios against the frozen manifest. So on that path
// resolvePlannedScenarios is a no-op, and deleting it leaves that test green. Here there is
// no reconcile in the way, so the resolution is exercised for real.
describe('collectScenarioTally — manifest-driven denominators (fix A1, Task 2)', () => {
  const V2_MANIFEST = {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
    execution_units: [
      { id: 'unit-A', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'unit-B', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      { id: 'unit-C', source_scenario_id: 'scenario-01', surface: 'BIWeb-Dashboard', mode: 'authoring', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [],
    dependencies: [],
  }

  // task.scenarios is truncated to 2 of the manifest's 3 browser units, as if unit-C
  // silently dropped out of the projection before final_report ran.
  const TRUNCATED = [
    { id: 'unit-A', title: 'M', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
    { id: 'unit-B', title: 'M', priority: 'P1', status: 'fail', steps_total: 3, steps_pass: 1 },
  ]

  function writeTwoUnitResults(runDir) {
    writeUnitResult(runDir, 'unit-A', { scenario_id: 'unit-A', status: 'pass', steps_total: 2, steps_pass: 2 })
    writeUnitResult(runDir, 'unit-B', { scenario_id: 'unit-B', status: 'fail', steps_total: 3, steps_pass: 1 })
  }

  it('totals the manifest browser-unit count, not the truncated task.scenarios length', () => withRunDir(async (runDir) => {
    writeTwoUnitResults(runDir)
    const tally = await collectScenarioTally({ runDir, taskScenarios: TRUNCATED, coverageManifest: V2_MANIFEST })
    expect(tally.allScenarioResults).toHaveLength(3)
    expect(tally.counts).toEqual({ pass: 1, fail: 1, blocked: 1, unsupported: 0, conditional: 0, out_of_scope: 0 })
  }))

  it('synthesizes the dropped unit rather than letting it vanish from the report', () => withRunDir(async (runDir) => {
    writeTwoUnitResults(runDir)
    const tally = await collectScenarioTally({ runDir, taskScenarios: TRUNCATED, coverageManifest: V2_MANIFEST })
    const unitC = tally.allScenarioResults.find(r => r.scenario_id === 'unit-C')
    expect(unitC).toBeDefined()
    expect(unitC.status).toBe('blocked')
    expect(unitC.status_reason).toBe('no result.json produced')
  }))

  it('counts only the truncated set when the manifest is absent (v1 is unchanged)', () => withRunDir(async (runDir) => {
    writeTwoUnitResults(runDir)
    const tally = await collectScenarioTally({ runDir, taskScenarios: TRUNCATED, coverageManifest: null })
    expect(tally.allScenarioResults).toHaveLength(2)
    expect(tally.counts).toEqual({ pass: 1, fail: 1, blocked: 0, unsupported: 0, conditional: 0, out_of_scope: 0 })
  }))

  // S5.1 (qbt-report-families/v1): the family/title projection the final report's
  // Excluded-by-scope block and per-unit headings read is computed here, purely, from
  // the manifest and planned set the tally already resolved — no new read, and the four
  // existing keys are untouched.
  it('collectScenarioTally exposes families beside the existing four keys', () => withRunDir(async (runDir) => {
    writeTwoUnitResults(runDir)
    const tally = await collectScenarioTally({ runDir, taskScenarios: TRUNCATED, coverageManifest: V2_MANIFEST })
    expect(Object.keys(tally).sort()).toEqual(['allScenarioResults', 'captureFailureCount', 'counts', 'families', 'scenarioResults'])
    expect(tally.families).toEqual({
      unit_families: { 'unit-A': 'scenario-01', 'unit-B': 'scenario-01', 'unit-C': 'scenario-01' },
      family_titles: { 'scenario-01': 'Metric formatting' },
      unit_titles: { 'unit-A': 'Metric formatting', 'unit-B': 'Metric formatting', 'unit-C': 'Metric formatting' },
    })
  }))

  it('falls back to planned titles and first-segment families for a v1 run (no manifest)', () => withRunDir(async (runDir) => {
    writeTwoUnitResults(runDir)
    const tally = await collectScenarioTally({ runDir, taskScenarios: TRUNCATED, coverageManifest: null })
    expect(tally.families).toEqual({
      unit_families: { 'unit-A': 'unit-A', 'unit-B': 'unit-B' },
      family_titles: { 'unit-A': 'M', 'unit-B': 'M' },
      unit_titles: { 'unit-A': 'M', 'unit-B': 'M' },
    })
  }))
})
