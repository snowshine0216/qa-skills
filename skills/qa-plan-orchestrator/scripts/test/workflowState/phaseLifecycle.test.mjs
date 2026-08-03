import { describe, expect, it } from 'vitest'
import { decidePhaseLifecycle, resolveLifecycleAttempt } from '../../lib/workflowState/phaseLifecycle.mjs'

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

  it('opens rerun-requested phases even when current phase is later', () => {
    expect(decidePhaseLifecycle({
      phaseId: 'phase5a',
      task: {
        current_phase: 'phase_6_quality_refactor',
        return_to_phase: 'phase5a',
        phase5a_round: 2,
      },
      openAttempt: null,
    })).toEqual({ action: 'open', attempt: 3 })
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
