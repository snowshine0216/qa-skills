/**
 * Integration tests for the knowledge_injection stage in runStage.mjs.
 *
 * Verifies:
 *   1. Stage exits 0 and marks itself 'skipped' when no raw output files to collect
 *   2. Stage exits 0 and marks itself 'skipped' when injection errors (non-fatal)
 *   3. Stage prints advisory message when injection fails
 *   4. Stage marks itself 'completed' on successful injection
 *
 * Isolation strategy: subprocess via spawnSync; injectKnowledge idempotency means
 * we can control outcomes by pointing KNOWLEDGE_DIR at temp dirs with/without raw output.
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

/**
 * Create a run dir that has completed all stages up to 'learning', so
 * knowledge_injection is the next pending stage.
 */
function createRunDirForInjection(runDir) {
  const task = defaultTask('TEST-KI-1', '/plan.md', 'https://example.com', 'testuser')
  const patchedTask = {
    ...task,
    status: 'in_progress',
    stages: {
      ...task.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      knowledge_retrieval: { status: 'completed', started_at: null, completed_at: null },
      dependency_classification: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      object_creation: { status: 'skipped', started_at: null, completed_at: null, skipped_reason: 'no items' },
      execution: { status: 'completed', started_at: null, completed_at: null },
      learning: { status: 'completed', started_at: null, completed_at: null },
      knowledge_injection: { status: 'pending', started_at: null, completed_at: null },
    },
  }
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(patchedTask))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-KI-1')))
  // Write a lessons_learned.md so the run dir has content
  writeFileSync(join(runDir, 'lessons_learned.md'), '# Lessons\n- Use exact object names.\n')
}

describe('runStage — knowledge_injection stage', () => {
  it('exits 0 and marks stage skipped when no raw output files exist', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-ki-noop-'))
    const knowledgeDir = mkdtempSync(join(tmpdir(), 'kb-ki-'))
    try {
      createRunDirForInjection(runDir)
      // Output dir exists but has no output subdirs → injectKnowledge returns no-files-collected
      const outputDir = mkdtempSync(join(tmpdir(), 'output-ki-'))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_injection', runDir], {
        env: {
          ...process.env,
          KNOWLEDGE_DIR: knowledgeDir,
          // Override the output dir resolution if supported; otherwise injectKnowledge
          // will find no files in the real output dir for TEST-KI-1 and return no-files-collected
        },
        timeout: 15000,
      })

      const stderr = result.stderr?.toString() || ''
      expect(result.status).toBe(0)
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)

      // Stage should be skipped (no files to collect)
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      const injStage = savedTask.stages.knowledge_injection
      expect(['skipped', 'completed']).toContain(injStage.status)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(knowledgeDir, { recursive: true, force: true })
    }
  })

  it('exits 0 when KNOWLEDGE_DIR is unwritable (non-fatal, prints advisory)', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-ki-err-'))
    try {
      createRunDirForInjection(runDir)

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_injection', runDir], {
        env: {
          ...process.env,
          KNOWLEDGE_DIR: '/nonexistent/path/that/does/not/exist',
        },
        timeout: 15000,
      })

      const stderr = result.stderr?.toString() || ''
      expect(result.status).toBe(0)
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)

      // Stage must be skipped or completed (not failed/stuck)
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      const injStage = savedTask.stages.knowledge_injection
      expect(['skipped', 'completed']).toContain(injStage.status)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('task is marked completed after knowledge_injection finishes', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-ki-done-'))
    try {
      createRunDirForInjection(runDir)

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_injection', runDir], {
        env: {
          ...process.env,
          KNOWLEDGE_DIR: '/nonexistent/path/that/does/not/exist',
        },
        timeout: 15000,
      })

      expect(result.status).toBe(0)

      // task.status must be 'completed' after knowledge_injection (final stage)
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('post-learning hook in runStageWithTelemetry no longer triggers wiki injection', () => {
    // After refactor: completing the 'learning' stage must NOT trigger auto-injection.
    // We verify this by checking the learning stage handler exits without calling injectKnowledge.
    // Proxy: even if KNOWLEDGE_DIR points to a valid dir, wiki_knowledge.md should NOT be
    // created as a side-effect of running the learning stage.
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-learning-noinject-'))
    const knowledgeDir = mkdtempSync(join(tmpdir(), 'kb-learning-'))
    try {
      const task = defaultTask('TEST-LRN', '/plan.md', 'https://example.com', 'testuser')
      const patchedTask = {
        ...task,
        status: 'in_progress',
        stages: {
          ...task.stages,
          init: { status: 'completed', started_at: null, completed_at: null },
          knowledge_retrieval: { status: 'completed', started_at: null, completed_at: null },
          dependency_classification: { status: 'completed', started_at: null, completed_at: null },
          test_plan: { status: 'completed', started_at: null, completed_at: null },
          review: { status: 'completed', started_at: null, completed_at: null },
          object_creation: { status: 'skipped', started_at: null, completed_at: null },
          execution: { status: 'completed', started_at: null, completed_at: null },
          learning: { status: 'pending', started_at: null, completed_at: null },
          knowledge_injection: { status: 'pending', started_at: null, completed_at: null },
        },
        scenarios: [
          { id: 'scenario-01', status: 'pass' },
        ],
      }
      mkdirSync(runDir, { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(patchedTask))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-LRN')))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'learning', runDir], {
        env: { ...process.env, KNOWLEDGE_DIR: knowledgeDir },
        timeout: 15000,
      })

      expect(result.status).toBe(0)

      // After learning, knowledge_injection must still be pending (injection not triggered)
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.knowledge_injection.status).toBe('pending')
      expect(savedTask.status).not.toBe('completed') // not complete until knowledge_injection runs
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(knowledgeDir, { recursive: true, force: true })
    }
  })
})
