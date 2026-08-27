import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildAttemptCounter } from '../../lib/object-provisioning/objectPendingSelection.mjs'
import { runObjectCreation } from '../../lib/object-provisioning/objectCreationStage.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { planObjectDispatch } from '../../lib/object-provisioning/objectDispatchPlan.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('Stage 5 kind-aware attempt identity', () => {
  it('a standalone start does not consume the same-name strategy generation', () => {
    const { generationFor } = buildAttemptCounter([{
      kind: 'object_start', stage: 'object_creation', unit_kind: 'standalone_file',
      id: 'shared', object_name: 'shared', attempt: 1,
    }])

    expect(generationFor('shared', 'standalone_file')).toBe(2)
    expect(generationFor('shared', 'strategy_object')).toBe(1)
  })

  it('a standalone terminal coordinate cannot free the same-name active strategy object', () => {
    const plan = planObjectDispatch({
      pending: [
        { id: 'shared', kind: 'standalone_file', attempt: 2 },
        { id: 'shared', kind: 'strategy_object', attempt: 1 },
      ],
      createdIds: [], activeIds: ['strategy_object::shared'],
      activeSessions: { 'strategy_object::shared': 'qa-R-o1' },
      priorSessions: {}, laneLimit: 2, matrixActive: false,
    })

    expect(plan.launches).toEqual([])
    expect(plan.blocked).toEqual(expect.arrayContaining([
      expect.objectContaining({ reason: 'SERIAL_RETRY_ACTIVE' }),
    ]))
  })

  it('run-stage emits same-name standalone and strategy attempts independently at generation 1', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qk-'))
    dirs.push(runDir)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), '{}')
    const task = defaultTask('R-kind', '/plan.md', null, {})
    task.stages.object_creation.status = 'in_progress'
    const run = defaultRun('R-kind')
    run.strategy_test_run_dir = seedStrategyTestRun(join(runDir, '.strategy'), { runId: 'R-kind' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
    await installObjectsManifest(runDir, {
      standalone_files: [{ name: 'shared', target_path: 'test-data/shared', status: 'pending' }],
      strategy_objects: [{ name: 'shared', object_type: 'report', creation_steps: 'build',
        scenarios: ['s1'], status: 'pending', env_info: {} }],
    }, { expectedFormat: 'missing' })
    let manifestPath
    try {
      await runObjectCreation({
        task, run, taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'),
      }, {
        runDir, authenticateObjectSessions: async () => [],
        clearStagedScreenshots: async () => ({ removed: 0, basenames: [] }),
      })
    } catch (error) {
      if (error?.type !== 'SpawnSignal') throw error
      manifestPath = error.manifestPath
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    expect(manifest.requests.map((request) => ({
      agent: dispatchOf(request).agentName, generation: request.generation,
    }))).toEqual([
      { agent: 'qa-standalone-file-creator', generation: 1 },
      { agent: 'qa-object-creator', generation: 1 },
    ])
  })
})
