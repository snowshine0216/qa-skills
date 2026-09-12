import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { buildExecutionRequests } from '../../lib/scenario-execution/executionRequests.mjs'

const scenario = { id: 'scenario-01', title: 'Login', priority: 'P1', steps: [] }

const build = async (clearScreenshots) => {
  const root = await mkdtemp(join(tmpdir(), 'qbt-owner-'))
  const runDir = join(root, 'run')
  const sessionOwnerDir = join(root, 'checkout')
  return buildExecutionRequests({ run: { strategy_test_run_dir: '/strategy-run' } }, {
    runDir, sessionOwnerDir, selected: [scenario], generationFor: () => 1,
    parallel: false, envInfo: { url: 'https://example.test' }, invariantsDoc: [],
    clearScreenshots,
  })
}

describe('buildExecutionRequests screenshot staging cleanup', () => {
  it('is preparation-only: renders the exact owner route without destructive cleanup', async () => {
    const clearScreenshots = vi.fn(async () => ({ removed: 0, basenames: [] }))
    const { entries } = await build(clearScreenshots)
    expect(clearScreenshots).not.toHaveBeenCalled()
    expect(entries[0].prompt).toMatch(/\/checkout\/\.playwright-cli\/scenario-01\/001-login\.png/)
    expect(entries[0].sessionOwnerDir).toMatch(/\/checkout$/)
  })
})

describe('buildExecutionRequests — mixed proven-absence projection', () => {
  it('persists the sidecar, drops the Pause check, and injects exactly one proving citation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qbt-absence-request-'))
    const citation = {
      key: 'library.pause-consumption-controls', error_code: 'UI_CONTROL_ABSENT', proving_unit: 'scenario-02',
      evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
      recorded_at: '2026-08-27T00:00:00.000Z',
    }
    const mixed = {
      id: 'scenario-16', title: 'Pause and export in consumption mode', testable: true,
      checks: [{ check_id: 'export', expected: 'Export succeeds' }],
      proven_absence_projection: {
        schema_version: 1,
        dropped_checks: [{ field: 'checks', index: 0, check_id: 'pause', expected: 'Pause is absent' }],
        citation,
      },
    }

    const { entries } = await buildExecutionRequests({ run: { strategy_test_run_dir: '/strategy-run' } }, {
      runDir: join(root, 'run'), selected: [mixed], generationFor: () => 2,
      parallel: false, envInfo: { url: 'https://example.test' }, invariantsDoc: [],
    })
    const entry = entries[0]
    const stored = JSON.parse(await readFile(join(entry.scratchDir, 'proven_absence_projection.json'), 'utf8'))
    const dispatched = JSON.parse(await readFile(join(entry.scratchDir, 'dispatched_scenario.json'), 'utf8'))

    expect(stored).toEqual(mixed.proven_absence_projection)
    expect(dispatched).toEqual({ ...mixed, instance_requirement: 'saved_object' })
    expect(entry.prompt).toContain('`export`')
    expect(entry.prompt).not.toContain('`pause`')
    expect(entry.prompt.match(/scenarios\/scenario-02\/result\.json/g)).toHaveLength(1)
    expect(entry.prompt).toMatch(/already proved.*Pause.*absent/i)
  })
})

describe('buildExecutionRequests — retained-live lane affinity', () => {
  it('pins a retained-live consumer to the producer account instead of round-robin lane 1', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qbt-affinity-request-'))
    const consumption = {
      id: 's11-consumption',
      title: 'Consumption keeps the live filter',
      instance_requirement: 'retained_live_instance',
      producer_account_username: 'ai-admin-2',
    }
    const authoring = { id: 's12-authoring', title: 'Authoring has no affinity' }
    const laneSessions = ['qa-aff-w1', 'qa-aff-w2']

    const { entries } = await buildExecutionRequests({ run: { strategy_test_run_dir: '/strategy-run' } }, {
      runDir: join(root, 'run'), selected: [consumption, authoring], generationFor: () => 1,
      parallel: true, laneSessions,
      laneAccounts: [
        { lane: 1, username: 'ai-admin-1' },
        { lane: 2, username: 'ai-admin-2' },
      ],
      envInfo: { url: 'https://example.test' }, invariantsDoc: [],
    })

    const consumptionEntry = entries.find((entry) => entry.scenario.id === 's11-consumption')
    expect(consumptionEntry.laneSession).toBe('qa-aff-w2')
    expect(entries.find((entry) => entry.scenario.id === 's12-authoring').laneSession).not.toBe('qa-aff-w2')
  })

  it('projects producer_account_username from artifact_ready when the unit is not pre-set', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qbt-affinity-project-'))
    const consumption = {
      id: 's11-consumption',
      title: 'Consumption keeps the live filter',
    }
    const authoring = { id: 's12-authoring', title: 'Authoring has no affinity' }
    const { entries } = await buildExecutionRequests({ run: { strategy_test_run_dir: '/strategy-run' } }, {
      runDir: join(root, 'run'), selected: [consumption, authoring], generationFor: () => 1,
      parallel: true, laneSessions: ['qa-aff-w1', 'qa-aff-w2'],
      laneAccounts: [
        { lane: 1, username: 'ai-admin-1' },
        { lane: 2, username: 'ai-admin-2' },
      ],
      coverageManifest: {
        execution_units: [
          { id: 's11-authoring', mode: 'authoring' },
          { id: 's11-consumption', mode: 'consumption', instance_requirement: 'retained_live_instance' },
          { id: 's12-authoring', mode: 'authoring' },
        ],
        dependencies: [{ from: 's11-authoring', to: 's11-consumption', type: 'requires_artifact' }],
        checks: [],
      },
      events: [{
        kind: 'artifact_ready',
        unit_id: 's11-authoring',
        producer_identity: { accountUsername: 'ai-admin-2', requirement: 'retained_live_instance' },
      }],
      envInfo: { url: 'https://example.test' }, invariantsDoc: [],
    })

    const consumptionEntry = entries.find((entry) => entry.scenario.id === 's11-consumption')
    expect(consumptionEntry.laneSession).toBe('qa-aff-w2')
    expect(consumptionEntry.scenario.producer_account_username).toBe('ai-admin-2')
    expect(consumptionEntry.scenario.instance_requirement).toBe('retained_live_instance')
    expect(entries.find((entry) => entry.scenario.id === 's12-authoring').laneSession).not.toBe('qa-aff-w2')
  })

  it('does not pin a saved_object consumer even when a producer identity is present', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qbt-affinity-saved-'))
    const consumption = { id: 's01-consumption', title: 'Open the saved report' }
    const { entries } = await buildExecutionRequests({ run: { strategy_test_run_dir: '/strategy-run' } }, {
      runDir: join(root, 'run'), selected: [consumption], generationFor: () => 1,
      parallel: true, laneSessions: ['qa-aff-w1', 'qa-aff-w2'],
      laneAccounts: [
        { lane: 1, username: 'ai-admin-1' },
        { lane: 2, username: 'ai-admin-2' },
      ],
      coverageManifest: {
        execution_units: [{ id: 's01-consumption', mode: 'consumption' }],
        dependencies: [{ from: 's01-authoring', to: 's01-consumption', type: 'requires_artifact' }],
        checks: [],
      },
      events: [{
        kind: 'artifact_ready',
        unit_id: 's01-authoring',
        producer_identity: { accountUsername: 'ai-admin-2', requirement: 'saved_object' },
      }],
      envInfo: { url: 'https://example.test' }, invariantsDoc: [],
    })

    expect(entries[0].laneSession).toBe('qa-aff-w1')
    expect(entries[0].scenario.producer_account_username).toBeUndefined()
  })
})
