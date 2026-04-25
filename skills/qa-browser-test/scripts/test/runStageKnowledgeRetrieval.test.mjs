/**
 * Integration tests for the knowledge_retrieval stage in runStage.mjs.
 *
 * Verifies:
 *   1. Stage runs cleanly with no knowledge base (no-op, non-fatal)
 *   2. Stage writes context/wiki_knowledge.md when articles are found
 *   3. Stage gracefully skips when KNOWLEDGE_DIR points to nonexistent path (non-fatal)
 *   4. Stage marks itself as 'completed' in task.json regardless of retrieval outcome
 *
 * Isolation strategy: subprocess via spawnSync + KNOWLEDGE_DIR env var (same pattern as runStageWiki.test.mjs)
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

/**
 * Create a minimal run dir with task.json/run.json already past init stage.
 * knowledge_retrieval stage expects init to be completed.
 */
function createRunDir(opts = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-kr-'))
  const qaPlanPath = join(runDir, 'qa_plan.md')
  writeFileSync(qaPlanPath, '# QA Plan\n- Prompts\n    - Import file button visibility\n        - Prompt import file button <P1>\n            - Click import\n')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), readFileSync(qaPlanPath, 'utf8'))
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: opts.envUrl || 'https://example.com',
    user: opts.user || 'testuser',
    project: opts.runId || 'TEST-KR-1',
    headless: true,
  }))

  const task = defaultTask(opts.runId || 'TEST-KR-1', qaPlanPath, opts.envUrl || 'https://example.com', opts.user || 'testuser')
  const patchedTask = {
    ...task,
    status: 'in_progress',
    stages: {
      ...task.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      knowledge_retrieval: { status: 'pending', started_at: null, completed_at: null },
    },
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(patchedTask))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun(opts.runId || 'TEST-KR-1')))
  return { runDir, qaPlanPath }
}

describe('runStage — knowledge_retrieval stage', () => {
  it('exits 0 and marks stage completed when no knowledge base exists', () => {
    const { runDir } = createRunDir()
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: {
          ...process.env,
          KNOWLEDGE_DIR: '/nonexistent/path/that/does/not/exist',
        },
        timeout: 15000,
      })

      const stderr = result.stderr?.toString() || ''
      const stdout = result.stdout?.toString() || ''

      expect(result.status).toBe(0)
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)

      // Stage must log a [wiki] message (either "No relevant" or "Retrieval skipped")
      expect(stdout).toMatch(/\[wiki\]/)

      // task.json stage must be completed
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.knowledge_retrieval.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('gracefully skips wiki (non-fatal) when KNOWLEDGE_DIR is unreachable', () => {
    const { runDir } = createRunDir()
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: {
          ...process.env,
          KNOWLEDGE_DIR: '/nonexistent/path/that/does/not/exist',
        },
        timeout: 15000,
      })

      // Must still exit cleanly — wiki failure is non-fatal
      expect(result.status).toBe(0)

      const stderr = result.stderr?.toString() || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)

      // Must NOT write wiki_knowledge.md (no articles to write)
      expect(existsSync(join(runDir, 'context', 'wiki_knowledge.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes context/wiki_knowledge.md when articles are found in the knowledge base', () => {
    const { runDir } = createRunDir()
    // Create a minimal knowledge dir with one article
    const knowledgeDir = mkdtempSync(join(tmpdir(), 'kb-'))
    try {
      mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
      // Write a seed article + _catalog.json so retrieval can find it
      const article = `---\ntitle: "Prompt Import Testing"\ntype: operational\ntags: [prompt, import]\nstatus: reviewed\ncreated_at: "2026-01-01T00:00:00Z"\nupdated_at: "2026-01-01T00:00:00Z"\n---\n\n# Prompt Import Testing\n\nNavigate to Library, open a prompted dossier, click Import file button.\n`
      writeFileSync(join(knowledgeDir, 'operational', 'prompt-import.md'), article)

      // Write a minimal _catalog.json in the format wikiRetrieval.retrieve() expects:
      // { entries: [...], content_hash: "..." } with body_path relative to knowledgeDir
      const catalog = {
        content_hash: 'test-hash-123',
        entries: [
          {
            slug: 'operational/prompt-import',
            title: 'Prompt Import Testing',
            type: 'operational',
            tags: ['prompt', 'import'],
            status: 'reviewed',
            // search_text matches plan keywords (categories/subcategories), never the issue key
            search_text: 'prompt import library dossier',
            body_path: 'operational/prompt-import.md',
          },
        ],
      }
      writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify(catalog))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: {
          ...process.env,
          KNOWLEDGE_DIR: knowledgeDir,
        },
        timeout: 15000,
      })

      const stderr = result.stderr?.toString() || ''
      const stdout = result.stdout?.toString() || ''

      expect(result.status).toBe(0)
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)

      // Must log that articles were loaded
      expect(stdout).toMatch(/\[wiki\] Loaded \d+ operational articles?/)

      // Must log each article title after the count (Fix 3)
      // Slug comes from the rebuilt catalog (filename without extension)
      expect(stdout).toContain('  - prompt-import (Prompt Import Testing)')

      // Must write wiki_knowledge.md
      expect(existsSync(join(runDir, 'context', 'wiki_knowledge.md'))).toBe(true)
      const wikiContent = readFileSync(join(runDir, 'context', 'wiki_knowledge.md'), 'utf8')
      expect(wikiContent).toContain('UNTRUSTED')
      expect(wikiContent).toContain('Prompt Import Testing')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(knowledgeDir, { recursive: true, force: true })
    }
  })

  it('init stage NO LONGER does wiki retrieval (wiki moved to knowledge_retrieval)', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-init-nowiki-'))
    const qaPlanPath = join(runDir, 'qa_plan.md')
    const { repoRoot, runsRoot } = createStrategyTestRepoFixture()
    try {
      writeFileSync(qaPlanPath, '# QA Plan\n')

      // Run init with a real knowledge base that has articles
      const knowledgeDir = mkdtempSync(join(tmpdir(), 'kb-init-'))
      mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
      writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({
        content_hash: 'test-hash-456',
        entries: [
          { slug: 'operational/test', title: 'Test Article', type: 'operational', tags: [], status: 'reviewed', search_text: 'test article', body_path: 'operational/test.md' },
        ],
      }))
      writeFileSync(join(knowledgeDir, 'operational', 'test.md'), '---\ntitle: Test Article\ntype: operational\nstatus: reviewed\ncreated_at: "2026-01-01T00:00:00Z"\nupdated_at: "2026-01-01T00:00:00Z"\n---\n\n# Test Article\n\nContent.\n')

      try {
        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'init', runDir, '--qa-plan', qaPlanPath], {
          env: {
            ...process.env,
            KNOWLEDGE_DIR: knowledgeDir,
            QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
            QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
          },
          timeout: 15000,
        })

        expect(result.status).toBe(0)
        // After refactor: init must NOT write wiki_knowledge.md
        expect(existsSync(join(runDir, 'context', 'wiki_knowledge.md'))).toBe(false)
      } finally {
        rmSync(knowledgeDir, { recursive: true, force: true })
      }
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
      rmSync(runsRoot, { recursive: true, force: true })
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
