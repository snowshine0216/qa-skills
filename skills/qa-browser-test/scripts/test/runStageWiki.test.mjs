/**
 * Integration tests for wiki knowledge paths in runStage.mjs.
 *
 * NOTE: wiki retrieval was moved from 'init' to 'knowledge_retrieval' stage.
 * See runStageKnowledgeRetrieval.test.mjs for the full retrieval test suite.
 *
 * These tests cover:
 *   1. runInit — completes without crash; context/ is created; does NOT write wiki_knowledge.md
 *   2. runExecution — reads context/wiki_knowledge.md and injects UNTRUSTED into scenario prompt
 *   3. runExecution without wiki — proceeds without UNTRUSTED section when wiki file absent
 *
 * Isolation strategy:
 *   - Each test uses a real mkdtempSync temp dir (no filesystem mocks)
 *   - Tests drive runStage.mjs via spawnSync and assert on filesystem/stdout effects
 *   - vi.mock is NOT used here — mocks do not cross process boundaries in spawnSync tests
 *   - Wiki retrieval behaviour is controlled via KNOWLEDGE_DIR env var
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

/**
 * Create a minimal git repo fixture that satisfies strategy-test-run begin requirements.
 * Returns { repoRoot, runsRoot } for use as QA_STRATEGY_TEST_REPO_ROOT / QA_STRATEGY_TEST_RUNS_ROOT.
 */
function createStrategyTestRepoFixture() {
  const repoRoot = mkdtempSync(join(tmpdir(), 'st-repo-'))
  const runsRoot = mkdtempSync(join(tmpdir(), 'st-runs-'))
  spawnSync('git', ['init', '-q'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.email', 't@t'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.name', 'T'], { cwd: repoRoot })
  spawnSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  mkdirSync(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  writeFileSync(join(repoRoot, 'skills/strategy-test/SKILL.md'), '# strategy-test\n', 'utf8')
  spawnSync('cp', ['-R', join(REPO_ROOT, 'bin'), repoRoot])
  spawnSync('cp', ['-R', join(REPO_ROOT, 'lib'), repoRoot])
  spawnSync('git', ['add', '.'], { cwd: repoRoot })
  spawnSync('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
  return { repoRoot, runsRoot }
}

// ---------------------------------------------------------------------------
// Tests: init stage (wiki retrieval moved to knowledge_retrieval stage)
// ---------------------------------------------------------------------------

describe('runStage — init stage (no wiki retrieval)', () => {
  it('completes init stage without crash and creates context/ directory', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-wiki-test-'))
    const qaPlanPath = join(runDir, 'qa_plan.md')
    writeFileSync(qaPlanPath, '# QA Plan\n')
    const { repoRoot, runsRoot } = createStrategyTestRepoFixture()
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
        env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot, QA_STRATEGY_TEST_RUNS_ROOT: runsRoot },
        timeout: 15000,
      })

      // Stage must exit cleanly
      expect(result.status).toBe(0)

      // context/ directory must have been created
      expect(existsSync(join(runDir, 'context'))).toBe(true)

      // No unhandled errors in stderr
      const stderr = result.stderr?.toString() || ''
      expect(stderr).not.toContain('Cannot read properties of undefined')
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
      rmSync(runsRoot, { recursive: true, force: true })
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT write wiki_knowledge.md during init (wiki moved to knowledge_retrieval)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-init-nowiki-'))
    const qaPlanPath = join(runDir, 'qa_plan.md')
    writeFileSync(qaPlanPath, '# QA Plan\n')
    const { repoRoot, runsRoot } = createStrategyTestRepoFixture()
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
        env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot, QA_STRATEGY_TEST_RUNS_ROOT: runsRoot },
        timeout: 15000,
      })

      expect(result.status).toBe(0)
      // After refactor: init must NOT produce wiki_knowledge.md
      expect(existsSync(join(runDir, 'context', 'wiki_knowledge.md'))).toBe(false)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
      rmSync(runsRoot, { recursive: true, force: true })
      rmSync(runDir, { recursive: true, force: true })
    }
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

    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
      'QA Plan\n- Category\n    - Subcategory\n        - Login flow <P1>\n            - goto login\n                - loads\n'
    )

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
      // Disable auto-discovery of the repo's real knowledge dir so the per-scenario
      // wiki refresh finds nothing and falls back to context/wiki_knowledge.md.
      env: { ...process.env, KNOWLEDGE_DIR: '/nonexistent-knowledge-dir-for-test' },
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

    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
      'QA Plan\n- Category\n    - Subcategory\n        - Login flow <P1>\n            - goto login\n                - loads\n'
    )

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
      // Disable auto-discovery of the repo's real knowledge dir so the per-scenario
      // wiki refresh finds nothing and wikiText stays empty.
      env: { ...process.env, KNOWLEDGE_DIR: '/nonexistent-knowledge-dir-for-test' },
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
