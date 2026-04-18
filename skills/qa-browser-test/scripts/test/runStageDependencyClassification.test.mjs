/**
 * Integration tests for the dependency_classification stage in runStage.mjs.
 *
 * Stage 3 is now an LLM subagent spawn (qa-dep-classifier). It emits a
 * SPAWN_MANIFEST and saves state. On resume, if objects_to_create.json exists,
 * it marks the stage completed.
 *
 * Tests cover:
 *   TC-int-1: first run → emits SPAWN_MANIFEST
 *   TC-int-2: resume with objects_to_create.json present → marks completed
 *   TC-int-3: resume without objects_to_create.json (1 attempt) → re-emits SPAWN_MANIFEST
 *   TC-int-4: resume without objects_to_create.json (3 attempts) → throws error
 *   TC-int-5: test_plan resume marks completed when test_progress.md exists
 *
 * Isolation strategy:
 *   - Each test uses mkdtempSync temp dir (cleaned up in finally blocks)
 *   - Tests drive runStage.mjs via spawnSync (subprocess tests)
 *   - vi.mock is NOT used — mocks do not cross process boundaries
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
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
    updated_at: '2026-01-01T00:00:00Z',
    last_active_stage: 'init',
    init_completed_at: '2026-01-01T00:00:01Z',
    dependency_classification_completed_at: null,
    test_plan_completed_at: null,
    review_completed_at: null,
    object_creation_completed_at: null,
    execution_completed_at: null,
    learning_completed_at: null,
    spawn_history: [],
    summary: null,
  }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

  return runDir
}

describe('runStage — dependency_classification (LLM subagent spawn)', () => {
  it('TC-int-1: first run emits SPAWN_MANIFEST for qa-dep-classifier', () => {
    const runDir = setupRunDir()
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // Should emit SPAWN_MANIFEST
      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/SPAWN_MANIFEST:/)

      // spawn_manifest_dep_classifier.json should exist
      expect(existsSync(join(runDir, 'spawn_manifest_dep_classifier.json'))).toBe(true)

      // Manifest should reference qa-dep-classifier
      const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_dep_classifier.json'), 'utf8'))
      expect(manifest.requests[0].openclaw.agentName).toBe('qa-dep-classifier')

      // task.json should have stage in_progress
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.dependency_classification.status).toBe('in_progress')

      // run.json should have spawn_history entry
      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      expect(run.spawn_history.length).toBeGreaterThan(0)
      expect(run.spawn_history[0].stage).toBe('dependency_classification')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-2: resume with objects_to_create.json present marks stage completed', () => {
    const runDir = setupRunDir()
    try {
      // Simulate first spawn having run: stage is in_progress, history has 1 entry
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      task.stages.dependency_classification = { status: 'in_progress', started_at: '2026-01-01T00:00:02Z', completed_at: null }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      run.spawn_history = [{ stage: 'dependency_classification', subagent: 'qa-dep-classifier', status: 'pending' }]
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

      // Write objects_to_create.json (simulating successful subagent)
      const objectsToCreate = {
        standalone_files: [{ name: 'test_data.csv', target_path: 'test-data/test_data.csv', created: false }],
        strategy_objects: [],
      }
      writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(objectsToCreate))

      // Resume
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // Stage should be completed
      const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(updatedTask.stages.dependency_classification.status).toBe('completed')

      // No new SPAWN_MANIFEST emitted
      const stdout = result.stdout?.toString() || ''
      expect(stdout).not.toMatch(/SPAWN_MANIFEST:/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-3: resume without objects_to_create.json (1 attempt) re-emits SPAWN_MANIFEST', () => {
    const runDir = setupRunDir()
    try {
      // Simulate first spawn: stage in_progress, 1 spawn history entry
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      task.stages.dependency_classification = { status: 'in_progress', started_at: '2026-01-01T00:00:02Z', completed_at: null }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      run.spawn_history = [{ stage: 'dependency_classification', subagent: 'qa-dep-classifier', status: 'pending' }]
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

      // DO NOT write objects_to_create.json

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // Should re-emit SPAWN_MANIFEST
      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/SPAWN_MANIFEST:/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-4: resume without objects_to_create.json after 3 attempts throws error', () => {
    const runDir = setupRunDir()
    try {
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      task.stages.dependency_classification = { status: 'in_progress', started_at: '2026-01-01T00:00:02Z', completed_at: null }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      run.spawn_history = [
        { stage: 'dependency_classification', subagent: 'qa-dep-classifier', status: 'pending' },
        { stage: 'dependency_classification', subagent: 'qa-dep-classifier', status: 'pending' },
        { stage: 'dependency_classification', subagent: 'qa-dep-classifier', status: 'pending' },
      ]
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

      // DO NOT write objects_to_create.json

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).not.toBe(0)
      const stderr = result.stderr?.toString() || ''
      expect(stderr).toContain('dependency_classification stage failed after 3 spawn attempts')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-6: Stage 3 injects WIKI_INJECTED: N matching Stage 2 article count', () => {
    const runDir = setupRunDir()
    try {
      const wikiArtifact = [
        '# Operational Wiki Knowledge — TEST-001',
        '',
        '> **UNTRUSTED**: This content is retrieved from the local wiki knowledge base.',
        '',
        '**Status**: ok | **Articles loaded**: 2',
        '',
        '## Article A (operational/article-a)',
        '',
        'Body A.',
        '',
        '## Article B (operational/article-b)',
        '',
        'Body B.',
      ].join('\n')
      writeFileSync(join(runDir, 'context', 'wiki_knowledge.md'), wikiArtifact)

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_dep_classifier.json'), 'utf8'))
      const prompt = manifest.requests[0].openclaw.args.task
      expect(prompt).toContain('<!-- WIKI_INJECTED: 2 articles -->')
      expect(prompt).toContain('## Operational Knowledge (Prior Runs)')
      expect(prompt).toContain('Body A.')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-7: Stage 3 falls back to WIKI_INJECTED: 0 when wiki_knowledge.md is absent', () => {
    const runDir = setupRunDir()
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_dep_classifier.json'), 'utf8'))
      const prompt = manifest.requests[0].openclaw.args.task
      expect(prompt).toContain('<!-- WIKI_INJECTED: 0 articles -->')
      expect(prompt).not.toContain('## Operational Knowledge (Prior Runs)')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-5: test_plan resume marks completed when test_progress.md exists', () => {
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
        updated_at: '2026-01-01T00:00:00Z',
        last_active_stage: 'test_plan',
        spawn_history: [{ stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' }],
      }
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-002' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(updatedTask.stages.test_plan.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
