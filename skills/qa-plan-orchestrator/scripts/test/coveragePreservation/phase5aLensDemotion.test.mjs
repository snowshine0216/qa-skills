import { describe, it, expect } from 'vitest'
import { validateCoverageCompletenessLensAudit } from '../../lib/reviewContracts/qaPlanValidators.mjs'
import { resolveExhaustiveDraft } from '../../lib/promptDrafting/exhaustiveDraftEnv.mjs'

// Mirrors the postValidatePhase5a decision: overBudget is only computed on the LEGACY path.
function lensOverBudget(env, draftContent, priorityBudget, isOver) {
  return resolveExhaustiveDraft(env) ? false : isOver
}

describe('phase5a lens demotion flag-gate (RD-Q5)', () => {
  // A review-notes fixture with one failing lens row and NO paired BF-LENS row.
  const reviewNotes = [
    '## Coverage Completeness Lens Audit',
    '| lens_id | lens_name | applicable | evidence | gap_summary | status |',
    '| --- | --- | --- | --- | --- | --- |',
    '| SET_MEMBERSHIP | Set membership | yes | CT1 | missing none-in variant | fail |',
    '| NEGATIVE_VISIBILITY | Negative visibility | no | n/a — no new affordance | | n/a |',
    '| INTERNAL_MODEL_PARITY | Internal model | no | n/a | | n/a |',
    '| COMPOSITION_MATRIX | Composition | no | n/a | | n/a |',
    '| PATH_PARITY | Path parity | no | n/a | | n/a |',
    '| UNIT_VS_CONTAINER | Unit vs container | no | n/a | | n/a |',
    '| CROSS_BOUNDARY_REF_CLEARING | Cross boundary | no | n/a | | n/a |',
    '| NEGATIVE_OF_POSITIVE | Negative of positive | no | n/a | | n/a |',
    '| CROSS_REF_FAMILY_ENUMERATION | Cross ref family | no | n/a | | n/a |',
    '## Blocking Findings',
    '| id | detail |',
  ].join('\n')

  it('flag-ON: unpaired failing lens is BLOCKING regardless of budget', () => {
    const overBudget = lensOverBudget({ FQPO_EXHAUSTIVE_DRAFT: '1' }, 'draft', { budget: 1 }, true)
    const res = validateCoverageCompletenessLensAudit(reviewNotes, { overBudget })
    expect(res.ok).toBe(false)
    expect(res.failures.join(' ')).toMatch(/BF-LENS-SET_MEMBERSHIP/)
  })
  it('flag-OFF over budget: same unpaired failing lens DEMOTES to advisory (legacy byte-equivalence)', () => {
    const overBudget = lensOverBudget({}, 'draft', { budget: 1 }, true)
    const res = validateCoverageCompletenessLensAudit(reviewNotes, { overBudget })
    expect(res.ok).toBe(true)
    expect(res.warnings.join(' ')).toMatch(/advisory/)
  })
})
