import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyProvenAbsenceSelection } from '../../lib/scenario-execution/executionBatchSelection.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

const proof = {
  key: 'library.pause-consumption-controls',
  error_code: 'UI_CONTROL_ABSENT',
  proving_unit: 'scenario-02',
  evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
  recorded_at: '2026-08-27T00:00:00.000Z',
}
const registry = { schema_version: 1, absences: [proof] }
const pauseOnly = (id) => ({
  id, title: 'Pause controls in consumption mode', testable: true,
  setup_steps: [{ action: 'Login and navigate to the dossier' }],
  checks: [{ check_id: `${id}-pause`, expected: 'Pause is absent' }],
})

describe('applyProvenAbsenceSelection — pre-spawn disposition', () => {
  let runDir
  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'qbt-absence-select-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('writes canonical skip artifacts, consumes the unit as fail, and creates no usage sidecar', async () => {
    const unit = pauseOnly('scenario-03')
    const task = { scenarios: [{ ...unit, status: 'pending' }] }
    const selected = await applyProvenAbsenceSelection({
      runDir, task, eligible: [unit], registry, laneCount: 1,
      now: '2026-08-27T01:00:00.000Z',
    })

    expect(selected.selected).toEqual([])
    expect(selected.synthetic.map((entry) => entry.id)).toEqual(['scenario-03'])
    expect(selected.task.scenarios[0]).toMatchObject({
      status: 'fail', status_reason: { code: 'PROVEN_ABSENCE', proving_unit: 'scenario-02' },
    })
    expect(JSON.parse(await readFile(join(runDir, 'scenarios/scenario-03/result.json'), 'utf8'))).toMatchObject({
      scenario_id: 'scenario-03',
      status: 'fail',
      failure_kind: 'product_assertion',
      status_reason: { code: 'PROVEN_ABSENCE', proving_unit: 'scenario-02', evidence: proof.evidence },
      errors: [{ code: 'UI_CONTROL_ABSENT', proving_unit: 'scenario-02', evidence: proof.evidence }],
    })
    expect(JSON.parse(await readFile(join(runDir, 'scenarios/scenario-03/meta.json'), 'utf8'))).toMatchObject({
      scenario_id: 'scenario-03', agent_name: 'orchestrator', synthetic: true, usage_path: null,
    })
    expect(existsSync(join(runDir, 'scenarios/scenario-03/usage.json'))).toBe(false)
  })

  it('drops Pause work from mixed units, carries one projection, and fills lanes past synthetic units', async () => {
    const mixed = {
      ...pauseOnly('scenario-16'),
      checks: [
        { check_id: 'pause', expected: 'Pause is absent' },
        { check_id: 'export', expected: 'Export to PDF succeeds' },
      ],
    }
    const regular = { id: 'scenario-17', title: 'Export', testable: true, steps: [{ action: 'Export to PDF' }] }
    const task = { scenarios: [pauseOnly('scenario-03'), pauseOnly('scenario-23'), mixed, regular].map((unit) => ({ ...unit, status: 'pending' })) }

    const result = await applyProvenAbsenceSelection({
      runDir, task, eligible: task.scenarios, registry, laneCount: 2,
      now: '2026-08-27T01:00:00.000Z',
    })

    expect(result.synthetic.map((entry) => entry.id)).toEqual(['scenario-03', 'scenario-23'])
    expect(result.selected.map((entry) => entry.id)).toEqual(['scenario-16', 'scenario-17'])
    expect(result.selected[0].checks).toEqual([{ check_id: 'export', expected: 'Export to PDF succeeds' }])
    expect(result.selected[0].proven_absence_projection).toMatchObject({
      schema_version: 1,
      dropped_checks: [{ check_id: 'pause' }],
      citation: proof,
    })
  })

  it('commits a synthetic retry as the next fenced generation after an earlier committed attempt', async () => {
    const unit = pauseOnly('scenario-retry')
    const priorResult = { scenario_id: unit.id, status: 'pass', observations: ['attempt 1'] }
    const containerDir = join(runDir, 'scenarios', unit.id)
    await mkdir(containerDir, { recursive: true })
    await writeFile(join(containerDir, 'result.json'), JSON.stringify(priorResult))
    await writeFile(join(containerDir, 'meta.json'), JSON.stringify({ scenario_id: unit.id, attempt: 1 }))
    await writeFile(join(runDir, 'events.jsonl'), [
      {
        kind: 'scenario_start', stage: 'execution', id: unit.id, scenario_id: unit.id,
        attempt: 1, timestamp: '2026-08-27T00:00:00.000Z',
      },
      {
        kind: 'scenario_end', stage: 'execution', id: unit.id, scenario_id: unit.id,
        attempt: 1, status: 'pass', timestamp: '2026-08-27T00:01:00.000Z',
        canonical_result_sha256: canonicalResultSha256(priorResult),
      },
    ].map(JSON.stringify).join('\n') + '\n')

    await applyProvenAbsenceSelection({
      runDir,
      task: { scenarios: [{ ...unit, status: 'pending' }] },
      eligible: [unit], registry, laneCount: 1, generationFor: () => 2,
      now: '2026-08-27T01:00:00.000Z',
    })

    const canonical = JSON.parse(await readFile(join(containerDir, 'result.json'), 'utf8'))
    const attempt = JSON.parse(await readFile(join(containerDir, 'attempts/2/result.json'), 'utf8'))
    const meta = JSON.parse(await readFile(join(containerDir, 'meta.json'), 'utf8'))
    const events = (await readFile(join(runDir, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(attempt).toEqual(canonical)
    expect(meta).toMatchObject({ attempt: 2, synthetic: true, usage_path: null })
    expect(events.at(-2)).toMatchObject({ kind: 'scenario_synthetic_start', scenario_id: unit.id, attempt: 2 })
    expect(events.at(-1)).toMatchObject({
      kind: 'scenario_synthetic_end', scenario_id: unit.id, attempt: 2, status: 'fail',
      canonical_result_sha256: canonicalResultSha256(canonical),
    })
  })

  it('accepts a synthetic retry after the latest terminal end restored digest-less manual compatibility', async () => {
    const unit = pauseOnly('scenario-manual-retry')
    const managedResult = { scenario_id: unit.id, status: 'pass', observations: ['managed'] }
    const manualResult = { scenario_id: unit.id, status: 'pass', observations: ['manual override'] }
    const containerDir = join(runDir, 'scenarios', unit.id)
    await mkdir(containerDir, { recursive: true })
    await writeFile(join(containerDir, 'result.json'), JSON.stringify(manualResult))
    await writeFile(join(containerDir, 'meta.json'), JSON.stringify({ scenario_id: unit.id, attempt: 2 }))
    await writeFile(join(runDir, 'events.jsonl'), [
      {
        kind: 'scenario_start', stage: 'execution', id: unit.id, scenario_id: unit.id,
        attempt: 1, timestamp: '2026-08-27T00:00:00.000Z',
      },
      {
        kind: 'scenario_end', stage: 'execution', id: unit.id, scenario_id: unit.id,
        attempt: 1, status: 'pass', timestamp: '2026-08-27T00:01:00.000Z',
        canonical_result_sha256: canonicalResultSha256(managedResult),
      },
      {
        kind: 'scenario_start', stage: 'execution', id: unit.id, scenario_id: unit.id,
        attempt: 2, timestamp: '2026-08-27T00:02:00.000Z',
      },
      {
        kind: 'scenario_end', stage: 'execution', id: unit.id, scenario_id: unit.id,
        attempt: 2, status: 'pass', timestamp: '2026-08-27T00:03:00.000Z',
      },
    ].map(JSON.stringify).join('\n') + '\n')

    await expect(applyProvenAbsenceSelection({
      runDir,
      task: { scenarios: [{ ...unit, status: 'pending' }] },
      eligible: [unit], registry, laneCount: 1, generationFor: () => 3,
      now: '2026-08-27T01:00:00.000Z',
    })).resolves.toMatchObject({ synthetic: [{ id: unit.id }] })

    const canonical = JSON.parse(await readFile(join(containerDir, 'result.json'), 'utf8'))
    expect(canonical.status_reason).toMatchObject({ code: 'PROVEN_ABSENCE' })
  })
})
