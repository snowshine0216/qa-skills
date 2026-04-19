import { describe, it, expect } from 'vitest'
import { renderFailureReport } from '../failureReport.mjs'

describe('renderFailureReport', () => {
  const baseInput = {
    phaseId: 'phase4a',
    featureId: 'BCIN-7289',
    maxRounds: 3,
    rounds: [
      { round: 1, ok: false, validators: [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['user_facing draft missing a journey synthesis table'] },
        { name: 'phase4a_draft', ok: false, failures: ['Generic expected-result wording found; excerpt: - The editor remains usable'] },
      ] },
      { round: 2, ok: false, validators: [
        { name: 'phase4a_draft', ok: false, failures: ['Generic expected-result wording found; excerpt: - Ensure it works end-to-end'] },
      ] },
      { round: 3, ok: false, validators: [
        { name: 'phase4a_journey_synthesis_table', ok: false, failures: ['still missing table'] },
      ] },
    ],
  }

  it('renders why-failed sections for every round', () => {
    const md = renderFailureReport(baseInput)
    expect(md).toMatch(/# Phase4a failure report — `BCIN-7289`/)
    expect(md).toMatch(/All 3 rounds failed/)
    expect(md).toMatch(/### Round 1/)
    expect(md).toMatch(/### Round 2/)
    expect(md).toMatch(/### Round 3/)
    expect(md).toMatch(/phase4a_journey_synthesis_table.*missing a journey synthesis table/s)
    expect(md).toMatch(/- Ensure it works end-to-end/)
  })

  it('dedupes enhancement suggestions across rounds in the how-to-enhance section', () => {
    const md = renderFailureReport(baseInput)
    const suggestions = md.split('## How to enhance')[1].split('## Artifacts')[0]
    const journeyCount = (suggestions.match(/phase4a_journey_synthesis_table/g) || []).length
    const draftCount = (suggestions.match(/phase4a_draft/g) || []).length
    expect(journeyCount).toBe(1)
    expect(draftCount).toBe(1)
  })

  it('lists every round draft in the artifacts section', () => {
    const md = renderFailureReport(baseInput)
    const artifacts = md.split('## Artifacts')[1]
    expect(artifacts).toMatch(/drafts\/qa_plan_phase4a_r1\.md/)
    expect(artifacts).toMatch(/drafts\/qa_plan_phase4a_r2\.md/)
    expect(artifacts).toMatch(/drafts\/qa_plan_phase4a_r3\.md/)
    expect(artifacts).toMatch(/context\/phase4a_round_feedback\.md/)
    expect(artifacts).toMatch(/eval\/phase4a\.json/)
  })

  it('handles a single failing round when maxRounds=1', () => {
    const md = renderFailureReport({
      ...baseInput,
      maxRounds: 1,
      rounds: [baseInput.rounds[0]],
    })
    expect(md).toMatch(/All 1 round/)
    expect(md).toMatch(/### Round 1/)
    expect(md).not.toMatch(/### Round 2/)
  })
})
