/**
 * Characterization tests for the ORDER of the guards inside
 * object-provisioning/dependencyClassificationStage.mjs's runDependencyClassification.
 *
 * Written BEFORE that function was decomposed and confirmed green against the
 * pre-decomposition code, so it is evidence about behavior rather than a description
 * of the post-split shape. Every fact below was previously implied only by the layout
 * of a 125-line function; none of them had a test.
 *
 * The facts pinned here:
 *   O1  the agent_complete event is appended BEFORE the seed-preservation verdict, so a
 *       run whose subagent dropped seed entries still records agent_complete and then
 *       re-dispatches
 *   O2  the spawn count is read from disk ONCE on entry, before this invocation appends
 *       anything: agent_complete carries the prior count, the new spawn carries count + 1
 *   O3  a seed-drop resume records ONLY the seed-drop entry: the manifest is present on
 *       that path, so the "output missing" prose would be false (it used to be written too,
 *       until the 2026-07-30 #453 decision early-returned the fall-through)
 *   O4  staged classifier output is promoted BEFORE the objects manifest is read, so a
 *       resume that has only the staging file completes instead of re-dispatching
 *   O5  the retry cap is `>=`: MAX_SPAWN_ATTEMPTS prior spawns and no output is a hard
 *       failure that appends no further spawn event
 *   O6  at the cap, the seed-drop throw pre-empts the "output missing" throw — the operator
 *       is told the seed was dropped, not that the file is absent
 *
 * These are subprocess tests (spawnResilient through runStage.mjs) for the same reason the
 * sibling suite is: vi.mock does not cross a process boundary. DEBUG_MODE=true is set
 * where debug.md is asserted — debugAppend is a no-op without it, and it writes debug.md
 * (not debug_log.md).
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { classifierStagingOutputPath } from '../../lib/object-provisioning/classifierPromotion.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const NODE = process.execPath

const SEED_ENTRY = { name: 'SeedReport', object_type: 'report', source: 'seed', created: false }

function setupRunDir({ stageStatus = 'in_progress' } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'dep-class-order-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })

  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
    '# QA Plan\n- Core\n  - Basic\n    - Scenario A <P1>\n      - Do step\n        - Verify result\n')
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://test.example.com/Library/', user: 'mstr1', project: 'Tutorial',
  }))

  const task = {
    run_id: 'TEST-ORD', qa_plan_path: join(runDir, 'context', 'qa_plan_input.md'),
    env_url: 'https://test.example.com/Library/', user: 'mstr1',
    status: 'in_progress', flags: { headless: true },
    stages: {
      init: { status: 'completed', started_at: '2026-01-01T00:00:00Z', completed_at: '2026-01-01T00:00:01Z' },
      dependency_classification: { status: stageStatus, started_at: '2026-01-01T00:00:02Z', completed_at: null },
      test_plan: { status: 'pending', started_at: null, completed_at: null },
      review: { status: 'pending', started_at: null, completed_at: null },
      object_creation: { status: 'pending', started_at: null, completed_at: null },
      execution: { status: 'pending', started_at: null, completed_at: null },
      learning: { status: 'pending', started_at: null, completed_at: null },
    },
    review_iteration: 0, scenarios: [],
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'TEST-ORD', started_at: '2026-01-01T00:00:00Z',
    strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'TEST-ORD' }),
  }))
  return runDir
}

function seedSpawnEvents(runDir, count) {
  for (let i = 1; i <= count; i++) {
    appendFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'spawn', stage: 'dependency_classification', attempt: i,
      subagent: 'qa-dep-classifier', id: `dependency_classification::qa-dep-classifier::${i}`,
      timestamp: '2026-01-01T00:00:00Z',
    }) + '\n')
  }
}

/** Writes the normalized seed plus a staged classifier output that DROPPED it. */
function writeSeedDropScenario(runDir) {
  writeFileSync(join(runDir, 'objects_to_create.seed.normalized.json'),
    JSON.stringify({ strategy_objects: [SEED_ENTRY], standalone_files: [] }))
  const stagingPath = classifierStagingOutputPath(runDir)
  mkdirSync(dirname(stagingPath), { recursive: true })
  writeFileSync(stagingPath, JSON.stringify({ strategy_objects: [], standalone_files: [] }))
}

function runStage(runDir, { debug = false } = {}) {
  return spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
    env: { ...process.env, RUN_ID: 'TEST-ORD', ...(debug ? { DEBUG_MODE: 'true' } : {}) },
    timeout: 20000,
  })
}

const readEvents = (runDir) =>
  readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

describe('runDependencyClassification — guard order (characterization)', () => {
  it('O1: a dropped-seed resume still records agent_complete, then re-dispatches', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      seedSpawnEvents(runDir, 1)
      writeSeedDropScenario(runDir)

      const result = runStage(runDir)
      expect(result.status).toBe(0)
      expect(result.stdout?.toString() || '').toMatch(/SPAWN_MANIFEST:/)

      // agent_complete was appended before the seed verdict was known, so it is present
      // even though that verdict then sent the stage back around.
      const events = readEvents(runDir)
      expect(events.some((e) => e.kind === 'agent_complete' && e.stage === 'dependency_classification')).toBe(true)
      expect(events.filter((e) => e.kind === 'spawn' && e.stage === 'dependency_classification')).toHaveLength(2)

      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.dependency_classification.status).toBe('in_progress')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('O2: the spawn count is read once on entry — agent_complete carries N, the new spawn N+1', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      seedSpawnEvents(runDir, 2)
      writeSeedDropScenario(runDir)

      expect(runStage(runDir).status).toBe(0)

      const events = readEvents(runDir)
      const complete = events.find((e) => e.kind === 'agent_complete' && e.stage === 'dependency_classification')
      expect(complete.attempt).toBe(2)
      const spawns = events.filter((e) => e.kind === 'spawn' && e.stage === 'dependency_classification')
      expect(spawns.map((e) => e.attempt)).toEqual([1, 2, 3])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('O3: a dropped-seed resume reports ONLY the seed drop, never "output missing"', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      seedSpawnEvents(runDir, 1)
      writeSeedDropScenario(runDir)

      expect(runStage(runDir, { debug: true }).status).toBe(0)

      const debugMd = readFileSync(join(runDir, 'debug.md'), 'utf8')
      expect(debugMd).toContain('dropped from strategy_objects')
      // The manifest IS present on this path — the branch is reachable only from inside
      // `if (output)`, and readObjectsManifest returns non-null only when one of the two
      // artifacts is really on disk. So the missing-output prose was false, and in the
      // canonical layout objects_to_create is a DIRECTORY, so even the filename was wrong.
      // Below the cap the seed-drop outcome does not throw, so control used to fall out of
      // the `if (output)` block into the missing-output report and write a second, false
      // entry. Early-returning makes this path agree with the at-cap path, which O6 already
      // asserts never says 'Missing: objects_to_create.json'.
      // Decision: docs/decisions/2026-07-30-six-open-product-questions.md (#453).
      expect(debugMd).not.toContain('output missing after spawn attempt')
      expect(debugMd).not.toContain('Missing: objects_to_create.json')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('O4: staged output is promoted before the manifest is read, so the resume completes', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      seedSpawnEvents(runDir, 1)
      const stagingPath = classifierStagingOutputPath(runDir)
      mkdirSync(dirname(stagingPath), { recursive: true })
      writeFileSync(stagingPath, JSON.stringify({
        strategy_objects: [], standalone_files: [{ name: 'd.csv', target_path: 'test-data/d.csv', created: false }],
      }))

      const result = runStage(runDir)
      expect(result.status).toBe(0)
      expect(result.stdout?.toString() || '').not.toMatch(/SPAWN_MANIFEST:/)

      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.dependency_classification.status).toBe('completed')
      expect(existsSync(stagingPath)).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('O5: the retry cap is >=, and the failing run appends no further spawn event', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      seedSpawnEvents(runDir, 3)

      const result = runStage(runDir)
      expect(result.status).not.toBe(0)
      expect(result.stderr?.toString() || '')
        .toContain('dependency_classification stage failed after 3 spawn attempts')
      expect(readEvents(runDir).filter((e) => e.kind === 'spawn' && e.stage === 'dependency_classification'))
        .toHaveLength(3)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('O6: at the cap the dropped-seed throw pre-empts the missing-output throw', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      seedSpawnEvents(runDir, 3)
      writeSeedDropScenario(runDir)

      const result = runStage(runDir)
      expect(result.status).not.toBe(0)
      const stderr = result.stderr?.toString() || ''
      expect(stderr).toContain('after 3 spawn attempts')
      expect(stderr).toContain('dropped from strategy_objects')
      expect(stderr).not.toContain('Missing: objects_to_create.json')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
