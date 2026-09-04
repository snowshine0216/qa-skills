import { describe, expect, it } from 'vitest'
import {
  renderRecommendedOwnership,
  validateTeamRouting,
} from '../../lib/routing/team-routing.mjs'

const sourceEvidence = ['analysis/ownership.md']

describe('validateTeamRouting', () => {
  it('accepts an evidence-backed recommended team while retaining the Jira assignee separately', () => {
    const route = {
      recommendedTeam: 'BCVE Visualization Engineering',
      reason: 'The demonstrated source owner maintains the affected component.',
      evidence: sourceEvidence,
      confidence: 'high',
      alternatives: [{
        team: 'Library Shell',
        reason: 'The source ownership evidence points to the visualization component instead.',
        evidence: ['analysis/ownership.md'],
      }],
      currentAssignee: 'Triage Engineer',
    }

    expect(validateTeamRouting(route)).toEqual({ valid: true, errors: [] })
    expect(renderRecommendedOwnership(route)).toContain('**Recommended team:** BCVE Visualization Engineering')
    expect(renderRecommendedOwnership(route)).toContain('**Current Jira assignee:** Triage Engineer')
  })

  it('rejects a named team without supported reason and evidence', () => {
    expect(validateTeamRouting({
      recommendedTeam: 'Visualization',
      reason: '',
      evidence: [],
      confidence: 'medium',
      alternatives: [],
      currentAssignee: 'Unknown',
    })).toEqual({
      valid: false,
      errors: [
        'a named recommendedTeam requires a substantive reason',
        'a named recommendedTeam requires at least one evidence locator',
      ],
    })
  })

  it('accepts unknown only with a next lookup and renders rejected alternatives deterministically', () => {
    const route = {
      recommendedTeam: 'unknown',
      reason: 'Available signals conflict between the client and service repositories.',
      evidence: ['analysis/ownership.md'],
      confidence: 'unknown',
      alternatives: [{
        team: 'Library',
        reason: 'Component labeling alone does not establish ownership.',
        evidence: ['analysis/ownership.md'],
      }],
      nextLookup: 'Inspect linked feature tickets and CODEOWNERS for the affected source path.',
      currentAssignee: 'unknown',
    }

    expect(validateTeamRouting(route)).toEqual({ valid: true, errors: [] })
    expect(renderRecommendedOwnership(route)).toMatch(/Recommended team:\*\* unknown/)
    expect(renderRecommendedOwnership(route)).toContain('**Next lookup:** Inspect linked feature tickets')
    expect(renderRecommendedOwnership(route)).toContain('**Less appropriate alternatives:**')
  })

  it('rejects unknown routes without a conflicting-evidence reason, evidence, or unknown confidence', () => {
    expect(validateTeamRouting({
      recommendedTeam: 'unknown', reason: '', evidence: [], confidence: 'low', alternatives: [],
      nextLookup: 'Inspect ownership history.', currentAssignee: 'unknown',
    }).errors).toEqual(expect.arrayContaining([
      'unknown recommendedTeam requires a substantive reason',
      'unknown recommendedTeam requires at least one evidence locator',
      'unknown recommendedTeam requires confidence unknown',
    ]))
  })

  it('rejects any invalid evidence entry and non-substantive routing prose', () => {
    expect(validateTeamRouting({
      recommendedTeam: 'Visualization', reason: 'x', evidence: ['analysis/ownership.md', 'unknown'],
      confidence: 'high', alternatives: [{ team: 'Library', reason: ' ', evidence: ['analysis/ownership.md'] }],
      currentAssignee: 'unknown',
    }).errors).toEqual(expect.arrayContaining([
      'a named recommendedTeam requires a substantive reason',
      'a named recommendedTeam requires at least one evidence locator',
      'alternative 1 requires a reason',
    ]))
  })
})
