import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({
    articles: [{
      slug: 'xf_bad_pattern',
      title: 'Bad',
      type: 'cross_functional',
      tags: [],
      status: 'draft',
      score: 1,
      matchedTerms: [],
      body: '---\npattern_id: xf_bad_pattern\ntitle: Bad\ntarget_category: WhoKnows\napplies_when: x\nscenario_template: "tpl"\napplies_to_keywords: [foo]\n---\nbody',
    }],
    rejectedArticles: [], warnings: [], status: 'ok',
  })),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on projection-invalid') }) }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-proj-bad-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'B-3', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: [], jira_components: [] }, null, 2))
  return dir
}

describe('runPhase4_5 — projection-invalid selected article (spec red test #13, spec red test #19)', () => {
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

  it('writes reservoir_status: failed with PARSE_ERROR + reservoir_projection_invalid source (red #13)', async () => {
    await runPhase4_5('B-3', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.category).toBe('PARSE_ERROR')
    expect(audit.reservoir_failure.source).toBe('reservoir_projection_invalid')
    expect(audit.reservoir_failure.message).toContain('xf_bad_pattern')
    expect(audit.reservoir_failure.message).toContain('unknown target_category')
  })

  it('does NOT downgrade projection-invalid even with FQPO_XF_RESERVOIR_OPTIONAL=1 (red #19)', async () => {
    process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'
    await runPhase4_5('B-3', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.source).toBe('reservoir_projection_invalid')
  })
})
