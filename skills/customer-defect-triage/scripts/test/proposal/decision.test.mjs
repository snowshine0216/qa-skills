import { describe, expect, it } from 'vitest'
import { ABSTENTION_REASONS, decideProposal } from '../../lib/proposal/decision.mjs'
import { createProposalBundle, FINGERPRINT, validRanking, XUYIN } from './fixtures.mjs'

const BUNDLE = createProposalBundle()
const EXPECTED_REASONS = Object.freeze([
  'deterministic_conflict', 'below_threshold', 'invalid_structured_output', 'non_roster_output',
  'missing_evidence', 'provider_model_mismatch', 'timeout', 'exhausted_transient_retry',
  'run_budget_exhaustion', 'day_budget_exhaustion', 'month_budget_exhaustion',
  'prompt_token_limit', 'response_token_limit', 'attempt_timeout', 'classification_timeout',
])

const policy = (overrides = {}) => ({
  escalated: false,
  unscheduled: true,
  issueFingerprint: FINGERPRINT,
  versionBundleId: BUNDLE.versionBundleId,
  existingDecision: null,
  deterministicConflict: false,
  structuredOutputValid: true,
  evidenceComplete: true,
  requestedProvider: 'codex',
  observedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra',
  observedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium',
  observedReasoning: 'medium',
  timeout: false,
  retryExhausted: false,
  budgetReason: null,
  terminal: true,
  ...overrides,
})

const decide = (overrides = {}) => decideProposal({
  ranking: validRanking(),
  confidence: 0.91,
  lowerBound: 0.86,
  policy: policy(),
  ...overrides,
})

const reasonPolicy = {
  deterministic_conflict: { deterministicConflict: true },
  below_threshold: {},
  invalid_structured_output: { structuredOutputValid: false },
  non_roster_output: {},
  missing_evidence: { evidenceComplete: false },
  provider_model_mismatch: { observedModel: 'other-model' },
  timeout: { timeout: true },
  exhausted_transient_retry: { retryExhausted: true },
  run_budget_exhaustion: { budgetReason: 'run_budget_exhaustion' },
  day_budget_exhaustion: { budgetReason: 'day_budget_exhaustion' },
  month_budget_exhaustion: { budgetReason: 'month_budget_exhaustion' },
  prompt_token_limit: { budgetReason: 'prompt_token_limit' },
  response_token_limit: { budgetReason: 'response_token_limit' },
  attempt_timeout: { budgetReason: 'attempt_timeout' },
  classification_timeout: { budgetReason: 'classification_timeout' },
}

const reasonRanking = {
  below_threshold: validRanking(),
  invalid_structured_output: { status: 'invalid', reason: 'invalid_structured_output', candidates: [] },
  non_roster_output: { status: 'invalid', reason: 'non_roster_output', candidates: [] },
}

const reasonConfidence = { below_threshold: 0.62 }

describe('decideProposal', () => {
  it('accepts only when calibrated confidence and lower bound both pass', () => {
    const accepted = decide()
    const lowConfidence = decide({ confidence: 0.8999 })
    const lowBound = decide({ lowerBound: 0.8499 })

    expect(accepted).toMatchObject({
      disposition: 'accepted',
      proposedQePOC: { accountId: XUYIN },
      proposalConfidence: 0.91,
      abstentionReason: null,
    })
    expect(decide({ confidence: 0.9, lowerBound: 0.85 }).disposition).toBe('accepted')
    expect(lowConfidence).toMatchObject({
      disposition: 'human_review_required', proposedQePOC: null,
      proposalConfidence: 0.8999, abstentionReason: 'below_threshold',
    })
    expect(lowBound).toMatchObject({
      disposition: 'human_review_required', proposedQePOC: null, abstentionReason: 'below_threshold',
    })
  })

  it('escalated-plus-unscheduled overlap is a policy exception and not an abstention', () => {
    const decision = decide({ policy: policy({ escalated: true, unscheduled: true }) })

    expect(decision.disposition).toBe('qe_poc_not_applicable_policy_exception')
    expect(decision.proposedQePOC).toBeNull()
    expect(decision.abstentionReason).toBeNull()
  })

  it('escalated-plus-scheduled is the same policy exception', () => {
    const decision = decide({ policy: policy({ escalated: true, unscheduled: false }) })

    expect(decision.disposition).toBe('qe_poc_not_applicable_policy_exception')
    expect(decision.proposedQePOC).toBeNull()
    expect(decision.abstentionReason).toBeNull()
  })

  it('already-processed is a non-proposal terminal, not human review', () => {
    const decision = decide({ policy: policy({ alreadyProcessed: true }) })

    expect(decision.disposition).toBe('not_proposal_eligible')
    expect(decision.proposedQePOC).toBeNull()
    expect(decision.abstentionReason).toBeNull()
    expect(decision.disposition).not.toBe('accepted')
    expect(decision.disposition).not.toBe('human_review_required')
  })

  it('escalated already-processed stays a policy exception', () => {
    const decision = decide({
      policy: policy({ escalated: true, unscheduled: false, alreadyProcessed: true }),
    })

    expect(decision.disposition).toBe('qe_poc_not_applicable_policy_exception')
    expect(decision.proposedQePOC).toBeNull()
  })

  it('reuses one immutable terminal decision for identical fingerprint and version bundle', () => {
    const first = decide()
    const reused = decide({
      ranking: validRanking({ candidates: [] }),
      confidence: 0.5,
      lowerBound: 0.5,
      policy: policy({ existingDecision: first }),
    })

    expect(reused).toEqual(first)
    expect(reused.disposition).toBe('accepted')
    expect(reused.proposedQePOC).toEqual({ accountId: XUYIN })
    expect(Object.isFrozen(reused)).toBe(true)
  })

  it('enumerates every abstention reason as human_review_required', () => {
    expect([...ABSTENTION_REASONS]).toEqual([...EXPECTED_REASONS])
    for (const reason of EXPECTED_REASONS) {
      const decision = decide({
        ranking: reasonRanking[reason] ?? validRanking(),
        confidence: reasonConfidence[reason] ?? 0.91,
        lowerBound: reason === 'below_threshold' ? 0.84 : 0.86,
        policy: policy(reasonPolicy[reason]),
      })
      expect(decision).toMatchObject({
        disposition: 'human_review_required', proposedQePOC: null, abstentionReason: reason,
      })
    }
  })

  it('keeps pending until a terminal outcome exists', () => {
    const decision = decide({ ranking: null, confidence: null, lowerBound: null, policy: policy({ terminal: false }) })

    expect(decision).toMatchObject({
      disposition: 'pending', proposedQePOC: null, proposalConfidence: null, abstentionReason: null,
    })
  })

  it('fails closed when requested or observed identity is omitted', () => {
    const decision = decide({
      policy: { escalated: false, unscheduled: false, terminal: true, existingDecision: null },
    })
    expect(decision).toMatchObject({
      disposition: 'human_review_required', abstentionReason: 'provider_model_mismatch',
    })
  })

  it('only accepted decisions carry a proposed QE POC', () => {
    const accepted = decide()
    const review = decide({ confidence: 0.5 })
    const exception = decide({ policy: policy({ escalated: true, unscheduled: true }) })
    const pending = decide({ policy: policy({ terminal: false }) })

    expect(accepted.proposedQePOC).toEqual({ accountId: XUYIN })
    expect([review, exception, pending].every((row) => row.proposedQePOC === null)).toBe(true)
  })
})
