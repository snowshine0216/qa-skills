import { describe, it, expect } from 'vitest'
import {
  parseRoundFromDraftPath,
  validateRoundProgression,
  validatePhase5aAcceptanceGate,
} from '../../lib/reviewContracts/phase5aAcceptanceGateContract.mjs'

// Focused unit tests for the phase5a acceptance-gate contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 56-line validatePhase5aAcceptanceGate).
// Imported from physical home, not the facade.

describe('parseRoundFromDraftPath', () => {
  it('parses the round number from a draft filename', () => {
    expect(parseRoundFromDraftPath('phase5a_review_notes_FEAT-1_r3.md')).toBe(3)
  })

  it('returns 0 when there is no round suffix', () => {
    expect(parseRoundFromDraftPath('no_round_here.md')).toBe(0)
  })
})

describe('validateRoundProgression', () => {
  it('fails when the round cannot be determined', () => {
    const result = validateRoundProgression({ phaseId: 'phase5a', producedDraftPath: 'no_round.md' })
    expect(result.ok).toBe(false)
  })

  it('fails when a rerun does not advance beyond round 1', () => {
    const result = validateRoundProgression({
      task: { rerun_active_for_phase: 'phase5a' },
      phaseId: 'phase5a',
      producedDraftPath: 'draft_r1.md',
    })
    expect(result.failures.some((f) => f.includes('advancing beyond r1'))).toBe(true)
  })

  it('passes a fresh (non-rerun) first-round draft', () => {
    const result = validateRoundProgression({ phaseId: 'phase5a', producedDraftPath: 'draft_r1.md' })
    expect(result.ok).toBe(true)
  })
})

describe('validatePhase5aAcceptanceGate', () => {
  const acceptDelta = '## Verdict After Refactor\n- accept'

  it('blocks accept while coverage-preservation rows remain rewrite_required', () => {
    const reviewNotes = '## Coverage Preservation Audit\n| Top > Scenario | preserved | rewrite_required | ctx | rewrite_required | needs work |'
    const result = validatePhase5aAcceptanceGate(reviewNotes, acceptDelta)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('coverage-preservation items remain rewrite_required')
  })

  it('blocks accept while round-integrity findings remain unresolved', () => {
    const result = validatePhase5aAcceptanceGate('', acceptDelta, ['round drifted'])
    expect(result.failures[0]).toContain('round-integrity findings remain unresolved')
  })

  it('allows return phase5a even with unresolved round-integrity findings', () => {
    const returnDelta = '## Verdict After Refactor\n- return phase5a'
    const result = validatePhase5aAcceptanceGate('', returnDelta, ['round drifted'])
    expect(result.ok).toBe(true)
  })

  it('blocks accept while an AF-* advisory finding remains unresolved', () => {
    const reviewNotes = '## Advisory Findings\n### AF-1 Something to check'
    const result = validatePhase5aAcceptanceGate(reviewNotes, acceptDelta)
    expect(result.failures.some((f) => f.includes('advisory findings remain unresolved'))).toBe(true)
  })

  it('blocks accept until the shared foundational readiness contract passes', () => {
    const result = validatePhase5aAcceptanceGate('', acceptDelta, [], {
      foundationalReadinessFailures: ['standard_checklist_shape: missing Platform'],
    })

    expect(result.failures).toContain(
      'Phase 5a cannot return accept until foundational readiness passes: standard_checklist_shape: missing Platform'
    )
  })
})
