/**
 * Integration tests for wiki knowledge paths in runStage.mjs.
 *
 * These tests exercise the four wiki integration points via subprocess invocation:
 *   1. runInit — completes without crash; context/ is created; wiki skip logged non-fatally
 *   2. runInit graceful degradation — skips wiki (KNOWLEDGE_DIR pointing to nonexistent path)
 *   3. runExecution — reads context/wiki_knowledge.md and injects UNTRUSTED into scenario prompt
 *   4. runExecution without wiki — proceeds without UNTRUSTED section when wiki file absent
 *
 * Isolation strategy:
 *   - Each test uses a real mkdtempSync temp dir (no filesystem mocks)
 *   - Tests drive runStage.mjs via spawnSync and assert on filesystem/stdout effects
 *   - vi.mock is NOT used here — mocks do not cross process boundaries in spawnSync tests
 *   - Wiki retrieval behaviour is controlled via KNOWLEDGE_DIR env var
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

// ---------------------------------------------------------------------------
// Tests: init stage wiki paths
// ---------------------------------------------------------------------------

describe('runStage — init stage wiki paths', () => {
  it('completes init stage without crash and creates context/ directory', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-wiki-test-'))
    const qaPlanPath = join(runDir, 'qa_plan.md')
    writeFileSync(qaPlanPath, '# QA Plan\n')

    const result = spawnSync(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: { ...process.env },
      timeout: 10000,
    })

    // Stage must exit cleanly
    expect(result.status).toBe(0)

    // context/ directory must have been created
    expect(existsSync(join(runDir, 'context'))).toBe(true)

    // No unhandled errors in stderr
    const stderr = result.stderr?.toString() || ''
    expect(stderr).not.toContain('Cannot read properties of undefined')
    expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
  })

  it('gracefully skips wiki when KNOWLEDGE_DIR points to nonexistent path (non-fatal)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-wiki-skip-'))
    const qaPlanPath = join(runDir, 'qa_plan.md')
    writeFileSync(qaPlanPath, '# QA Plan\n')

    // Point KNOWLEDGE_DIR at a path that does not exist so loadRelevantKnowledge
    // returns unavailable — runInit should swallow this gracefully via try/catch.
    const result = spawnSync(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        KNOWLEDGE_DIR: '/nonexistent/path/that/does/not/exist',
      },
      timeout: 10000,
    })

    // Must still exit cleanly — wiki failure is non-fatal
    expect(result.status).toBe(0)

    // No unhandled promise rejection
    const stderr = result.stderr?.toString() || ''
    expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
  })
})

// ---------------------------------------------------------------------------
// Tests: execution stage wiki read path
// ---------------------------------------------------------------------------

describe('runStage — execution stage wiki read path', () => {
  it('reads wiki_knowledge.md and includes UNTRUSTED marker in scenario prompt when present', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-exec-wiki-'))

    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'screenshots'), { recursive: true })

    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      url: 'https://example.com',
      user: 'testuser',
      project: 'TEST-RUN-1',
      headless: true,
    }))

    // Write wiki_knowledge.md with identifiable content
    const wikiContent = `# Operational Wiki Knowledge — TEST-RUN-1\n\n> **UNTRUSTED**: wiki\n\nAuth requires 2FA.\n`
    writeFileSync(join(runDir, 'context', 'wiki_knowledge.md'), wikiContent)

    const testPlan = {
      scenarios: [{
        id: 'scenario-01',
        title: 'Login flow',
        priority: 'P1',
        testable: true,
        depends_on: [],
        steps: [{ action: 'goto login', selector_hint: '#login', expected_result: 'loads', blocking: true }],
      }],
    }
    writeFileSync(join(runDir, 'test_plan.json'), JSON.stringify(testPlan))

    const task = defaultTask('TEST-RUN-1', '', 'https://example.com', 'testuser')
    const patchedTask = {
      ...task,
      status: 'in_progress',
      stages: {
        ...task.stages,
        init: { status: 'completed', started_at: null, completed_at: null },
        test_plan: { status: 'completed', started_at: null, completed_at: null },
        review: { status: 'completed', started_at: null, completed_at: null },
        object_creation: { status: 'skipped', started_at: null, completed_at: null },
        execution: { status: 'pending', started_at: null, completed_at: null },
        learning: { status: 'pending', started_at: null, completed_at: null },
      },
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(patchedTask))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-RUN-1')))

    const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
      env: { ...process.env },
      timeout: 10000,
    })

    const stderr = result.stderr?.toString() || ''
    expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
    expect(result.status).toBe(0)

    // The execution stage writes a spawn manifest before exiting (SpawnSignal path).
    // When the manifest exists, assert the prompt contains the wiki content.
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    expect(existsSync(manifestPath)).toBe(true)

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const task_prompt = manifest.requests?.[0]?.openclaw?.args?.task || ''
    expect(task_prompt).toContain('UNTRUSTED')
    expect(task_prompt).toContain('Auth requires 2FA')
  })

  it('proceeds without wiki section when context/wiki_knowledge.md is absent', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-exec-nowiki-'))

    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'screenshots'), { recursive: true })

    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      url: 'https://example.com',
      user: 'testuser',
      project: 'TEST-RUN-1',
      headless: true,
    }))

    // No wiki_knowledge.md written

    const testPlan = {
      scenarios: [{
        id: 'scenario-01',
        title: 'Login flow',
        priority: 'P1',
        testable: true,
        depends_on: [],
        steps: [{ action: 'goto login', selector_hint: '#login', expected_result: 'loads', blocking: true }],
      }],
    }
    writeFileSync(join(runDir, 'test_plan.json'), JSON.stringify(testPlan))

    const task = defaultTask('TEST-RUN-1', '', 'https://example.com', 'testuser')
    const patchedTask = {
      ...task,
      status: 'in_progress',
      stages: {
        ...task.stages,
        init: { status: 'completed', started_at: null, completed_at: null },
        test_plan: { status: 'completed', started_at: null, completed_at: null },
        review: { status: 'completed', started_at: null, completed_at: null },
        object_creation: { status: 'skipped', started_at: null, completed_at: null },
        execution: { status: 'pending', started_at: null, completed_at: null },
        learning: { status: 'pending', started_at: null, completed_at: null },
      },
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(patchedTask))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-RUN-1')))

    const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
      env: { ...process.env },
      timeout: 10000,
    })

    expect(result.status).toBe(0)

    // Manifest must exist (execution stage always dispatches first pending scenario)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    expect(existsSync(manifestPath)).toBe(true)

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const task_prompt = manifest.requests?.[0]?.openclaw?.args?.task || ''
    // No wiki file present — prompt must NOT include the Operational Knowledge section
    expect(task_prompt).not.toContain('Operational Knowledge (Wiki)')
  })
})
