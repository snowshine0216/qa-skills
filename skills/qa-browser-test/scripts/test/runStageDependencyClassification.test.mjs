/**
 * Integration tests for the dependency_classification stage, driven through runStage.mjs
 * (still the CLI entrypoint) and implemented in
 * object-provisioning/dependencyClassificationStage.mjs.
 *
 * Stage 3 is now an LLM subagent spawn (qa-dep-classifier). It emits a
 * SPAWN_MANIFEST and saves state. On resume, if objects_to_create.json exists,
 * it marks the stage completed.
 *
 * Tests cover:
 *   TC-int-1: first run → emits SPAWN_MANIFEST (pointing at the staged output path)
 *   TC-int-2: resume with staged classifier output present → promotes it and marks completed
 *   TC-int-3: resume without staged classifier output (1 attempt) → re-emits SPAWN_MANIFEST
 *   TC-int-4: resume without staged classifier output (3 attempts) → throws error
 *   TC-int-5: test_plan resume marks completed when test_progress.md exists
 *
 * Isolation strategy:
 *   - Each test uses mkdtempSync temp dir (cleaned up in finally blocks)
 *   - Tests drive runStage.mjs via spawnResilient(subprocess tests)
 *   - vi.mock is NOT used — mocks do not cross process boundaries
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { classifierStagingOutputPath } from '../lib/object-provisioning/classifierPromotion.mjs'
import { seedStrategyTestRun } from './helpers/strategyTestRun.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const NODE = process.execPath

// Helper: set up a runDir with init completed, dep_class pending
function setupRunDir(qaPlanContent = '# QA Plan\n- Core\n  - Basic\n    - Scenario A <P1>\n      - Do step\n        - Verify result\n') {
  const runDir = mkdtempSync(join(tmpdir(), 'dep-class-test-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })

  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), qaPlanContent)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://test.example.com/Library/',
    user: 'mstr1',
    project: 'Tutorial',
  }))

  const task = {
    run_id: 'TEST-001',
    qa_plan_path: join(runDir, 'context', 'qa_plan_input.md'),
    env_url: 'https://test.example.com/Library/',
    user: 'mstr1',
    status: 'in_progress',
    flags: { headless: true },
    stages: {
      init: { status: 'completed', started_at: '2026-01-01T00:00:00Z', completed_at: '2026-01-01T00:00:01Z' },
      dependency_classification: { status: 'pending', started_at: null, completed_at: null },
      test_plan: { status: 'pending', started_at: null, completed_at: null },
      review: { status: 'pending', started_at: null, completed_at: null },
      object_creation: { status: 'pending', started_at: null, completed_at: null },
      execution: { status: 'pending', started_at: null, completed_at: null },
      learning: { status: 'pending', started_at: null, completed_at: null },
    },
    review_iteration: 0,
    scenarios: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

  const run = {
    run_id: 'TEST-001',
    started_at: '2026-01-01T00:00:00Z',
    strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'TEST-001' }),
  }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

  return runDir
}

// Helper: seed events.jsonl with N dep_classification spawn events (for retry tests)
function seedSpawnEvents(runDir, count) {
  for (let i = 1; i <= count; i++) {
    const evt = { kind: 'spawn', stage: 'dependency_classification', attempt: i, subagent: 'qa-dep-classifier', id: `dependency_classification::qa-dep-classifier::${i}`, timestamp: '2026-01-01T00:00:00Z' }
    appendFileSync(join(runDir, 'events.jsonl'), JSON.stringify(evt) + '\n')
  }
}

describe('runStage — dependency_classification (LLM subagent spawn)', () => {
  it('TC-int-1: first run emits SPAWN_MANIFEST for qa-dep-classifier', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)

      // Should emit SPAWN_MANIFEST
      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/SPAWN_MANIFEST:/)

      // spawn_manifest_dep_classifier.json should exist
      expect(existsSync(join(runDir, 'spawn_manifest_dep_classifier.json'))).toBe(true)

      // Manifest should reference qa-dep-classifier
      const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_dep_classifier.json'), 'utf8'))
      expect(manifest.requests[0].dispatch.agentName).toBe('qa-dep-classifier')

      // Task 8: the manifest points at the staging path (never the legacy root path), and
      // the pipeline pre-creates the staging directory so the prompt's "the directory
      // already exists" instruction holds.
      expect(manifest.requests[0].dispatch.args.output_file).toBe(classifierStagingOutputPath(runDir))
      expect(existsSync(dirname(classifierStagingOutputPath(runDir)))).toBe(true)

      // task.json should have stage in_progress
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.dependency_classification.status).toBe('in_progress')

      // events.jsonl should have a spawn event for dependency_classification
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      const spawnEvt = events.find(e => e.kind === 'spawn' && e.stage === 'dependency_classification')
      expect(spawnEvt).toBeTruthy()
      expect(spawnEvt.subagent).toBe('qa-dep-classifier')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-2: resume with staged classifier output promotes it and marks stage completed', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      // Simulate first spawn having run: stage is in_progress, 1 spawn event in events.jsonl
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      task.stages.dependency_classification = { status: 'in_progress', started_at: '2026-01-01T00:00:02Z', completed_at: null }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      seedSpawnEvents(runDir, 1)

      // Write the classifier's staged output (Task 8 — simulates the real subagent, which
      // now writes to the staging path, never directly to objects_to_create.json).
      const objectsToCreate = {
        standalone_files: [{ name: 'test_data.csv', target_path: 'test-data/test_data.csv', created: false }],
        strategy_objects: [],
      }
      const stagingPath = classifierStagingOutputPath(runDir)
      mkdirSync(dirname(stagingPath), { recursive: true })
      writeFileSync(stagingPath, JSON.stringify(objectsToCreate))

      // Resume
      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)

      // Stage should be completed
      const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(updatedTask.stages.dependency_classification.status).toBe('completed')

      // The staged output was promoted into the canonical store and cleaned up —
      // never left behind, and never written back out as a legacy root monolith.
      expect(existsSync(stagingPath)).toBe(false)
      expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false)
      expect(existsSync(join(runDir, 'objects_to_create'))).toBe(true)

      // No new SPAWN_MANIFEST emitted
      const stdout = result.stdout?.toString() || ''
      expect(stdout).not.toMatch(/SPAWN_MANIFEST:/)

      // Phase 4c (B2 / item 3): agent_complete pairs with the spawn event recorded at
      // dispatch (attempt 1) so cost-tracker can report qa-dep-classifier's real active
      // window separately from this stage's resume-to-resume wall clock.
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      const completeEvt = events.find(e => e.kind === 'agent_complete' && e.stage === 'dependency_classification')
      expect(completeEvt).toBeTruthy()
      expect(completeEvt.attempt).toBe(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-3: resume without objects_to_create.json (1 attempt) re-emits SPAWN_MANIFEST', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      // Simulate first spawn: stage in_progress, 1 spawn event in events.jsonl
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      task.stages.dependency_classification = { status: 'in_progress', started_at: '2026-01-01T00:00:02Z', completed_at: null }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      seedSpawnEvents(runDir, 1)

      // DO NOT write objects_to_create.json

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)

      // Should re-emit SPAWN_MANIFEST
      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/SPAWN_MANIFEST:/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-4: resume without objects_to_create.json after 3 attempts throws error', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      task.stages.dependency_classification = { status: 'in_progress', started_at: '2026-01-01T00:00:02Z', completed_at: null }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

      // Simulate 3 prior spawn attempts via events.jsonl
      seedSpawnEvents(runDir, 3)

      // DO NOT write objects_to_create.json

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).not.toBe(0)
      const stderr = result.stderr?.toString() || ''
      expect(stderr).toContain('dependency_classification stage failed after 3 spawn attempts')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-6: Stage 3 prompt includes strategy-test preamble with STRATEGY_TEST_RUN_DIR', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)

      const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_dep_classifier.json'), 'utf8'))
      const prompt = manifest.requests[0].dispatch.args.task
      // Seeded by setupRunDir() via seedStrategyTestRun — the fixture no longer binds
      // to a stub path, so the expected value tracks the real seeded dir per-test.
      expect(prompt).toContain(`STRATEGY_TEST_RUN_DIR = ${join(runDir, '.strategy-test-run')}`)
      expect(prompt).toContain('## Preflight (do this first)')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-7: Stage 3 succeeds without wiki_knowledge.md (preamble is strategy-test-based)', { timeout: 45000 }, () => {
    const runDir = setupRunDir()
    try {
      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)

      const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_dep_classifier.json'), 'utf8'))
      const prompt = manifest.requests[0].dispatch.args.task
      expect(prompt).toContain(`STRATEGY_TEST_RUN_DIR = ${join(runDir, '.strategy-test-run')}`)
      expect(prompt).not.toContain('WIKI_INJECTED')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-5: test_plan resume marks completed when test_progress.md exists', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'dep-class-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), '# QA Plan\n')
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: '', user: '', project: '' }))

      // Write test_progress.md (simulating successful subagent)
      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress — TEST-002\n\n## Status Summary\n')

      const task = {
        run_id: 'TEST-002',
        status: 'in_progress',
        flags: { headless: true },
        stages: {
          init: { status: 'completed' },
          dependency_classification: { status: 'completed' },
          test_plan: { status: 'in_progress', started_at: '2026-01-01T00:00:00Z', completed_at: null },
          review: { status: 'pending' },
          object_creation: { status: 'pending' },
          execution: { status: 'pending' },
          learning: { status: 'pending' },
        },
        review_iteration: 0,
        scenarios: [],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

      const run = {
        run_id: 'TEST-002',
        started_at: '2026-01-01T00:00:00Z',
        strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'TEST-002' }),
      }
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
      // Seed 1 spawn event to simulate prior test_plan spawn
      const spawnEvt = { kind: 'spawn', stage: 'test_plan', attempt: 1, subagent: 'qa-test-planner', id: 'test_plan::qa-test-planner::1', timestamp: '2026-01-01T00:00:00Z' }
      appendFileSync(join(runDir, 'events.jsonl'), JSON.stringify(spawnEvt) + '\n')

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-002', QA_CLARIFICATION_LEGACY: '1' },
        timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)

      const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(updatedTask.stages.test_plan.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
