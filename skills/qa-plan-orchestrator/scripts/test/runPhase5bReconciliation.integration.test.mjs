// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase5bReconciliation } from '../lib/runPhase5bReconciliation.mjs'

let workdir, runDir, outputDir, oldEnabled
beforeEach(() => {
  workdir = mkdtempSync(join(tmpdir(), 'rec-int-'))
  runDir = join(workdir, 'run')
  outputDir = join(workdir, 'output', 'qa-plan-orchestrator', 'TEST-INT-1')
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  oldEnabled = process.env.FQPO_XF_AUDIT_ENABLED
  process.env.FQPO_XF_AUDIT_ENABLED = 'true'
  delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
  // Override the QPO output base via env (see runPhase5bReconciliation impl).
  process.env.FQPO_OUTPUT_BASE = join(workdir, 'output')
})
afterEach(() => {
  rmSync(workdir, { recursive: true, force: true })
  process.env.FQPO_XF_AUDIT_ENABLED = oldEnabled
  delete process.env.FQPO_OUTPUT_BASE
})

const audit = {
  schema_version: 1,
  feature_key: 'TEST-INT-1',
  reservoir_size: 3,
  verdicts: [
    { pattern_id: 'xf_removed_tag', verdict: 'APPLIED', target_category: 'Core Functional Flows', reasoning: ['r'],
      scenarios: [{ title: '[XF-xf_removed_tag] gone1' }, { title: '[XF-xf_removed_tag] gone2' }] },
    { pattern_id: 'xf_survivor_tag', verdict: 'APPLIED', target_category: 'Core Functional Flows', reasoning: ['r'],
      scenarios: [{ title: '[XF-xf_survivor_tag] survives' }] },
    { pattern_id: 'xf_cc_tag', verdict: 'APPLIED', target_category: 'cross-cut AC', reasoning: ['r'],
      cross_cut_attachments: [{ scenario_match_pattern: 'foo', anchor_target: 'xf-xf_cc_tag' }],
      scenarios: [] },
  ],
}

const mergedDraft = `# Feature QA Plan (TEST-INT-1)\n\n## Core Functional Flows\n* P1 [XF-xf_survivor_tag] survives\n\n## Journey Synthesis Table\n| j | h | i | r | e | n |\n| --- | --- | --- | --- | --- | --- |\n| j1 | a | — | — | e | — |\n`

const priorSummary = {
  schema_version: 1,
  reservoir_size: 3,
  applied: 3,
  already_covered: 0,
  skipped: 0,
  overridden_by_review: 0,
  scenarios_injected: 3,
  cross_cut_bullets_attached: 1,
  wall_clock_ms: 1500,
  verdict_drift_count: 0,
}

describe('runPhase5bReconciliation full integration (AC-WIRE-1..3, AC-FEEDBACK-*, AC-T-12)', () => {
  it('flips the all_removed pattern, writes jsonl, rewrites xf_audit.json + summary, sibling draft', async () => {
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(audit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)
    const checkpointDeltaPath = join(runDir, 'context', 'checkpoint_delta_TEST-INT-1_phase5b_r1.md')
    writeFileSync(checkpointDeltaPath, '## Removed XF Injections\n- [XF-xf_removed_tag] — duplicate after review\n')

    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    const result = await runPhase5bReconciliation('TEST-INT-1', runDir, {
      draftPath,
      state,
      checkpointDeltaPath,
    })

    // (a) feedback jsonl has one row for the removed pattern.
    const jsonl = readFileSync(join(outputDir, 'xf_audit_feedback.jsonl'), 'utf8')
    const lines = jsonl.split('\n').filter(Boolean)
    expect(lines.length).toBe(1)
    expect(JSON.parse(lines[0])).toMatchObject({
      pattern_id: 'xf_removed_tag',
      original_verdict: 'APPLIED',
      post_review_verdict: 'OVERRIDDEN_BY_REVIEW',
      reviewer_note: 'duplicate after review',
    })

    // (b) xf_audit.json rewritten with flipped verdict.
    const updatedAudit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(updatedAudit.verdicts.find(v => v.pattern_id === 'xf_removed_tag').verdict).toBe('OVERRIDDEN_BY_REVIEW')
    expect(updatedAudit.verdicts.find(v => v.pattern_id === 'xf_survivor_tag').verdict).toBe('APPLIED')
    expect(updatedAudit.verdicts.find(v => v.pattern_id === 'xf_cc_tag').verdict).toBe('APPLIED')

    // (c) summary updated.
    const updatedSummary = JSON.parse(readFileSync(join(runDir, 'xf_audit_summary.json'), 'utf8'))
    expect(updatedSummary.overridden_by_review).toBe(1)
    expect(updatedSummary.wall_clock_ms).toBe(1500) // preserved (AC-SUMMARY-3)
    expect(updatedSummary.verdict_drift_count).toBe(0) // preserved

    // (d) sibling reconciled draft exists.
    const reconciledPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1_reconciled.md')
    expect(existsSync(reconciledPath)).toBe(true)
    const reconciledContent = readFileSync(reconciledPath, 'utf8')
    expect(reconciledContent).toMatch(/### Overridden by review/)
    expect(reconciledContent).toMatch(/\[XF-xf_removed_tag\]/)
    expect(existsSync(`${reconciledPath}.accepted.json`)).toBe(true)

    // (e) state.task.latest_draft_path was updated.
    expect(state.task.latest_draft_path).toBe(reconciledPath)
    expect(result.overriddenCount).toBe(1)
  })

  it('AC-FEEDBACK-4: zero-override path leaves filesystem untouched (no jsonl, no reconciled draft, no rewritten audit)', async () => {
    // Use only the survivor + cross-cut verdicts → zero overrides.
    const noOverrideAudit = { ...audit, reservoir_size: 2, verdicts: audit.verdicts.slice(1) }
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(noOverrideAudit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)

    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    const result = await runPhase5bReconciliation('TEST-INT-1', runDir, { draftPath, state })

    expect(result.overriddenCount).toBe(0)
    expect(existsSync(join(outputDir, 'xf_audit_feedback.jsonl'))).toBe(false)
    const reconciledPath2 = join(runDir, 'drafts', 'qa_plan_phase5b_r1_reconciled.md')
    expect(existsSync(reconciledPath2)).toBe(false)
    expect(state.task.latest_draft_path).toBe(draftPath) // unchanged
  })

  it('AC-P5B-4: when xf_audit_summary write throws, state.latest_draft_path is NOT mutated', async () => {
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(audit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)

    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    const originalDraftPath = state.task.latest_draft_path

    // Spy on writeJsonAtomic — the SECOND invocation is the xf_audit_summary write
    // (the first is xf_audit.json overwrite). Throw on the second to simulate ENOSPC
    // mid-reconciliation; we then assert state was not mutated.
    const jsonIo = await import('../../../../lib/json-io.mjs')
    let callIndex = 0
    const realWriteJsonAtomic = jsonIo.writeJsonAtomic
    const spy = vi.spyOn(jsonIo, 'writeJsonAtomic').mockImplementation(async (...args) => {
      callIndex += 1
      if (callIndex === 2) {
        throw new Error('synthetic ENOSPC on xf_audit_summary.json')
      }
      return realWriteJsonAtomic(...args)
    })

    await expect(
      runPhase5bReconciliation('TEST-INT-1', runDir, { draftPath, state })
    ).rejects.toThrow(/synthetic ENOSPC on xf_audit_summary.json/)

    spy.mockRestore()

    // The whole point of AC-P5B-4: state.task.latest_draft_path was NOT advanced
    // to the _reconciled.md path because the assignment is downstream of the
    // failing await. Caller's saveState (postValidatePhase5b) would persist the
    // pre-reconciliation path on resume.
    expect(state.task.latest_draft_path).toBe(originalDraftPath)
    expect(existsSync(`${draftPath.replace(/\.md$/, '_reconciled.md')}.accepted.json`)).toBe(false)
  })

  it('AC-P5B-5: leaves no *.tmp.* files anywhere under runDir after successful reconciliation', async () => {
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(audit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)
    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    await runPhase5bReconciliation('TEST-INT-1', runDir, { draftPath, state })

    const { readdirSync } = await import('node:fs')
    const all = readdirSync(runDir, { recursive: true })
    const leftovers = all.filter(p => String(p).includes('.tmp.'))
    expect(leftovers).toEqual([])
  })
})
