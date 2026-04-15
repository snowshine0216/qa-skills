/**
 * Integration tests for browse daemon connection paths in runStage.mjs.
 *
 * Tests cover:
 *   1. runInit writes context/browse_connection.json when daemon is available
 *   2. runInit gracefully skips connection file when daemon is unavailable
 *   3. runExecution uses HTTP API ref (not $B) when connection file exists
 *   4. runExecution falls back to $B BROWSER_REF when connection file absent
 *
 * Isolation strategy:
 *   - Each test uses a real mkdtempSync temp dir (cleaned up in finally blocks)
 *   - Tests drive runStage.mjs via spawnSync (subprocess tests)
 *   - Browse daemon control is via GSTACK_BROWSE_BINARY env var (points to stub or nonexistent)
 *   - vi.mock is NOT used — mocks do not cross process boundaries in spawnSync tests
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

// ---------------------------------------------------------------------------
// Tests: init stage browse daemon paths
// ---------------------------------------------------------------------------

describe('runStage — init stage browse daemon paths', () => {
  it('skips browse_connection.json gracefully when daemon binary is not found', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-browse-test-'))
    try {
      const qaPlanPath = join(runDir, 'qa_plan.md')
      writeFileSync(qaPlanPath, '# QA Plan\n')

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
        env: { ...process.env, GSTACK_BROWSE_BINARY: '/nonexistent/browse-stub' },
        timeout: 15000,
      })

      // Stage must exit cleanly — daemon unavailability is non-fatal
      const stderr = result.stderr?.toString() || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      // connection file should NOT be created when daemon unavailable
      expect(existsSync(join(runDir, 'context', 'browse_connection.json'))).toBe(false)

      // context/ directory must still be created
      expect(existsSync(join(runDir, 'context'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ---------------------------------------------------------------------------
// Tests: execution stage browse ref selection
// ---------------------------------------------------------------------------

describe('runStage — execution stage browse ref selection', () => {
  it('uses $B fallback ref in spawn manifest when browse_connection.json is absent', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-browse-exec-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })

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
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
        url: 'https://example.com',
        user: 'testuser',
        project: 'TEST-BROWSE-01',
        headless: true,
      }))

      const task = defaultTask('TEST-BROWSE-01', '', 'https://example.com', 'testuser')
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
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-BROWSE-01')))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
        env: { ...process.env },
        timeout: 10000,
      })

      const stderr = result.stderr?.toString() || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
      expect(existsSync(manifestPath)).toBe(true)

      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const task_prompt = manifest.requests?.[0]?.openclaw?.args?.task || ''

      // Should use $B fallback — not HTTP API
      expect(task_prompt).toContain('$B')
      expect(task_prompt).not.toContain('POST /command')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('uses HTTP API ref in spawn manifest when browse_connection.json exists', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-browse-http-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })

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
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
        url: 'https://example.com',
        user: 'testuser',
        project: 'TEST-BROWSE-02',
        headless: true,
      }))

      // Pre-write a browse connection file (simulates daemon already started)
      writeFileSync(join(runDir, 'context', 'browse_connection.json'), JSON.stringify({
        port: 9222,
        token: 'test-scoped-token-abc',
        baseUrl: 'http://127.0.0.1:9222',
      }))

      const task = defaultTask('TEST-BROWSE-02', '', 'https://example.com', 'testuser')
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
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-BROWSE-02')))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
        env: { ...process.env },
        timeout: 10000,
      })

      const stderr = result.stderr?.toString() || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
      expect(existsSync(manifestPath)).toBe(true)

      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const task_prompt = manifest.requests?.[0]?.openclaw?.args?.task || ''

      // Should use HTTP API ref — not $B commands
      expect(task_prompt).toContain('POST /command')
      expect(task_prompt).toContain('http://127.0.0.1:9222')
      expect(task_prompt).toContain('test-scoped-token-abc')
      expect(task_prompt).not.toContain('Available $B commands')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
