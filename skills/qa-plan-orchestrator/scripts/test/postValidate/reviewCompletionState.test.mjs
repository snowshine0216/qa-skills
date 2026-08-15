import { describe, expect, it } from 'vitest'
import {
  buildPhase5bCompletionState,
  buildPhase6CompletionState,
} from '../../lib/postValidate/reviewCompletionState.mjs'

describe('review completion state', () => {
  it('builds Phase 5b completion without mutating its input state', () => {
    const state = {
      task: { current_phase: 'phase_5a_review_refactor', phase5b_round: 0 },
      run: { review_completed_at: null },
    }
    const snapshot = structuredClone(state)
    const transition = { action: 'self_loop', currentPhase: 'phase5b', nextPhase: 'phase5b' }

    const next = buildPhase5bCompletionState(state, {
      transition,
      draftPath: '/run/drafts/qa_plan_phase5b_r1.md',
      completedAt: '2026-08-12T00:00:00.000Z',
    })

    expect(state).toEqual(snapshot)
    expect(next.task).not.toBe(state.task)
    expect(next.run).not.toBe(state.run)
    expect(next.task).toMatchObject({
      current_phase: 'phase_5b_checkpoint_refactor', return_to_phase: 'phase5b',
      review_transition: transition, latest_draft_phase: 'phase5b', phase5b_round: 1,
    })
    expect(next.run.review_completed_at).toBe('2026-08-12T00:00:00.000Z')
  })

  it('builds Phase 6 completion and clears review routing without mutating input', () => {
    const state = {
      task: {
        current_phase: 'phase_5b_checkpoint_refactor', return_to_phase: 'phase5b',
        review_transition: { action: 'self_loop', currentPhase: 'phase5b', nextPhase: 'phase5b' },
      },
      run: { refactor_completed_at: null },
    }
    const snapshot = structuredClone(state)

    const next = buildPhase6CompletionState(state, {
      draftPath: '/run/drafts/qa_plan_phase6_r2.md',
      completedAt: '2026-08-12T00:00:00.000Z',
    })

    expect(state).toEqual(snapshot)
    expect(next.task).not.toBe(state.task)
    expect(next.run).not.toBe(state.run)
    expect(next.task).toMatchObject({
      current_phase: 'phase_6_quality_refactor', return_to_phase: null,
      review_transition: null, latest_draft_phase: 'phase6', phase6_round: 2,
    })
    expect(next.run.refactor_completed_at).toBe('2026-08-12T00:00:00.000Z')
  })

  it('keeps an accepted refactor-only repair as the Phase 6 input lineage', () => {
    const state = {
      task: { current_phase: 'phase_5b_checkpoint_refactor', phase5b_round: 0 },
      run: { review_completed_at: null },
    }
    const repaired = '/run/drafts/qa_plan_phase5b_r2_repair_a1.md'

    const next = buildPhase5bCompletionState(state, {
      transition: { action: 'advance', currentPhase: 'phase5b', nextPhase: 'phase6' },
      draftPath: repaired,
      completedAt: '2026-08-12T00:00:00.000Z',
    })

    expect(next.task).toMatchObject({
      latest_draft_path: repaired,
      latest_draft_phase: 'phase5b',
      phase5b_round: 2,
    })
  })
})
