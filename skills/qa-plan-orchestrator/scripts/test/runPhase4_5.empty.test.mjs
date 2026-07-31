import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Mock loadRelevantKnowledge to return empty articles.
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({ articles: [], rejectedArticles: [], warnings: [], status: 'ok' })),
}))

// Mock the dispatcher to assert it is NEVER called on the empty path.
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on empty reservoir') }) }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { runSingleAgent } from '../lib/spawnAgents.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-empty-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n\n## EndToEnd\n- E\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'BCDA-1', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: ['x'], jira_components: ['y'] }, null, 2))
  return dir
}

describe('runPhase4_5 — empty reservoir (AC-T-13, AC-EMPTY-1, AC-EMPTY-2, AC-RETRIEVE-3)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes xf_audit.json with reservoir_size:0, verdicts:[]', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_size).toBe(0)
    expect(audit.verdicts).toEqual([])
    expect(audit.feature_key).toBe('BCDA-1')
    expect(audit.reservoir_status).toBe('empty') // AC-T-7a (item 003)
  })

  it('writes xf_audit_summary.json with all counters at 0', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const sum = JSON.parse(readFileSync(join(runDir, 'xf_audit_summary.json'), 'utf8'))
    expect(sum.reservoir_size).toBe(0)
    expect(sum.applied).toBe(0)
    expect(sum.skipped).toBe(0)
  })

  it('does NOT dispatch the LLM subagent', async () => {
    await runPhase4_5('BCDA-1', runDir)
    expect(runSingleAgent).not.toHaveBeenCalled()
  })

  it('appends Patterns evaluated: 0 to the draft', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const draft = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), 'utf8')
    expect(draft).toContain('Patterns evaluated: 0')
  })

  it('refreshes artifact lookup after the handled empty-reservoir branch writes its draft', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const lookup = readFileSync(join(runDir, 'context', 'artifact_lookup_BCDA-1.md'), 'utf8')
    expect(lookup).toContain('`drafts/qa_plan_phase4_5_r1.md`')
  })

  it('AC-P45-4: leaves no *.tmp.* files anywhere under runDir', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const { readdirSync } = await import('node:fs')
    const all = readdirSync(runDir, { recursive: true })
    const leftovers = all.filter(p => String(p).includes('.tmp.'))
    expect(leftovers).toEqual([])
  })
})
