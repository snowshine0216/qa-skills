// Regression test for 002-review finding 1 (BLOCKER / latent AC#3):
// emitEmptyReservoir must always emit invariants.json (empty set),
// so downstream consumers can rely on the file always existing after Phase 4.5.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(async () => ({ ok: true, command: 'noop', exitCode: 0, stdoutExcerpt: '' })),
}))
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(),
}))
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return {
    ...actual,
    runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on empty reservoir') }),
  }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { loadRelevantKnowledge } from '../../../../lib/wiki-retrieval.mjs'

function seedRunDir(featureId = 'BCDA-INV') {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-inv-emit-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n\n## EndToEnd\n- E\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({
    feature_id: featureId,
    current_phase: 'phase_4b_top_category_draft',
    phase4b_round: 1,
    jira_labels: ['x'],
    jira_components: ['y'],
  }, null, 2))
  return dir
}

describe('runPhase4_5 — invariants.json emitted on empty/failed reservoir (002-review AC#3)', () => {
  let runDir, savedEnv, stderrSpy

  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    delete process.env.FQPO_XF_RESERVOIR_OPTIONAL
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    process.env = savedEnv
    stderrSpy.mockRestore()
    loadRelevantKnowledge.mockReset()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('emits invariants.json with schema_version:1 and empty invariants when reservoir returns 0 articles (AC#3 empty path)', async () => {
    loadRelevantKnowledge.mockResolvedValueOnce({
      articles: [], rejectedArticles: [], warnings: [], status: 'ok',
    })
    await runPhase4_5('BCDA-INV', runDir)

    expect(existsSync(join(runDir, 'invariants.json'))).toBe(true)
    const inv = JSON.parse(readFileSync(join(runDir, 'invariants.json'), 'utf8'))
    expect(inv.schema_version).toBe(1)
    expect(inv.invariants).toEqual([])
  })

  it('emits invariants.json with schema_version:1 and empty invariants when reservoir retrieval throws (AC#3 failed path)', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))
    await runPhase4_5('BCDA-INV', runDir)

    expect(existsSync(join(runDir, 'invariants.json'))).toBe(true)
    const inv = JSON.parse(readFileSync(join(runDir, 'invariants.json'), 'utf8'))
    expect(inv.schema_version).toBe(1)
    expect(inv.invariants).toEqual([])
  })

  it('emits invariants.json with feature_key matching featureId', async () => {
    loadRelevantKnowledge.mockResolvedValueOnce({
      articles: [], rejectedArticles: [], warnings: [], status: 'ok',
    })
    await runPhase4_5('BCDA-INV', runDir)

    const inv = JSON.parse(readFileSync(join(runDir, 'invariants.json'), 'utf8'))
    expect(inv.feature_key).toBe('BCDA-INV')
  })
})
