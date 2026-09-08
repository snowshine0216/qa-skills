import { describe, expect, it } from 'vitest'
import { consumeCdaProof, decideCdaReuse } from '../../lib/investigation/cda.mjs'
import {
  ARTIFACT_SCOPE,
  baseLedger,
  failedCounterfactualLedger,
  matchingReuseInput,
  matchingReusePrior,
  provenRegressionLedger,
} from './fixtures/cda.mjs'

const snapshot = (value) => JSON.stringify(value)

describe('consumeCdaProof', () => {
  it('maps a proven introducing ledger without starting a replay', () => {
    const ledger = provenRegressionLedger()
    const before = snapshot(ledger)
    const consumed = consumeCdaProof(ledger)
    expect(consumed.proofStatus).toBe('proven')
    expect(consumed.claimKind).toBe('introduction')
    expect(consumed.replay).toBe(false)
    expect(snapshot(ledger)).toBe(before)
  })

  it('maps omitted introducing counterfactual evidence to failed-counterfactual without replay', () => {
    const ledger = failedCounterfactualLedger()
    const before = snapshot(ledger)
    const consumed = consumeCdaProof(ledger)
    expect(consumed.proofStatus).toBe('failed-counterfactual')
    expect(consumed.claimKind).not.toBe('introduction')
    expect(consumed.replay).toBe(false)
    expect(snapshot(ledger)).toBe(before)
  })

  it('maps an unproven base ledger to unverified without replay', () => {
    const ledger = baseLedger()
    const before = snapshot(ledger)
    const consumed = consumeCdaProof(ledger)
    expect(consumed.proofStatus).toBe('unverified')
    expect(consumed.replay).toBe(false)
    expect(snapshot(ledger)).toBe(before)
  })

  it('does not mutate the ledger when a custom validator reports errors', () => {
    const ledger = provenRegressionLedger()
    const before = snapshot(ledger)
    const consumed = consumeCdaProof(ledger, {
      validate: () => ['missing counterfactual evidence'],
    })
    expect(consumed.proofStatus).toBe('failed-counterfactual')
    expect(consumed.replay).toBe(false)
    expect(snapshot(ledger)).toBe(before)
  })
})

describe('decideCdaReuse', () => {
  it('reuses applicable CDA without replay when complaint, artifact, digests, rules and proven prior match', () => {
    const input = matchingReuseInput()
    const before = snapshot(input)
    const decision = decideCdaReuse(input)
    expect(decision.action).toBe('reuse')
    expect(decision.replay).toBe(false)
    expect(snapshot(input)).toBe(before)
  })

  it('age-only (old createdAt) still reuses a matching proven prior', () => {
    const input = matchingReuseInput({
      prior: matchingReusePrior({ createdAt: '2015-01-01T00:00:00.000Z' }),
    })
    const before = snapshot(input)
    const decision = decideCdaReuse(input)
    expect(decision.action).toBe('reuse')
    expect(decision.replay).toBe(false)
    expect(snapshot(input)).toBe(before)
  })

  it('unresolved contradiction revalidates without replay', () => {
    const input = matchingReuseInput({
      prior: matchingReusePrior({ unresolvedContradiction: true }),
    })
    const before = snapshot(input)
    const decision = decideCdaReuse(input)
    expect(decision.action).toBe('revalidate')
    expect(decision.reason).toBe('unresolved-contradiction')
    expect(decision.replay).toBe(false)
    expect(snapshot(input)).toBe(before)
  })

  it('proofRulesVersion change revalidates as proof-rules-changed without replay', () => {
    const input = matchingReuseInput({ proofRulesVersion: 'cda-proof/v2' })
    const before = snapshot(input)
    const decision = decideCdaReuse(input)
    expect(decision.action).toBe('revalidate')
    expect(decision.reason).toBe('proof-rules-changed')
    expect(decision.replay).toBe(false)
    expect(snapshot(input)).toBe(before)
  })

  it('new artifact digest without applicabilityEvidence is inapplicable new-scope-needs-applicability', () => {
    const input = matchingReuseInput({
      artifactScope: { ...ARTIFACT_SCOPE, digest: 'sha256:artifact-bbb' },
    })
    const before = snapshot(input)
    const decision = decideCdaReuse(input)
    expect(decision.action).toBe('inapplicable')
    expect(decision.reason).toBe('new-scope-needs-applicability')
    expect(decision.replay).toBe(false)
    expect(snapshot(input)).toBe(before)
  })

  it('missing prior is inapplicable no-prior without replay', () => {
    const input = matchingReuseInput({ prior: null })
    const before = snapshot(input)
    const decision = decideCdaReuse(input)
    expect(decision.action).toBe('inapplicable')
    expect(decision.reason).toBe('no-prior')
    expect(decision.replay).toBe(false)
    expect(snapshot(input)).toBe(before)
  })
})
