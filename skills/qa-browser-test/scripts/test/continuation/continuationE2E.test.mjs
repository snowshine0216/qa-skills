import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readJson } from '../../../../../lib/json-io.mjs'
import { updateObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { readObjectsManifest } from '../../lib/object-provisioning/objectsManifest.mjs'
import { STAGE_ORDER, loadState, saveState } from '../../lib/run-context/workflowState.mjs'
import { REOPENED_STAGES } from '../../lib/run-context/continuationState.mjs'
import { STAGE_HANDLERS } from '../../lib/pipeline/stageDispatch.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { runContinueCli } from '../../lib/continuation/continuationCli.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { stageAttemptFrom } from '../../lib/trace/stageAttempt.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import {
  CLONE,
  ENVS,
  FEATURE,
  UNIT_01,
  UNIT_02,
  advertiseCloneCoverage,
  copyS3Evidence,
  injectBegin,
  seedCompletedV2Run,
  shaMap,
} from './helpers/seedCompletedV2Run.mjs'

const SETUP_STEP_LINE_RE = /(\*\*Setup:\*\*\n)1\. \[ \] .*/
const SESSION_OPTS = {
  authenticateObjectSessions: async () => [],
  closeObjectSessions: async () => [],
  closeObjectSessionBeforeRetry: async () => ({ ok: true, gone: true }),
  spawnFinalize: () => ({ status: 0 }),
}

function spawnManifest(error) {
  return JSON.parse(readFileSync(error.manifestPath, 'utf8'))
}

function executionUnitIds(manifest) {
  return (manifest.requests ?? []).map((req) => req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID)
}

function objectNames(manifest) {
  const pending = (manifest.pending_strategy_objects ?? []).map((entry) => entry.name)
  if (pending.length > 0) return pending
  return (manifest.requests ?? []).map((req) => req.dispatch?.args?.label).filter(Boolean)
}

function fillPlannerWave(manifest) {
  for (const request of manifest.requests ?? []) {
    const output = request.dispatch.args.output_file
    const blocks = extractUnitBlocks(readFileSync(output, 'utf8'))
    const updated = blocks.map((block) => block.text.replace(
      SETUP_STEP_LINE_RE, `$11. [ ] Fill ${block.id}`,
    )).join('\n')
    writeFileSync(output, updated)
  }
}

function stripProgressUsageSidecars(runDir) {
  const shardsDir = join(runDir, 'test_progress', 'shards')
  if (!existsSync(shardsDir)) return
  for (const name of readdirSync(shardsDir)) {
    if (name.endsWith('.usage.json')) rmSync(join(shardsDir, name))
  }
}

function writePassResult(runDir, unitId) {
  const dir = join(runDir, 'scenarios', unitId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify({
    scenario_id: unitId, status: 'pass', steps_total: 1, steps_pass: 1,
    observations: [], lessons: [],
  }))
}

async function markCloneCreated(runDir) {
  await updateObjectsManifest(runDir, (aggregate) => ({
    ...aggregate,
    strategy_objects: (aggregate.strategy_objects ?? []).map((entry) => (
      entry.name === CLONE
        ? { ...entry, status: 'created', created: true, object_id: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' }
        : entry
    )),
  }))
}

function withCompleted(task, keys) {
  return {
    ...task,
    stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [
      key,
      keys.includes(key)
        ? { ...stage, status: 'completed', started_at: stage.started_at ?? '2026-09-16T00:00:00.000Z', completed_at: '2026-09-16T00:00:00.000Z' }
        : stage,
    ])),
  }
}

function unitBlockMap(progressRoot) {
  const shardsDir = join(progressRoot, 'shards')
  if (!existsSync(shardsDir)) return {}
  return Object.fromEntries(readdirSync(shardsDir).filter((name) => name.endsWith('.md')).flatMap((name) => (
    extractUnitBlocks(readFileSync(join(shardsDir, name), 'utf8')).map((block) => [block.id, block.text])
  )))
}

function progressTreeWithoutShards(root) {
  return Object.fromEntries(Object.entries(shaMap(root)).filter(([rel]) => !rel.startsWith('shards/')))
}

function assertUnchanged(before, after) {
  for (const [rel, hash] of Object.entries(before)) {
    expect(after[rel], rel).toBe(hash)
  }
}

function lifecycle(events, stage) {
  return events.filter((event) => event.stage === stage && (event.kind === 'start' || event.kind === 'end'))
}

const EVIDENCE_FILES = ['execution_scope.json', 'run.json', 'test_objects_manifest.md']

function assertEvidenceCopied(dest) {
  for (const name of EVIDENCE_FILES) {
    const path = join(dest, name)
    expect(existsSync(path), name).toBe(true)
    expect(readFileSync(path, 'utf8').length).toBeGreaterThan(0)
  }
}

function publishS3Evidence(runDir, tmpRoot, parentDest) {
  if (parentDest) {
    copyS3Evidence(runDir)
    assertEvidenceCopied(parentDest)
    return
  }
  const evidenceDir = mkdtempSync(join(tmpRoot, 'evidence-'))
  process.env.QBT_S3_EVIDENCE_DIR = evidenceDir
  copyS3Evidence(runDir)
  assertEvidenceCopied(evidenceDir)
  delete process.env.QBT_S3_EVIDENCE_DIR
  copyS3Evidence(runDir)
}

describe('continuation E2E', () => {
  let tmpRoot
  let parentEvidenceDir
  const previousEnvs = process.env.QA_BROWSER_ENVS_JSON
  const previousUser = process.env.QA_LIBRARY_DEFAULT_USER
  const previousPass = process.env.QA_LIBRARY_DEFAULT_PASS
  const previousExit = process.exitCode
  const previousEvidence = process.env.QBT_S3_EVIDENCE_DIR
  const previousUsageAgg = process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE

  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'qbt-s34-e2e-'))
    parentEvidenceDir = process.env.QBT_S3_EVIDENCE_DIR
    process.exitCode = undefined
    process.env.QA_BROWSER_ENVS_JSON = JSON.stringify(ENVS)
    process.env.QA_LIBRARY_DEFAULT_USER = 'qa'
    process.env.QA_LIBRARY_DEFAULT_PASS = 'secret'
    process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE = '1'
  })

  afterEach(() => {
    rmSync(tmpRoot, { recursive: true, force: true })
    process.exitCode = previousExit
    if (previousEnvs === undefined) delete process.env.QA_BROWSER_ENVS_JSON
    else process.env.QA_BROWSER_ENVS_JSON = previousEnvs
    if (previousUser === undefined) delete process.env.QA_LIBRARY_DEFAULT_USER
    else process.env.QA_LIBRARY_DEFAULT_USER = previousUser
    if (previousPass === undefined) delete process.env.QA_LIBRARY_DEFAULT_PASS
    else process.env.QA_LIBRARY_DEFAULT_PASS = previousPass
    if (previousEvidence === undefined) delete process.env.QBT_S3_EVIDENCE_DIR
    else process.env.QBT_S3_EVIDENCE_DIR = previousEvidence
    if (previousUsageAgg === undefined) delete process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE
    else process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE = previousUsageAgg
  })

  async function load(runDir) {
    return loadState(runDir, { runId: FEATURE, qaPlanPath: '', envs: ENVS, flags: {} })
  }

  async function invoke(runDir, stage) {
    const state = await load(runDir)
    try {
      const result = await STAGE_HANDLERS[stage](state, { runDir, ...SESSION_OPTS })
      await saveState(result)
      return { state: result }
    } catch (error) {
      if (!isSpawnSignal(error)) throw error
      return { spawn: error }
    }
  }

  async function settle(runDir, stage, onSpawn) {
    for (let round = 0; round < 8; round += 1) {
      const result = await invoke(runDir, stage)
      if (!result.spawn) return result.state
      await onSpawn(result.spawn, stage)
    }
    throw new Error(`${stage} did not settle`)
  }

  it('a completed v2 run continued with a second scenario keeps segment-1 results byte-identical, dispatches only the new unit, provisions only the undeferred clone and regenerates both reports over the union', async () => {
    const featureRoot = join(tmpRoot, 'output', 'qa-browser-test', FEATURE)
    const seeded = await seedCompletedV2Run(featureRoot)
    const { runDir, runsDir, originalDir } = seeded
    expect(await readJson(join(runDir, 'context', 'environment.json')))
      .not.toHaveProperty('library_execution_policy')

    const manifestState = await settle(runDir, 'test_objects_manifest', async () => {
      throw new Error('test_objects_manifest must not spawn')
    })
    const stored = await readObjectsManifest(runDir)
    const clone = stored.strategy_objects.find((entry) => entry.name === CLONE)
    expect(clone.status).toBe('out_of_scope')
    expect(clone.status_reason).toMatchObject({ code: 'EXECUTION_SCOPE_DEFERRED' })
    expect(clone.clone_owner.scenario_id).toBe('scenario-02')
    const objectsMd = JSON.parse(readFileSync(join(runDir, 'test_objects_manifest.json'), 'utf8'))
    expect(objectsMd.rows.find((row) => row.alias === CLONE).scope).toBe('deferred')
    expect(manifestState.task.stages.test_objects_manifest.deferred).toBe(1)
    await advertiseCloneCoverage(runDir)

    await settle(runDir, 'test_plan', async (error) => {
      fillPlannerWave(spawnManifest(error))
    })
    stripProgressUsageSidecars(runDir)
    const planned = await load(runDir)
    await saveState({ ...planned, task: withCompleted(planned.task, ['review', 'user_plan_approval']) })

    await settle(runDir, 'object_creation', async (error) => {
      throw new Error(`segment-1 object_creation must not dispatch: ${error.manifestPath}`)
    })
    await settle(runDir, 'execution', async (error) => {
      expect(executionUnitIds(spawnManifest(error))).toEqual([UNIT_01])
      writePassResult(runDir, UNIT_01)
    })
    await settle(runDir, 'knowledge_save', async () => {
      throw new Error('segment-1 knowledge_save must not spawn')
    })
    let segment1Prompt = ''
    await settle(runDir, 'final_report', async (error) => {
      segment1Prompt = spawnManifest(error).requests[0].dispatch.args.task
      writeFileSync(join(runDir, 'final_report.md'), '# Segment 1 final report\n')
    })
    expect(segment1Prompt).not.toContain('Scope segments:')
    writeFileSync(join(runDir, 'reverification_report.md'), '# Segment 1 reverification\n')

    const firstStamp = (await readJson(join(runDir, 'run.json'))).finalized_at
    expect(typeof firstStamp).toBe('string')
    const beforeScenarios = shaMap(join(runDir, 'scenarios'))
    const beforeProgressMeta = progressTreeWithoutShards(join(runDir, 'test_progress'))
    const beforeUnit01 = unitBlockMap(join(runDir, 'test_progress'))[UNIT_01]
    const beforeOriginal = shaMap(originalDir)
    const segment1Final = readFileSync(join(runDir, 'final_report.md'), 'utf8')
    const segment1Repro = readFileSync(join(runDir, 'reverification_report.md'), 'utf8')

    await runContinueCli({
      runDir, scenarioFilter: UNIT_02, beginStrategyTestRun: injectBegin,
    })
    expect(process.exitCode ?? 0).toBe(0)

    let finalPrompt = ''
    for (const stage of STAGE_ORDER) {
      await settle(runDir, stage, async (error, name) => {
        const manifest = spawnManifest(error)
        if (name === 'object_creation') {
          expect(objectNames(manifest)).toEqual([CLONE])
          await markCloneCreated(runDir)
          return
        }
        if (name === 'execution') {
          expect(executionUnitIds(manifest)).toEqual([UNIT_02])
          writePassResult(runDir, UNIT_02)
          return
        }
        if (name === 'final_report') {
          finalPrompt = manifest.requests[0].dispatch.args.task
          writeFileSync(join(runDir, 'final_report.md'), `${finalPrompt.slice(0, 80)}\n# Segment 2 final report\n`)
          return
        }
        throw new Error(`unexpected spawn from ${name}: ${error.manifestPath}`)
      })
    }
    writeFileSync(join(runDir, 'reverification_report.md'), '# Segment 2 reverification\n')

    expect(readdirSync(runsDir)).toEqual(['run-1'])
    const scope = await readJson(join(runDir, 'execution_scope.json'))
    expect(scope.segments).toHaveLength(2)
    expect(scope.selected_ids).toEqual(expect.arrayContaining([UNIT_01, UNIT_02]))
    expect(scope.selected_ids).toHaveLength(2)

    const run = await readJson(join(runDir, 'run.json'))
    expect(typeof run.finalized_at).toBe('string')
    expect(run.continuations[0].superseded_finalized_at).toBe(firstStamp)
    expect(run.strategy_test_run_dir.endsWith(join('strategy-test', 'segment-02', FEATURE))).toBe(true)

    const archive = join(runDir, 'continuation', 'segment-01')
    expect(readFileSync(join(archive, 'final_report.md'), 'utf8')).toBe(segment1Final)
    expect(readFileSync(join(archive, 'reverification_report.md'), 'utf8')).toBe(segment1Repro)
    expect(readFileSync(join(runDir, 'final_report.md'), 'utf8').length).toBeGreaterThan(0)
    expect(readFileSync(join(runDir, 'reverification_report.md'), 'utf8').length).toBeGreaterThan(0)
    expect(finalPrompt).toContain('Scope segments: 2')
    expect(finalPrompt).toContain(UNIT_01)
    expect(finalPrompt).toContain(UNIT_02)

    assertUnchanged(beforeScenarios, shaMap(join(runDir, 'scenarios')))
    assertUnchanged(beforeProgressMeta, progressTreeWithoutShards(join(runDir, 'test_progress')))
    expect(unitBlockMap(join(runDir, 'test_progress'))[UNIT_01]).toBe(beforeUnit01)
    expect(shaMap(originalDir)).toEqual(beforeOriginal)

    const events = await readEvents(runDir)
    for (const stage of REOPENED_STAGES) {
      expect(lifecycle(events, stage).filter((event) => event.attempt === 2 && event.kind === 'start')).toHaveLength(1)
      expect(lifecycle(events, stage).filter((event) => event.attempt === 2 && event.kind === 'end')).toHaveLength(1)
      expect(lifecycle(events, stage).filter((event) => event.attempt === 3)).toHaveLength(0)
    }
    expect(stageAttemptFrom(events, 'execution')).toBe(2)
    expect(stageAttemptFrom(events, 'init')).toBe(1)

    const task = await readJson(join(runDir, 'task.json'))
    expect(task.stages.knowledge_save.status).toBe('completed')
    expect(task.stages.execution.status).toBe('completed')
    expect(task.stages.object_creation.status).toBe('completed')

    publishS3Evidence(runDir, tmpRoot, parentEvidenceDir)
  }, 120000)
})
