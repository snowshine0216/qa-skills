import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../lib/xfCatalogPreflight.mjs', () => ({
  reindexXfCatalog: vi.fn(() => { throw new Error('preflight must not be called when audit is disabled') }),
}))

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-disabled-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'BCDA-1', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1 }, null, 2))
  return dir
}

describe('runPhase4_5 — disabled path (AC-T-14, AC-WIRE-4, AC-ENV-5, spec § Default-On Audit)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('FQPO_XF_AUDIT_ENABLED=false → no XF artifacts, no draft modification', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_audit_summary.json'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_injections.md'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_feature_keyword_bag.json'))).toBe(false)
  })

  it('FQPO_XF_AUDIT_ENABLED=true + FQPO_XF_AUDIT_DISABLED_BY_CLI=true → no-op', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI = 'true'
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(false)
  })

  it('advances state.task.current_phase even on no-op', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    await runPhase4_5('BCDA-1', runDir)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.current_phase).toBe('phase_4_5_xf_audit')
  })

  it('AC-ENV-5: cost_events.jsonl is NOT written when XF audit is explicitly disabled', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'false'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'cost_events.jsonl'))).toBe(false)
  })
})
