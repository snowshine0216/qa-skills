// Characterization tests for the audit-finalization leaf extracted out of
// runPhase4_5.mjs (batch-6): applies the validated auditJson to the draft,
// writes the new phase4_5 draft, writes the telemetry summary, and emits
// invariants.json. Preserves the D6-recorded-but-unfixed dead
// PHASE_4_5_TRANSFORM_FAILED throw verbatim (see
// docs/2026-07-19-qa-plan-orchestrator-module-decomposition/discovered-defects.md
// D3) — it is unreachable through this entrypoint (transformed.errors can
// never be non-empty once validateAuditShape already passed on the same
// (auditJson, reservoir) pair one step earlier), so this file has no test for
// the throw actually firing; only that the source line survives verbatim.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { finalizeXfAuditDraft } from '../../lib/xfAudit/finalizeXfAuditDraft.mjs'

let dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function tempDir(prefix) {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}

const RESERVOIR = [{
  pattern_id: 'xf_universal_test_pattern',
  title: 'Universal test pattern',
  applies_when: 'always',
  scenario_template: 'Do the thing.',
  target_category: 'Core Functional Flows',
}]

const AUDIT_JSON = {
  schema_version: 1,
  feature_key: 'TEST-FINALIZE-1',
  reservoir_size: 1,
  reservoir_status: 'ok',
  verdicts: [{ pattern_id: 'xf_universal_test_pattern', verdict: 'SKIPPED', target_category: 'Core Functional Flows', reason: 'out-of-scope per draft §Test: n/a' }],
}

describe('finalizeXfAuditDraft', () => {
  it('writes a new phase4_5 draft at the next round, the telemetry summary, and invariants.json', async () => {
    const runDir = tempDir('finalize-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    const result = await finalizeXfAuditDraft({
      runDir, auditJson: AUDIT_JSON, projectedReservoir: RESERVOIR,
      draftMarkdown: '# Plan\n\n## Core Functional Flows\n- existing\n',
      priorXfAuditRaw: null, startedAt: Date.now(), task: {},
    })
    expect(result.round).toBe(1)
    expect(result.draftOutPath).toBe(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'))
    expect(existsSync(result.draftOutPath)).toBe(true)
    expect(existsSync(join(runDir, 'xf_audit_summary.json'))).toBe(true)
    expect(existsSync(join(runDir, 'invariants.json'))).toBe(true)
  })

  it('strips a trailing ## Usage section from the written draft', async () => {
    const runDir = tempDir('finalize-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    const result = await finalizeXfAuditDraft({
      runDir, auditJson: AUDIT_JSON, projectedReservoir: RESERVOIR,
      draftMarkdown: '# Plan\n\n## Core Functional Flows\n- existing\n\n## Usage\n\n- input_tokens: 0\n',
      priorXfAuditRaw: null, startedAt: Date.now(), task: {},
    })
    const draft = readFileSync(result.draftOutPath, 'utf8')
    expect(draft).toContain('# Plan')
    expect(draft).not.toMatch(/^##\s+Usage\s*$/m)
  })

  it('rounds the draft path from task.phase4_5_round', async () => {
    const runDir = tempDir('finalize-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    const result = await finalizeXfAuditDraft({
      runDir, auditJson: AUDIT_JSON, projectedReservoir: RESERVOIR,
      draftMarkdown: '# Plan\n\n## Core Functional Flows\n- existing\n',
      priorXfAuditRaw: null, startedAt: Date.now(), task: { phase4_5_round: 2 },
    })
    expect(result.round).toBe(3)
    expect(result.draftOutPath).toBe(join(runDir, 'drafts', 'qa_plan_phase4_5_r3.md'))
  })

  // D3 (discovered-defects.md): the source line must survive UNCHANGED — this
  // is a source-text pin, not a runtime-reachability test, because the throw
  // is provably unreachable through this entrypoint (see comment above).
  it('D3: the dead PHASE_4_5_TRANSFORM_FAILED throw survives verbatim', () => {
    const src = readFileSync(fileURLToPath(new URL('../../lib/xfAudit/finalizeXfAuditDraft.mjs', import.meta.url)), 'utf8')
    expect(src).toContain("throw new Error(`PHASE_4_5_TRANSFORM_FAILED: ${transformed.errors.join('; ')}`)")
  })
})
