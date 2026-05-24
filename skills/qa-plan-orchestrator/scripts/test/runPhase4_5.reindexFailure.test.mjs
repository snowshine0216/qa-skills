import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(),
}))
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(() => { throw new Error('retrieval must not be called when preflight fails') }),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on reindex failure') }) }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { reindexXfCatalog } from '../lib/xfCatalogPreflight.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-reindex-fail-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'B-2', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: [], jira_components: [] }, null, 2))
  return dir
}

describe('runPhase4_5 — reindex failure (spec red test #21)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    delete process.env.FQPO_XF_RESERVOIR_OPTIONAL
    reindexXfCatalog.mockClear()
    reindexXfCatalog.mockResolvedValueOnce({
      ok: false, command: 'node cmd-reindex.mjs /bad', exitCode: 1,
      stderrExcerpt: 'Cannot read knowledge dir', stdoutExcerpt: '',
    })
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes reservoir_status: failed with source catalog_reindex_failed and does NOT dispatch (red #21)', async () => {
    await runPhase4_5('B-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.source).toBe('catalog_reindex_failed')
    expect(audit.reservoir_failure.message).toContain('cmd-reindex.mjs')
    expect(audit.reservoir_failure.message).toContain('exit')
  })

  it('FQPO_XF_RESERVOIR_OPTIONAL=1 does NOT downgrade a reindex failure (red #21 second clause)', async () => {
    process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'
    reindexXfCatalog.mockClear()
    reindexXfCatalog.mockResolvedValueOnce({
      ok: false, command: 'node cmd-reindex.mjs /bad', exitCode: 1,
      stderrExcerpt: 'boom', stdoutExcerpt: '',
    })
    await runPhase4_5('B-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.source).toBe('catalog_reindex_failed')
  })
})
