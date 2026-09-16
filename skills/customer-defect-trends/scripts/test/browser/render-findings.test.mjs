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
  it('renders source observation descriptive association and case mechanism with distinct kind labels member links and named acquisition gaps', () => {
    const readiness = {
      sourceObservations: { status: 'captured', reason: null, sourceDigests: [] },
      associations: { status: 'captured', reason: null, sourceDigests: [] },
      caseMechanisms: { status: 'captured', reason: null, sourceDigests: [] },
    }
    const html = renderFindings({
      sourceObservations: [{
        findingId: 'source-observation:25.12:earlier-release',
        claimKind: 'source-observation',
        supportedCount: 6,
        total: 67,
        contributorIds: ['BCFR-O001'],
        limitations: ['accepted source linkage is descriptive'],
      }],
      findings: [{
        findingId: 'association:golden-scope',
        familyId: 'FAM-ASSOCIATION',
        claimKind: 'association',
        nEligible: 4,
        memberRefs: ['BCFR-A001'],
        limitations: ['not proof of introduction'],
      }],
      caseMechanisms: [{
        findingId: 'introduction:CASE-1',
        familyId: 'FAM-1',
        caseKey: 'CASE-1',
        claimKind: 'introduction',
        proofStatus: 'proven',
        evidenceRefs: ['sha256:proof-one'],
        memberRefs: ['BCFR-M001'],
      }],
      claimReadiness: readiness,
    })
    expect(html).toMatch(/data-claim-kind="source-observation"[\s\S]*Source observation/)
    expect(html).toMatch(/data-claim-kind="association"[\s\S]*Descriptive association/)
    expect(html).toMatch(/data-claim-kind="case-mechanism"[\s\S]*Case mechanism/)
    expect(html).toMatch(/data-member-id="BCFR-O001"/)
    expect(html).toMatch(/data-member-id="BCFR-A001"/)
    expect(html).toMatch(/data-member-id="BCFR-M001"/)
    expect(html).toMatch(/proven/)
    expect(html).not.toMatch(/caused|causal/i)

    const gap = renderFindings({
      sourceObservations: [],
      findings: [],
      caseMechanisms: [],
      claimReadiness: {
        ...readiness,
        caseMechanisms: {
          status: 'not-collected',
          reason: 'proof-search-not-attempted',
          sourceDigests: [],
        },
      },
    })
    expect(gap).toMatch(/proof-search-not-attempted/)
    expect(gap).not.toMatch(/data-claim-kind="case-mechanism"/)
  })

  it('composes origins-API observation widget outside findings while keeping envelope source-observation claim rows', () => {
    const html = renderFindings({
      sourceObservations: [{
        findingId: 'source-observation:envelope',
        claimKind: 'source-observation',
        supportedCount: 1,
        total: 2,
        contributorIds: ['BCFR-E001'],
      }],
      findings: [],
      caseMechanisms: [],
    }, [{
      id: 'source-observation:25.12:earlier-release',
      claimKind: 'source-observation',
      supportedCount: 6,
      unknownCount: 58,
      total: 67,
      knownOrigin: 9,
      reviewed: 10,
      scope: { kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release' },
      contributorIds: ['BCDA-9507'],
      limitations: ['supporting-evidence-not-collected'],
    }])
    expect(html).toMatch(/data-source-observation="source-observation:25.12:earlier-release"/)
    expect(html).toMatch(/Supported 6/)
    expect(html).toMatch(/data-observation-total[^>]*>67</)
    expect(html).toMatch(/data-claim-kind="source-observation"/)
    expect(html).toMatch(/1 \/ 2/)
    const findingsSection = html.match(/<section\b[^>]*data-findings[\s\S]*?<\/section>/)?.[0] ?? ''
    expect(findingsSection).toMatch(/data-claim-kind="source-observation"/)
    expect(findingsSection).not.toMatch(/data-source-observation/)
    expect(html.indexOf('data-source-observation')).toBeGreaterThan(-1)
    expect(html.indexOf('data-findings')).toBeGreaterThan(html.indexOf('data-source-observation'))
  })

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
