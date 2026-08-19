import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LegacyBackedgeMigrationError } from '../../lib/reviewLoop/legacyBackedgeMigration.mjs'
import { decidePhaseLifecycle, resolveLifecycleAttempt, resolveTraceAttempt } from '../../lib/workflowState/phaseLifecycle.mjs'

describe('phase lifecycle preflight', () => {
  it('skips a phase already past its gate with no rerun request', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase3',
      task: { current_phase: 'phase_4a_subcategory_draft', return_to_phase: null },
      openAttempt: null,
    })).toEqual({ action: 'skip', attempt: 1 })
  })

  it('opens the next round-tracked attempt when no attempt is active', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase4b',
      task: { current_phase: 'phase_4a_subcategory_draft', phase4b_round: 1 },
      openAttempt: null,
    })).toEqual({ action: 'open', attempt: 2 })
  })

  it('resumes an active open round instead of advancing', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase4b',
      task: { current_phase: 'phase_4a_subcategory_draft', phase4b_round: 1 },
      openAttempt: 2,
    })).toEqual({ action: 'resume', attempt: 2 })
  })

  it('does not reopen a prior review phase from an untyped legacy target', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase5a',
      task: {
        current_phase: 'phase_6_quality_refactor',
        return_to_phase: 'phase5a',
        phase5a_round: 2,
      },
      openAttempt: null,
    })).toEqual({ action: 'skip', attempt: 3 })
  })

  it('keeps an untyped same-phase review self-loop compatible', () => {
    expect(decidePhaseLifecycle({ phaseId: 'phase5a', task: { current_phase: 'phase_5a_review_refactor', return_to_phase: 'phase5a' } }).action).toBe('open')
  })

  it('does not reopen Phase 5a from a Phase 5b transition', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase5a',
      task: {
        current_phase: 'phase_5b_checkpoint_refactor',
        return_to_phase: 'phase5a',
        review_transition: { action: 'halt', currentPhase: 'phase5b', nextPhase: null, reasonCode: 'backward_transition_forbidden' },
      },
    }).action).toBe('skip')
  })

  it('keeps Phase 5a closed after the legacy boundary was revalidated', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase5a',
      task: {
        current_phase: 'phase_5b_checkpoint_refactor',
        return_to_phase: 'phase5b',
        review_transition: { action: 'self_loop', currentPhase: 'phase5b', nextPhase: 'phase5b' },
        legacy_review_backedge_migration: { schema_version: 1, status: 'boundary_revalidated' },
        phase5a_round: 5,
      },
    })).toEqual({ action: 'skip', attempt: 6 })
  })

  it('reopens phase7 when its reached gate is a persisted blocked halt', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase7',
      task: {
        current_phase: 'phase_7_finalization',
        overall_status: 'blocked',
        terminal: { status: 'blocked', phase_id: 'phase7' },
      },
      openAttempt: null,
    })).toEqual({ action: 'open', attempt: 1 })
  })

  it('still skips phase7 after successful finalization', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase7',
      task: { current_phase: 'phase_7_finalization', overall_status: 'completed' },
      openAttempt: null,
    })).toEqual({ action: 'skip', attempt: 1 })
  })

  it('uses attempt 1 for non-round phases', () => {
    expect(resolveLifecycleAttempt({ phaseId: 'phase3', task: { phase3_round: 9 }, openAttempt: null })).toBe(1)
  })
})

describe('resolveTraceAttempt', () => {
  it('does not convert a typed legacy migration failure into attempt 1', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'trace-attempt-legacy-integrity-'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      current_phase: 'phase_5b_checkpoint_refactor',
      return_to_phase: 'phase5a',
      phase5a_round: 5,
      phase5b_round: 1,
    }))
    try {
      await expect(resolveTraceAttempt(runDir, 'phase5a')).rejects.toBeInstanceOf(LegacyBackedgeMigrationError)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
