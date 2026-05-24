import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({ articles: [], rejectedArticles: [], warnings: [], status: 'ok' })),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn() }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-bag-art-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n\nbody\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({
    feature_id: 'B-4',
    current_phase: 'phase_4b_top_category_draft', phase4b_round: 1,
    jira_labels: ['Personal-View'], jira_components: ['BCDA'],
    feature_summary: 'Convert shortcut', feature_description: 'click and save',
  }, null, 2))
  return dir
}

describe('runPhase4_5 — xf_feature_keyword_bag.json (spec red test #12)', () => {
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

  it('writes xf_feature_keyword_bag.json with per-source token_count_before_dedupe (red #12)', async () => {
    await runPhase4_5('B-4', runDir)
    const bagPath = join(runDir, 'xf_feature_keyword_bag.json')
    expect(existsSync(bagPath)).toBe(true)
    const bag = JSON.parse(readFileSync(bagPath, 'utf8'))
    expect(bag.schema_version).toBe(1)
    expect(bag.feature_key).toBe('B-4')
    expect(Array.isArray(bag.keywords)).toBe(true)
    expect(bag.keyword_count).toBe(bag.keywords.length)
    expect(bag.sources_used.map(s => s.source)).toEqual([
      'jira_labels', 'jira_components', 'source_family_analysis',
      'feature_summary', 'feature_description', 'phase4b_draft', 'coverage_ledger',
    ])
    for (const s of bag.sources_used) {
      expect(typeof s.token_count_before_dedupe).toBe('number')
    }
  })
})
