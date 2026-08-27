import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildEligibilityInputs } from '../../lib/coverage-contract/eligibilityInputs.mjs'
import { commitSyntheticScenario } from '../../lib/unit-commit/syntheticScenarioCommit.mjs'

const scenario = {
  id: 'scenario-synthetic-recovery',
  title: 'Pause controls in consumption mode',
  checks: [{ check_id: 'pause', expected: 'Pause is absent' }],
}
const result = {
  scenario_id: scenario.id,
  status: 'fail',
  failure_kind: 'product_assertion',
  errors: [{ code: 'UI_CONTROL_ABSENT', detail: 'Pause is absent' }],
}
const meta = {
  scenario_id: scenario.id,
  agent_name: 'orchestrator',
  agent_runtime: 'synthetic',
  synthetic: true,
  usage_path: null,
}

describe('commitSyntheticScenario — recoverable publication lifecycle', () => {
  let runDir
  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'qbt-synthetic-commit-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('recovers an interrupted publication without charging a real browser attempt', async () => {
    const interruption = new Error('injected after synthetic start')
    await expect(commitSyntheticScenario({
      runDir, scenario, result, meta, generation: 1,
      recordedAt: '2026-08-27T01:00:00.000Z',
      _afterSyntheticStart: vi.fn(async () => { throw interruption }),
    })).rejects.toBe(interruption)

    const interruptedEvents = (await readFile(join(runDir, 'events.jsonl'), 'utf8'))
      .trim().split('\n').map(JSON.parse)
    expect(interruptedEvents).toEqual([expect.objectContaining({
      kind: 'scenario_synthetic_start', scenario_id: scenario.id, attempt: 1,
    })])

    await expect(commitSyntheticScenario({
      runDir, scenario, result, meta, generation: 1,
      recordedAt: '2026-08-27T01:00:00.000Z',
    })).resolves.toMatchObject({ result })

    const events = (await readFile(join(runDir, 'events.jsonl'), 'utf8'))
      .trim().split('\n').map(JSON.parse)
    expect(events.map((event) => event.kind)).toEqual([
      'scenario_synthetic_start', 'scenario_synthetic_end',
    ])
    expect(events.some((event) => event.kind === 'scenario_start' || event.kind === 'scenario_end')).toBe(false)

    const eligibility = await buildEligibilityInputs({
      runDir,
      task: { scenarios: [{ ...scenario, status: 'pending' }] },
      coverageManifest: null,
    })
    expect(eligibility.generationFor(scenario.id)).toBe(1)
  })
})
