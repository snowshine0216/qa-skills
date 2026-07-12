// Regression test for the wired partitionReservoirProjection flow (spec §1.2):
// one malformed XF article among otherwise-valid ones must be skipped with a
// visible warning, NOT treated as a whole-reservoir PARSE_ERROR wipe.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({
    articles: [
      {
        slug: 'xf_bad_pattern',
        title: 'Bad',
        type: 'cross_functional',
        tags: [],
        status: 'draft',
        score: 1,
        matchedTerms: [],
        body: '---\npattern_id: xf_bad_pattern\ntitle: Bad\ntarget_category: WhoKnows\napplies_when: x\nscenario_template: "tpl"\napplies_to_keywords: [foo]\n---\nbody',
      },
      {
        slug: 'xf_good_pattern',
        title: 'Good',
        type: 'cross_functional',
        tags: [],
        status: 'draft',
        score: 1,
        matchedTerms: [],
        body: '---\npattern_id: xf_good_pattern\ntitle: Good\ntarget_category: Core Functional Flows\napplies_when: x\nscenario_template: "tpl"\napplies_to_keywords: [bar]\n---\nbody',
      },
    ],
    rejectedArticles: [], warnings: [], status: 'ok',
  })),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur when xf_audit.json already exists (resume path)') }) }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-partial-proj-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'B-6', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: [], jira_components: [] }, null, 2))
  // Pre-seed xf_audit.json as if the auditor already ran against the ONE valid
  // entry (xf_good_pattern) — this both skips LLM dispatch (resume path) and,
  // because runPhase4_5 never rewrites xf_audit.json on the success path, lets
  // us prove the file survives untouched instead of being wiped to
  // reservoir_status: 'failed' / reservoir_size: 0 by the old whole-reservoir
  // PARSE_ERROR behavior.
  writeFileSync(join(dir, 'xf_audit.json'), JSON.stringify({
    schema_version: 1,
    feature_key: 'B-6',
    reservoir_size: 1,
    reservoir_status: 'ok',
    verdicts: [
      { pattern_id: 'xf_good_pattern', verdict: 'SKIPPED', target_category: 'Core Functional Flows', reason: 'out-of-scope per draft §Test: n/a' },
    ],
  }, null, 2))
  return dir
}

describe('runPhase4_5 — partial projection (one bad + one good article)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('keeps the valid article, warns about the bad one, and does not wipe the reservoir', async () => {
    const consoleSpy = vi.spyOn(console, 'log')
    try {
      await runPhase4_5('B-6', runDir)
      const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
      expect(audit.reservoir_status).toBe('ok')
      expect(audit.reservoir_size).toBe(1)
      // one bad article was skipped, not the whole reservoir
      const consoleLines = consoleSpy.mock.calls.map(c => c.join(' '))
      expect(consoleLines.join('\n')).toMatch(/XF article skipped \(kept 1 valid\)/)
    } finally {
      consoleSpy.mockRestore()
    }
  })
})
