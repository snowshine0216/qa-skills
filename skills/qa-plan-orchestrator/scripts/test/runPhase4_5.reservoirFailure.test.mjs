import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(),
}))

vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return {
    ...actual,
    runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on failed reservoir') }),
  }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { loadRelevantKnowledge } from '../../../../lib/wiki-retrieval.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-failure-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n\n## EndToEnd\n- E\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({
    feature_id: 'BCDA-2', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1,
    jira_labels: ['x'], jira_components: ['y'],
  }, null, 2))
  return dir
}

describe('runPhase4_5 — reservoir failure surfacing (AC-SRR, AC-EMIT, AC-T-2..5)', () => {
  let runDir, savedEnv, stderrSpy

  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    delete process.env.FQPO_XF_RESERVOIR_OPTIONAL
    delete process.env.DEBUG
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    process.env = savedEnv
    stderrSpy.mockRestore()
    loadRelevantKnowledge.mockReset()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('TIMEOUT thrower → reservoir_status=failed, category=TIMEOUT, source=retrieve_threw (AC-SRR-1, AC-EMIT-2, AC-T-2)', async () => {
    const err = Object.assign(new Error('connection timed out'), { code: 'ETIMEDOUT' })
    loadRelevantKnowledge.mockRejectedValueOnce(err)
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure).toEqual({
      category: 'TIMEOUT',
      message: 'connection timed out',
      source: 'retrieve_threw',
    })
    expect(audit.reservoir_size).toBe(0)
    expect(audit.verdicts).toEqual([])
    expect(audit.schema_version).toBe(1)
  })

  it('PARSE_ERROR thrower → category=PARSE_ERROR (AC-T-2)', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(new SyntaxError('Unexpected token } in JSON'))
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.category).toBe('PARSE_ERROR')
  })

  it('PROGRAMMING_ERROR thrower → category=PROGRAMMING_ERROR (AC-T-2)', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(new TypeError('x is not a function'))
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.category).toBe('PROGRAMMING_ERROR')
  })

  it("facade returns status='unavailable' → reservoir_status=failed, category=MISSING, source=retrieval_returned_unavailable (AC-SRR-3, AC-T-2)", async () => {
    loadRelevantKnowledge.mockResolvedValueOnce({
      articles: [], rejectedArticles: [], warnings: ['catalog missing'], status: 'unavailable',
    })
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure).toEqual({
      category: 'MISSING',
      message: 'catalog missing',
      source: 'retrieval_returned_unavailable',
    })
  })

  it('writes one stderr line matching the [phase4.5] format (AC-SRR-2, AC-T-3)', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: 'ETIMEDOUT' }))
    await runPhase4_5('BCDA-2', runDir)
    const stderrCalls = stderrSpy.mock.calls.map(args => String(args[0]))
    const matched = stderrCalls.find(s => /^\[phase4\.5\] reservoir retrieval failed \(category=[A-Z_]+\): /.test(s))
    expect(matched).toBeDefined()
    expect(matched).toContain('category=TIMEOUT')
    expect(matched).toContain('boom')
  })

  it('FQPO_XF_RESERVOIR_OPTIONAL=1 → reservoir_status=empty, no failure key, no stderr (AC-SRR-5, AC-ENV-2, AC-T-4)', async () => {
    process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'
    loadRelevantKnowledge.mockRejectedValueOnce(new TypeError('would be PROGRAMMING_ERROR'))
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('empty')
    expect('reservoir_failure' in audit).toBe(false)
    const warnLines = stderrSpy.mock.calls
      .map(args => String(args[0]))
      .filter(s => s.includes('[phase4.5] reservoir retrieval failed'))
    expect(warnLines).toEqual([])
  })

  it("success path with zero articles writes reservoir_status='empty' (AC-EMIT-1, AC-T-5)", async () => {
    loadRelevantKnowledge.mockResolvedValueOnce({
      articles: [], rejectedArticles: [], warnings: [], status: 'ok',
    })
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('empty')
    expect('reservoir_failure' in audit).toBe(false)
  })

  it('refreshes artifact lookup after the handled failed-reservoir branch writes its draft', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }))
    await runPhase4_5('BCDA-2', runDir)
    const lookup = readFileSync(join(runDir, 'context', 'artifact_lookup_BCDA-2.md'), 'utf8')
    expect(lookup).toContain('`drafts/qa_plan_phase4_5_r1.md`')
  })
})
