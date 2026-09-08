import { describe, expect, it } from 'vitest'
import { renderFindingDetail, renderFindings } from '../../../static/render-findings.mjs'
import { renderShell } from '../../../static/render-shell.mjs'

const findings = [
  {
    familyId: 'fam-width',
    claimKind: 'association',
    nEligible: 100,
    riskDifference: 25,
    riskRatio: 6,
    uncertainty: { method: 'wilson-score', riskDifference: { lo: 10.2, hi: 40.1 } },
  },
  {
    familyId: 'fam-sparse',
    claimKind: 'association',
    nEligible: 2,
    riskDifference: null,
    riskRatio: null,
    uncertainty: { status: 'not-estimable', method: 'none-exact-census' },
  },
]

describe('renderFindings', () => {
  it('renders association claims with intervals or not-estimable and never causal wording', () => {
    const html = renderFindings(findings)
    expect(html).toMatch(/data-findings/)
    expect(html).toMatch(/data-family-id="fam-width"/)
    expect(html).toMatch(/data-family-id="fam-sparse"/)
    expect(html).toMatch(/association/)
    expect(html).toMatch(/100/)
    expect(html).toMatch(/25/)
    expect(html).toMatch(/6/)
    expect(html).toMatch(/10\.2/)
    expect(html).toMatch(/40\.1/)
    expect(html).toMatch(/not-estimable/)
    expect(html).not.toMatch(/caused|causal/i)
  })

  it('places findings in main after rca', () => {
    const html = renderShell({
      strip: '',
      split: 'escalated',
      ranks: '',
      releases: '',
      rca: '<section data-rca></section>',
      metrics: '<section data-metrics></section>',
      findings: renderFindings(findings),
      drawer: '',
    })
    const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? ''
    expect(main.indexOf('data-rca')).toBeGreaterThan(-1)
    expect(main.indexOf('data-metrics')).toBeGreaterThan(main.indexOf('data-rca'))
    expect(main.indexOf('data-findings')).toBeGreaterThan(main.indexOf('data-metrics'))
  })
})

describe('renderFindingDetail', () => {
  it('summarizes claimKind, uncertainty, and counterexample ids without names', () => {
    const html = renderFindingDetail({
      familyId: 'fam-width',
      claimKind: 'association',
      uncertainty: { method: 'wilson-score', riskDifference: { lo: 10.2, hi: 40.1 } },
      counterexamples: {
        factorPresentNoEscape: ['chg-present-no-escape'],
        factorAbsentEscape: ['chg-absent-escape'],
      },
    })
    expect(html).toMatch(/data-finding/)
    expect(html).toMatch(/association/)
    expect(html).toMatch(/10\.2/)
    expect(html).toMatch(/chg-present-no-escape/)
    expect(html).toMatch(/chg-absent-escape/)
    expect(html).not.toMatch(/caused|causal/i)
    expect(html).not.toMatch(/Acme|INC|SN\d+/)
  })
})
