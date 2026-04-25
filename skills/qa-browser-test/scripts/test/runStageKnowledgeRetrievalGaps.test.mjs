import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

function createRunDir(planText) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-kr-gaps-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), planText)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: 'x', user: 'x', project: 'T-1', headless: true }))
  const task = defaultTask('T-1', 'plan.md', 'x', 'x')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    ...task,
    status: 'in_progress',
    stages: { ...task.stages, init: { status: 'completed' }, knowledge_retrieval: { status: 'pending' } },
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('T-1'), strategy_test_run_dir: '/tmp/st-stub' }))
  return runDir
}

function seedKnowledge(kbDir) {
  mkdirSync(join(kbDir, 'operational'), { recursive: true })
  const entries = [
    { slug: 'prompt-file-import-datatransfer', title: 'Prompt File Import via DataTransfer', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt file import datatransfer', body_path: 'operational/prompt-file-import-datatransfer.md' },
    { slug: 'admin-modeling-application-url', title: 'Admin Modeling Application URL', type: 'operational', tags: ['library', 'navigation'], status: 'reviewed', search_text: 'admin modeling application url', body_path: 'operational/admin-modeling-application-url.md' },
  ]
  for (const e of entries) {
    const filename = e.body_path.split('/').pop()
    writeFileSync(join(kbDir, 'operational', filename),
      `---\ntitle: ${e.title}\ntype: operational\nstatus: reviewed\ntags: [${e.tags.join(', ')}]\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\nbody`)
  }
  writeFileSync(join(kbDir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'h', entries }))
}

describe('runStage knowledge_retrieval — gap tracking + refined query', () => {
  it('writes context/knowledge_gaps.json with covered + uncovered seeds', () => {
    const runDir = createRunDir(`# BCED-4945 Prompt Import
- Core Functional Flows
    - Prompt File Import
        - Prompt file import works with DataTransfer <P1>
            - Open Library
        - Attribute qualification prompt with large element set <P1>
            - Open Library
`)
    const kbDir = mkdtempSync(join(tmpdir(), 'kb-gaps-'))
    try {
      seedKnowledge(kbDir)
      const res = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: { ...process.env, KNOWLEDGE_DIR: kbDir },
        timeout: 15000,
      })
      expect(res.status).toBe(0)
      const gapsPath = join(runDir, 'context', 'knowledge_gaps.json')
      expect(existsSync(gapsPath)).toBe(true)
      const gaps = JSON.parse(readFileSync(gapsPath, 'utf8'))
      expect(Array.isArray(gaps.query_terms)).toBe(true)
      expect(gaps.query_terms).toContain('prompt')
      expect(Array.isArray(gaps.gap_seeds)).toBe(true)
      expect(gaps.gap_seeds.length).toBeGreaterThan(0)
      expect(Array.isArray(gaps.covered_seeds)).toBe(true)
      expect(Array.isArray(gaps.uncovered_seeds)).toBe(true)
      expect(gaps.uncovered_seeds.some(s => s.includes('attribute qualification'))).toBe(true)
      expect(Array.isArray(gaps.rejected_articles)).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(kbDir, { recursive: true, force: true })
    }
  })

  it('applies minScore=4 so low-score articles are rejected', () => {
    const runDir = createRunDir(`# Plan
- Core Functional Flows
    - Prompt Import
        - Prompt file import works <P1>
            - step
`)
    const kbDir = mkdtempSync(join(tmpdir(), 'kb-gaps-low-'))
    try {
      seedKnowledge(kbDir)
      const res = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_retrieval', runDir], {
        env: { ...process.env, KNOWLEDGE_DIR: kbDir },
        timeout: 15000,
      })
      expect(res.status).toBe(0)
      const wikiPath = join(runDir, 'context', 'wiki_knowledge.md')
      if (existsSync(wikiPath)) {
        const wikiText = readFileSync(wikiPath, 'utf8')
        expect(wikiText).not.toContain('admin-modeling-application-url')
      }
      // knowledge_gaps.json must always exist
      expect(existsSync(join(runDir, 'context', 'knowledge_gaps.json'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
      rmSync(kbDir, { recursive: true, force: true })
    }
  })
})
