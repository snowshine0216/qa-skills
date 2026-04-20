import { describe, it, expect } from 'vitest'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const FIXTURE_DIR = resolve(SCRIPT_DIR, 'fixtures/bced4945')
const NODE = process.execPath

describe('BCED-4945 regression eval — wiki retrieval drops off-topic articles', () => {
  it('retains directly-relevant articles, rejects off-topic admin-modeling, and marks uncovered seeds', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'bced4945-eval-'))
    const kbDir = mkdtempSync(join(tmpdir(), 'bced4945-kb-'))
    try {
      // Seed the fixture knowledge base
      cpSync(join(FIXTURE_DIR, 'knowledge'), kbDir, { recursive: true })

      // Seed the run directory
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const planText = readFileSync(join(FIXTURE_DIR, 'qa-plan-input.md'), 'utf8')
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), planText)
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: 'x', user: 'x', project: 'BCED-4945', headless: true }))
      const task = defaultTask('BCED-4945', 'plan.md', 'x', 'x')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        ...task,
        status: 'in_progress',
        stages: { ...task.stages, init: { status: 'completed' }, knowledge_retrieval: { status: 'pending' } },
      }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('BCED-4945')))

      const res = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: { ...process.env, KNOWLEDGE_DIR: kbDir },
        timeout: 30000,
      })
      expect(res.status).toBe(0)

      // 1. Directly relevant articles are retained:
      //    - prompt-file-import-datatransfer (matches "prompt import datatransfer" scenarios)
      //    - session-timeout-handling (matches the "idle session" scenario)
      const wikiPath = join(runDir, 'context', 'wiki_knowledge.md')
      expect(existsSync(wikiPath)).toBe(true)
      const wiki = readFileSync(wikiPath, 'utf8')
      expect(wiki).toContain('prompt-file-import-datatransfer')
      expect(wiki).toContain('session-timeout-handling')

      // 2. Off-topic articles are NOT in the retained set.
      //    admin-modeling-application-url is the canonical false-positive — it used to
      //    score 39 on the production BCED-4945 plan via noise-token substring matches
      //    ("user", "not", "opens", "e", "g", "s", etc.). Filtering those terms at the
      //    query-builder layer drops its score below minScore.
      expect(wiki).not.toContain('admin-modeling-application-url')
      expect(wiki).not.toContain('system-status-banner-schedule-locale-and-timezone-patterns')

      // 3. Rejected articles appear in knowledge_gaps.rejected_articles with score < minScore.
      const gaps = JSON.parse(readFileSync(join(runDir, 'context', 'knowledge_gaps.json'), 'utf8'))
      const rejectedSlugs = (gaps.rejected_articles || []).map(r => r.slug)
      expect(rejectedSlugs).toContain('admin-modeling-application-url')

      // 4. Gaps document lists the specific uncovered domains.
      expect(gaps.uncovered_seeds.some(s => s.includes('attribute qualification'))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.includes('expression constant'))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.includes('csv multi-delimiter'))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.match(/file size|element count/))).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.match(/web.*library|library.*parity|parity/))).toBe(true)

      // 5. The directly-relevant area is marked covered.
      expect(gaps.covered_seeds.some(s => s.includes('prompt file import') || s.includes('prompt'))).toBe(true)

    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(kbDir, { recursive: true, force: true })
    }
  })
})
