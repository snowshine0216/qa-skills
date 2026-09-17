import { describe, expect, it } from 'vitest'
import { renderSourceObservations } from '../../../../static/origins/observations.mjs'
import { renderFindings } from '../../../../static/render-findings.mjs'

const EARLIER = ['BCDA-8111', 'BCDA-8112', 'BCDA-9507', 'BCED-4705', 'BCIN-6936', 'BCIN-6968']

const observation = Object.freeze({
  id: 'source-observation:25.12:earlier-release',
  claimKind: 'source-observation',
  status: 'supported-observation',
  scope: {
    kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release',
    populationIds: Array.from({ length: 67 }, (_, index) => `ID-${index}`),
  },
  contributorIds: EARLIER,
  unknownIds: Array.from({ length: 58 }, (_, index) => `U-${index}`),
  supportedCount: 6,
  unknownCount: 58,
  total: 67,
  knownOrigin: 9,
  reviewed: 10,
  supportingEvidence: [],
  contradictingEvidence: [],
  limitations: ['supporting-evidence-not-collected'],
  nextCheck: null,
})

describe('renderSourceObservations', () => {
  it('renders a source-only observation without comparative claims', () => {
    const html = renderSourceObservations([observation])
    expect(html).toMatch(/data-source-observation/)
    expect(html).toMatch(/data-observation-origin="earlier-release"/)
    expect(html).toMatch(/data-observation-report-build="25.12"/)
    expect(html).toMatch(/BCDA-9507/)
    expect(html).toMatch(/>67</)
    expect(html).toMatch(/known origin 9/)
    expect(html).not.toMatch(/data-family-id|riskRatio|fam-width/)
  })

  it('composes descriptive rows separately from comparative findings', () => {
    const html = renderFindings(
      [{ familyId: 'fam-width', claimKind: 'association', nEligible: 4, riskDifference: 1, riskRatio: 2 }],
      [observation],
    )
    const descriptive = html.indexOf('data-source-observation')
    const comparative = html.indexOf('data-findings')
    expect(descriptive).toBeGreaterThan(-1)
    expect(comparative).toBeGreaterThan(descriptive)
    expect(html).toMatch(/data-family-id="fam-width"/)
  })

  it('shows retained contributor ids and scope limitation without a fake origin filter', () => {
    const html = renderSourceObservations([{
      ...observation,
      scope: { populationIds: observation.scope.populationIds },
      limitations: ['origin-filter-unavailable'],
    }])
    expect(html).toMatch(/BCDA-9507/)
    expect(html).toMatch(/origin-filter-unavailable/)
    expect(html).not.toMatch(/data-observation-origin="/)
  })
})
