import { describe, expect, it } from 'vitest'
import { describeTwoByTwo } from '../../lib/analytics/findings.mjs'
import { freezeContrastRows, goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import { buildDriverDossier } from '../../lib/investigation/dossier.mjs'
import { classifyDriverClaim } from '../../lib/investigation/proof.mjs'
import { failedCounterfactualLedger } from './fixtures/cda.mjs'

const CAUSAL_WORDS = /caused|causal|driver-ranked/i
const snapshot = (value) => JSON.stringify(value)
const repairOnly = Object.freeze([Object.freeze({ id: 'pr-99', kind: 'repair' })])
const NAMES = Object.freeze(['Acme Fixture Co'])

const RAW_NOTES = [
  'password: secret',
  'Authorization: Bearer abc',
  'Acme Fixture Co reported INC12345',
].join('\n')

function goldenFindingWithCounterexamples() {
  const rows = freezeContrastRows([
    ...Array.from({ length: 6 }, (_, index) => ({
      id: `hit-${index}`,
      factor: true,
      outcome: true,
    })),
    ...Array.from({ length: 13 }, (_, index) => ({
      id: `ok-${index}`,
      factor: true,
      outcome: false,
    })),
    { id: 'cx-present-ok', factor: true, outcome: false },
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `esc-${index}`,
      factor: false,
      outcome: true,
    })),
    { id: 'cx-absent-esc', factor: false, outcome: true },
    ...Array.from({ length: 76 }, (_, index) => ({
      id: `neg-${index}`,
      factor: false,
      outcome: false,
    })),
  ])
  return describeTwoByTwo({ rows })
}

const leakedEvidence = () => Object.freeze({
  notes: RAW_NOTES,
  nested: Object.freeze({
    detail: 'Authorization: Bearer abc still nested for INC12345',
  }),
})

describe('INT-04 Raw names/credentials/incident IDs enter a source: sanitization remains intact', () => {
  it('dossier evidence with password, Bearer token, Acme Fixture Co, INC12345 is stripped', () => {
    const finding = goldenFindingWithCounterexamples()
    const evidence = leakedEvidence()
    const hypothesis = Object.freeze({
      id: 'missing-contract-validation',
      outcome: 'Acme Fixture Co escapes after INC12345',
    })
    const costs = Object.freeze({
      query: 2,
      note: 'password: secret billed to Acme Fixture Co',
    })
    const nextAction = 'revalidate INC12345 with Acme Fixture Co'
    const findingBefore = snapshot(finding)
    const evidenceBefore = snapshot(evidence)
    const hypothesisBefore = snapshot(hypothesis)
    const costsBefore = snapshot(costs)
    const dossier = buildDriverDossier({
      finding,
      evidence,
      names: NAMES,
      familyId: 'fam-width',
      hypothesis,
      costs,
      nextAction,
    })
    const payload = snapshot(dossier)
    expect(payload).not.toContain('secret')
    expect(payload).not.toContain('Bearer abc')
    expect(payload).not.toContain('Acme Fixture Co')
    expect(payload).not.toMatch(/INC12345/i)
    expect(dossier.evidence.notes).toContain('password: [REDACTED]')
    expect(dossier.evidence.notes).toContain('Authorization: [REDACTED]')
    expect(snapshot(finding)).toBe(findingBefore)
    expect(snapshot(evidence)).toBe(evidenceBefore)
    expect(snapshot(hypothesis)).toBe(hypothesisBefore)
    expect(snapshot(costs)).toBe(costsBefore)
  })
})

describe('QNT-13 Large association with failed CDA counterfactual proof remains an association', () => {
  it('QNT-13 dossier for RR=6 + failed-counterfactual still has claimKind association and shows counterexamples', () => {
    const finding = goldenFindingWithCounterexamples()
    const ledger = failedCounterfactualLedger()
    const linkedChanges = repairOnly
    const findingBefore = snapshot(finding)
    const ledgerBefore = snapshot(ledger)
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges })
    const dossier = buildDriverDossier({
      finding,
      claim,
      familyId: 'fam-width',
      names: NAMES,
      nextAction: 'collect-counterfactual',
    })
    expect(finding.table.riskRatio).toBe(6)
    expect(dossier.claimKind).toBe('association')
    expect(dossier.effectSizes.riskRatio).toBe(6)
    expect(dossier.effectSizes.riskDifference).toBe(25)
    expect(dossier.nEligible).toBe(100)
    expect(dossier.counterexamples.factorPresentNoEscape).toContain('cx-present-ok')
    expect(dossier.counterexamples.factorAbsentEscape).toContain('cx-absent-esc')
    expect(dossier.proofStatus).toBe('failed-counterfactual')
    expect(dossier.role).toBe('repair')
    expect(snapshot(dossier)).not.toMatch(CAUSAL_WORDS)
    expect(snapshot(finding)).toBe(findingBefore)
    expect(snapshot(ledger)).toBe(ledgerBefore)
  })

  it('large association with inconclusive mechanism remains inconclusive despite riskRatio 6', () => {
    const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
    const claim = classifyDriverClaim({
      finding,
      ledger: failedCounterfactualLedger(),
      linkedChanges: repairOnly,
    })
    const dossier = buildDriverDossier({ finding, claim, familyId: 'fam-width' })
    expect(dossier.effectSizes.riskRatio).toBe(6)
    expect(dossier.claimKind).toBe('association')
    expect(['failed-counterfactual', 'inconclusive']).toContain(dossier.proofStatus)
    expect(snapshot(dossier)).not.toMatch(CAUSAL_WORDS)
    expect(snapshot(dossier)).not.toMatch(/causal savings/i)
  })
})
