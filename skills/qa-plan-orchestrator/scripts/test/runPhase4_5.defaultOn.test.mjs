import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({ articles: [], rejectedArticles: [], warnings: [], status: 'ok' })),
}))
vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn() }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { reindexXfCatalog } from '../lib/xfCatalogPreflight.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-defon-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'B-1', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: [], jira_components: [] }, null, 2))
  return dir
}

describe('runPhase4_5 — default-on retrieval (spec red test #10)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    delete process.env.FQPO_XF_AUDIT_ENABLED
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    reindexXfCatalog.mockClear()
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('with unset FQPO_XF_AUDIT_ENABLED, calls reindex AND retrieval (does NOT short-circuit)', async () => {
    await runPhase4_5('B-1', runDir)
    expect(reindexXfCatalog).toHaveBeenCalled()
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(true)
  })
})
