import { describe, expect, it } from 'vitest'
import { describeTwoByTwo } from '../../lib/analytics/findings.mjs'
import { classifyDriverClaim } from '../../lib/investigation/proof.mjs'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import {
  ARTIFACT_SCOPE,
  baseLedger,
  exposingEnablingLedger,
  failedCounterfactualLedger,
  matchingReuseInput,
  provenRegressionLedger,
  unverifiedExposingLedger,
} from './fixtures/cda.mjs'

const CAUSAL_WORDS = /caused|causal|driver-ranked/i
const snapshot = (value) => JSON.stringify(value)
const goldenFinding = () => describeTwoByTwo({ rows: goldenTwoByTwoRows() })
const repairOnly = Object.freeze([Object.freeze({ id: 'pr-99', kind: 'repair' })])
const featureChange = Object.freeze([Object.freeze({ id: 'pr-10', kind: 'feature' })])

describe('QNT-13 Large association with failed CDA counterfactual proof remains an association; repair, exposure and introduction roles differ', () => {
  it('RR=6 with failedCounterfactualLedger and repair-only linkedChanges stays association/repair', () => {
    const finding = goldenFinding()
    const ledger = failedCounterfactualLedger()
    const linkedChanges = repairOnly
    const findingBefore = snapshot(finding)
    const ledgerBefore = snapshot(ledger)
    const changesBefore = snapshot(linkedChanges)
    expect(finding.table.riskRatio).toBe(6)
    expect(finding.claimKind).toBe('association')
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges })
    expect(claim.claimKind).toBe('association')
    expect(claim.proofStatus).toBe('failed-counterfactual')
    expect(claim.role).toBe('repair')
    expect(claim.role).not.toBe('introducing')
    expect(claim.replay).toBe(false)
    expect(snapshot(claim)).not.toMatch(CAUSAL_WORDS)
    expect(snapshot(finding)).toBe(findingBefore)
    expect(snapshot(ledger)).toBe(ledgerBefore)
    expect(snapshot(linkedChanges)).toBe(changesBefore)
  })

  it('same finding with provenRegressionLedger and a feature linked change is a proven introduction', () => {
    const finding = goldenFinding()
    const ledger = provenRegressionLedger()
    const linkedChanges = featureChange
    const findingBefore = snapshot(finding)
    const ledgerBefore = snapshot(ledger)
    const changesBefore = snapshot(linkedChanges)
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges })
    expect(finding.table.riskRatio).toBe(6)
    expect(claim.claimKind).toBe('introduction')
    expect(claim.role).toBe('introducing')
    expect(claim.proofStatus).toBe('proven')
    expect(claim.replay).toBe(false)
    expect(snapshot(finding)).toBe(findingBefore)
    expect(snapshot(ledger)).toBe(ledgerBefore)
    expect(snapshot(linkedChanges)).toBe(changesBefore)
  })

  it('proven exposing must not become introducing', () => {
    const finding = goldenFinding()
    const ledger = exposingEnablingLedger()
    const linkedChanges = featureChange
    const before = snapshot(ledger)
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges })
    expect(claim.claimKind).toBe('exposing')
    expect(claim.role).toBe('exposing')
    expect(claim.role).not.toBe('introducing')
    expect(claim.claimKind).not.toBe('introduction')
    expect(claim.proofStatus).toBe('proven')
    expect(claim.replay).toBe(false)
    expect(snapshot(ledger)).toBe(before)
  })

  it('exposing-enabling candidate with unverified CDA proof must not become introducing', () => {
    const finding = goldenFinding()
    const ledger = unverifiedExposingLedger()
    const linkedChanges = featureChange
    const before = snapshot(ledger)
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges })
    expect(claim.claimKind).toBe('association')
    expect(claim.role).not.toBe('introducing')
    expect(claim.proofStatus).toBe('unverified')
    expect(claim.replay).toBe(false)
    expect(snapshot(ledger)).toBe(before)
  })
})

describe('INT-03 A repair PR is the only linked change: do not classify it as introducing without CDA proof', () => {
  it('repair-only plus absent CDA stays repair', () => {
    const finding = goldenFinding()
    const linkedChanges = repairOnly
    const before = snapshot(linkedChanges)
    const claim = classifyDriverClaim({ finding, linkedChanges })
    expect(claim.role).toBe('repair')
    expect(claim.role).not.toBe('introducing')
    expect(claim.claimKind).toBe('association')
    expect(claim.proofStatus).toBe('absent')
    expect(claim.replay).toBe(false)
    expect(snapshot(linkedChanges)).toBe(before)
  })

  it('repair-only plus unproven CDA stays repair', () => {
    const finding = goldenFinding()
    const ledger = baseLedger()
    const linkedChanges = repairOnly
    const ledgerBefore = snapshot(ledger)
    const changesBefore = snapshot(linkedChanges)
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges })
    expect(claim.role).toBe('repair')
    expect(claim.role).not.toBe('introducing')
    expect(claim.claimKind).toBe('association')
    expect(claim.proofStatus).toBe('unverified')
    expect(claim.replay).toBe(false)
    expect(snapshot(ledger)).toBe(ledgerBefore)
    expect(snapshot(linkedChanges)).toBe(changesBefore)
  })
})

describe('classifyDriverClaim reuse and applicability', () => {
  it('verified matching reuse carries proofStatus reused without replay', () => {
    const finding = goldenFinding()
    const ledger = provenRegressionLedger()
    const linkedChanges = featureChange
    const cdaReuse = Object.freeze({ action: 'reuse', replay: false, ...matchingReuseInput() })
    const before = snapshot(cdaReuse)
    const claim = classifyDriverClaim({
      finding,
      ledger,
      linkedChanges,
      cdaReuse,
    })
    expect(claim.proofStatus).toBe('reused')
    expect(claim.replay).toBe(false)
    expect(claim.claimKind).toBe('introduction')
    expect(snapshot(cdaReuse)).toBe(before)
  })

  it('QNT-13 bare reuse action cannot stamp reused over failed-counterfactual proof', () => {
    const finding = goldenFinding()
    const ledger = failedCounterfactualLedger()
    const linkedChanges = repairOnly
    const cdaReuse = Object.freeze({ action: 'reuse', replay: false })
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges, cdaReuse })
    expect(claim.proofStatus).toBe('failed-counterfactual')
    expect(claim.proofStatus).not.toBe('reused')
    expect(claim.claimKind).toBe('association')
    expect(claim.role).toBe('repair')
    expect(claim.replay).toBe(false)
  })

  it('QNT-13 claimed reuse of a proven ledger onto a new artifact without applicability stays association', () => {
    const finding = goldenFinding()
    const ledger = provenRegressionLedger()
    const linkedChanges = featureChange
    const cdaReuse = Object.freeze({
      action: 'reuse',
      replay: false,
      ...matchingReuseInput({
        artifactScope: { ...ARTIFACT_SCOPE, digest: 'sha256:artifact-bbb' },
      }),
    })
    const claim = classifyDriverClaim({ finding, ledger, linkedChanges, cdaReuse })
    expect(claim.claimKind).toBe('association')
    expect(claim.claimKind).not.toBe('introduction')
    expect(claim.role).not.toBe('introducing')
    expect(claim.proofStatus).not.toBe('reused')
    expect(claim.replay).toBe(false)
  })

  it('new scope with applicabilityEvidence true is not automatic proven inheritance', () => {
    const finding = goldenFinding()
    const ledger = failedCounterfactualLedger()
    const linkedChanges = featureChange
    const cdaReuse = Object.freeze({ action: 'reuse', replay: false, ...matchingReuseInput() })
    const ledgerBefore = snapshot(ledger)
    const claim = classifyDriverClaim({
      finding,
      ledger,
      linkedChanges,
      cdaReuse,
      applicabilityEvidence: true,
    })
    expect(claim.claimKind).not.toBe('introduction')
    expect(claim.claimKind).toBe('association')
    expect(claim.role).not.toBe('introducing')
    expect(claim.proofStatus).toBe('failed-counterfactual')
    expect(claim.replay).toBe(false)
    expect(snapshot(ledger)).toBe(ledgerBefore)
  })
})
