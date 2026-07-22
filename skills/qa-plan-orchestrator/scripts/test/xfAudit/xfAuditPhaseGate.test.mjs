// Characterization tests for the phase-4.5 short-circuit gate extracted out
// of runPhase4_5.mjs (batch-6): "already complete" and "disabled via env" are
// the two paths that must return WITHOUT ever reaching reservoir retrieval or
// auditor dispatch. Real loadState/saveState round-trip (minimum mocks) —
// mirrors scripts/test/cliMatrix.runPhase4_5.test.mjs's seedRunDir fixture.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { shortCircuitXfAudit } from '../../lib/xfAudit/xfAuditPhaseGate.mjs'

const PHASE_GATE = 'phase_4_5_xf_audit'

let dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seedRunDir(featureId, taskOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'xf-gate-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, ...taskOverrides }, null, 2))
  writeFileSync(join(runDir, 'run.json'), '{}')
  return runDir
}

describe('shortCircuitXfAudit', () => {
  it('already past the gate, no rerun requested: returns true, prints the marker, does not save state', async () => {
    const featureId = 'TEST-GATE-1'
    const runDir = seedRunDir(featureId, { current_phase: 'phase_5a_review_refactor' })
    const state = await loadState(featureId, runDir)
    const before = readFileSync(join(runDir, 'task.json'), 'utf8')
    const logs = []
    const handled = await shortCircuitXfAudit({ task: state.task, state, PHASE_GATE, log: (m) => logs.push(m) })
    expect(handled).toBe(true)
    expect(logs).toEqual(['PHASE_ALREADY_COMPLETE: phase4_5'])
    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(before)
  })

  it('already past the gate but return_to_phase === phase4_5: returns false (rerun continues)', async () => {
    const featureId = 'TEST-GATE-2'
    const runDir = seedRunDir(featureId, { current_phase: 'phase_5a_review_refactor', return_to_phase: 'phase4_5' })
    const state = await loadState(featureId, runDir)
    const handled = await shortCircuitXfAudit({ task: state.task, state, PHASE_GATE, log: () => {} })
    expect(handled).toBe(false)
  })

  it('not yet past the gate: returns false, no side effects', async () => {
    const featureId = 'TEST-GATE-3'
    const runDir = seedRunDir(featureId, { current_phase: 'phase_4b_top_category_draft' })
    const state = await loadState(featureId, runDir)
    const handled = await shortCircuitXfAudit({ task: state.task, state, PHASE_GATE, log: () => {} })
    expect(handled).toBe(false)
  })

  it('disabled via FQPO_XF_AUDIT_ENABLED=false: returns true, stamps current_phase, saves state, prints both markers', async () => {
    const featureId = 'TEST-GATE-4'
    const runDir = seedRunDir(featureId, { current_phase: 'phase_4b_top_category_draft' })
    const state = await loadState(featureId, runDir)
    const logs = []
    const handled = await shortCircuitXfAudit({
      task: state.task, state, PHASE_GATE, env: { FQPO_XF_AUDIT_ENABLED: 'false' }, log: (m) => logs.push(m),
    })
    expect(handled).toBe(true)
    expect(logs[0]).toContain('[phase4.5] disabled (FQPO_XF_AUDIT_ENABLED=false); skipping')
    expect(logs[1]).toBe('PHASE_4_5_COMPLETE')
    const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(saved.current_phase).toBe(PHASE_GATE)
  })

  it('disabled via CLI flag (FQPO_XF_AUDIT_DISABLED_BY_CLI=true): also short-circuits', async () => {
    const featureId = 'TEST-GATE-5'
    const runDir = seedRunDir(featureId, { current_phase: 'phase_4b_top_category_draft' })
    const state = await loadState(featureId, runDir)
    const handled = await shortCircuitXfAudit({
      task: state.task, state, PHASE_GATE, env: { FQPO_XF_AUDIT_DISABLED_BY_CLI: 'true' }, log: () => {},
    })
    expect(handled).toBe(true)
  })
})
