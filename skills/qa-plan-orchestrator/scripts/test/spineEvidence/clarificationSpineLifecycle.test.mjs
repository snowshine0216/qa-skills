import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { ensureCurrentSpineCoverage } from '../../lib/spineEvidence/ensureCurrentSpineCoverage.mjs'
import { validateSpineClarificationCoverage } from '../../lib/spineEvidence/spineClarificationCoverage.mjs'
import { bindSpinePendingQuestions, withSpinePendingProposals } from '../../lib/clarification/spinePendingBridge.mjs'
import { keepProposals } from '../../lib/clarification/filter.mjs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { applyApplicabilityDecisionEffects } from '../../lib/spineEvidence/applicabilityDecisionEffect.mjs'
import { validateSpineCoverage } from '../../lib/spine/spineCoverageValidator.mjs'

const hash = (value) => createHash('sha256').update(value).digest('hex')

describe('ensureCurrentSpineCoverage', () => {
  it('allows pre-clarification pending state but refuses drafting until accepted', async () => {
    const pending = { status: 'pending_clarification', decisions_sha256: hash('absent'), spine_sha256: hash('spine'), unresolved_obligation_ids: ['o1'] }
    expect((await ensureCurrentSpineCoverage({ strict: true, phase: 'clarification', receipt: pending, current: { decisions_sha256: hash('absent'), spine_sha256: hash('spine') } })).status).toBe('pending_clarification')
    await expect(ensureCurrentSpineCoverage({ strict: true, phase: 'draft', receipt: pending, current: { decisions_sha256: hash('absent'), spine_sha256: hash('spine') } })).rejects.toThrow(/SPINE_COVERAGE_STALE/)
  })

  it('reseals the strict spine after clarification changes applicability', async () => {
    const reseal = vi.fn(async () => ({ status: 'accepted', decisions_sha256: hash('present'), spine_sha256: hash('new-spine'), unresolved_obligation_ids: [] }))
    const result = await ensureCurrentSpineCoverage({ strict: true, phase: 'clarification-complete', receipt: { status: 'pending_clarification', decisions_sha256: hash('absent'), spine_sha256: hash('old') }, current: { decisions_sha256: hash('present'), spine_sha256: hash('new-spine') }, reseal })
    expect(reseal).toHaveBeenCalledOnce()
    expect(result.status).toBe('accepted')
  })

  it('keeps a current accepted receipt without redispatch', async () => {
    const reseal = vi.fn()
    const receipt = { status: 'accepted', decisions_sha256: hash('same'), spine_sha256: hash('same-spine'), unresolved_obligation_ids: [] }
    expect(await ensureCurrentSpineCoverage({ strict: true, phase: 'draft', receipt, current: { decisions_sha256: receipt.decisions_sha256, spine_sha256: receipt.spine_sha256 }, reseal })).toBe(receipt)
    expect(reseal).not.toHaveBeenCalled()
  })
})

describe('pending spine clarification bridge', () => {
  it('applies distinct in-scope and not-applicable binding/spine effects', () => {
    const obligation = { obligation_id: 'o', source_refs: [{ source_id: 's' }] }
    const base = { spine: { dimensions: [{ id: 'd', values: ['v'] }], interactions: [] }, bindings: { bindings: [{ obligation_id: 'o', disposition: 'represented', targets: [{ dimension_id: 'd', value: 'v' }] }] },
      ledger: { obligations: [obligation] }, coverage: { mappings: [{ obligation_id: 'o', disposition: 'question', question_id: 'q' }] } }
    const decision = (value) => ({ q: { question_id: 'q', status: 'accepted', implicated_property: 'applicability', selected_choice_id: value,
      choices: [{ choice_id: value, closing_value: { decision: value } }] } })
    const inScope = applyApplicabilityDecisionEffects({ ...base, decisions: decision('in_scope') })
    expect(inScope.bindings.bindings[0].disposition).toBe('represented')
    expect(inScope.spine['out-of-scope']).toBeUndefined()
    const excluded = applyApplicabilityDecisionEffects({ ...base, decisions: decision('not_applicable') })
    expect(excluded.bindings.bindings[0]).toMatchObject({ disposition: 'excluded', decision_authority: 'q' })
    expect(excluded.spine['out-of-scope']).toEqual([expect.objectContaining({ id: 'd:v', owner_obligation_id: 'o' })])
    expect(validateSpineCoverage(excluded.spine, [], {}).ok).toBe(true)
    const repeated = applyApplicabilityDecisionEffects({ ...base, spine: excluded.spine, bindings: excluded.bindings, decisions: decision('not_applicable') })
    expect(repeated.spine['out-of-scope']).toHaveLength(1)
    const reversed = applyApplicabilityDecisionEffects({ ...base, spine: repeated.spine, bindings: repeated.bindings, decisions: decision('in_scope') })
    expect(reversed.bindings.bindings[0].disposition).toBe('represented')
    expect(reversed.spine['out-of-scope']).toEqual([])
    const unresolved = { bindings: [{ obligation_id: 'o', disposition: 'unresolved', targets: [{ dimension_id: 'd', value: 'v' }], evidence_refs: [{ source_id: 's' }] }] }
    expect(applyApplicabilityDecisionEffects({ ...base, bindings: unresolved, decisions: decision('in_scope') }).bindings.bindings[0].disposition).toBe('represented')
    const missing = { bindings: [{ obligation_id: 'o', disposition: 'unresolved', targets: [{ dimension_id: 'd', value: 'missing' }], evidence_refs: [{ source_id: 's' }] }] }
    expect(applyApplicabilityDecisionEffects({ ...base, bindings: missing, decisions: decision('in_scope') }).bindings.bindings[0].disposition).toBe('unresolved')
  })
  it('turns a schema-conformant property-free unresolved obligation into a bound packet question and terminal authorities', () => {
    const ref = { source_id: 'patch', sha256: 'abc', locator: 'line:2', quote: 'client applicability unresolved' }
    const journey = { status: 'unresolved', surfaces: [], source_refs: [ref] }
    const obligation = { obligation_id: 'o-schema', kind: 'operation', implicated_property: null,
      coverage_coordinates: [], source_refs: [ref], required_client_journey: journey }
    const proposals = withSpinePendingProposals([], [obligation])
    const kept = keepProposals(proposals)
    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({ implicated_property: 'applicability',
      coverage_coordinates: [{ kind: 'spine_pending', obligation_id: 'o-schema' }] })
    const { packet } = buildClarificationPacket({ featureId: 'X', askedAt: '2026-09-20T00:00:00Z', proposals, spine: {} })
    expect(packet.items).toHaveLength(1)
    const item = packet.items[0]
    const pending = [obligation]
    const questionCoverage = bindSpinePendingQuestions(null, pending, packet)
    expect(validateSpineClarificationCoverage({ coverage: questionCoverage, pending, packet }).ok).toBe(true)

    const inScopeChoice = item.choices.find((row) => row.closing_value?.decision === 'in_scope')
    const decision = { ...item, selected_choice_id: inScopeChoice.choice_id, status: 'accepted' }
    const acceptedCoverage = { mappings: [{ obligation_id: 'o-schema', disposition: 'accepted_decision', decision_id: item.question_id }],
      authority: { decisions: { [item.question_id]: decision } } }
    expect(validateSpineClarificationCoverage({ coverage: acceptedCoverage, pending, packet: { items: [] } }).ok).toBe(true)
    const missingSelection = { ...acceptedCoverage, authority: { decisions: { [item.question_id]: { ...item, status: 'accepted' } } } }
    expect(validateSpineClarificationCoverage({ coverage: missingSelection, pending, packet: { items: [] } }).ok).toBe(false)

    const sourceCoverage = { mappings: [{ obligation_id: 'o-schema', disposition: 'source_resolution',
      source_refs: [ref], required_client_journey: journey, spine_review_sha256: 'review' }],
      authority: { spineReview: { status: 'accepted' }, spineReviewSha256: 'review' } }
    expect(validateSpineClarificationCoverage({ coverage: sourceCoverage, pending, packet: { items: [] } }).ok).toBe(true)
  })
  it('turns an unmapped pending spine obligation into a real clarification question', () => {
    const sourceRef = { source_id: 'patch', sha256: 'abc', locator: 'line:2', quote: 'save flow' }
    const journey = { status: 'unresolved', surfaces: [], source_refs: [] }
    const pending = [{ obligation_id: 'o-prompt', implicated_property: null, coverage_coordinates: [], source_refs: [sourceRef], required_client_journey: journey }]
    const packet = { items: [{ question_id: 'q-prompt', claim_key: 'claim-prompt', spine_obligation_id: 'o-prompt',
      spine_source_refs: [sourceRef], evidence_refs: [{ sha256: 'abc', locator: 'line:2', quote: 'save flow' }],
      implicated_property: 'applicability', coverage_coordinates: [{ kind: 'spine_pending', obligation_id: 'o-prompt' }], required_client_journey: journey }] }
    expect(validateSpineClarificationCoverage({ coverage: { mappings: [] }, pending, packet }).failures).toContain('pending spine obligation is unmapped: o-prompt')
    expect(validateSpineClarificationCoverage({ coverage: { mappings: [{ obligation_id: 'o-prompt', disposition: 'question', question_id: 'q-prompt' }] }, pending, packet })).toEqual({ ok: true, failures: [] })
  })

  it('rejects a question whose packet scope belongs to another obligation', () => {
    const ref = { source_id: 'src', sha256: 'abc', locator: 'line:1', quote: 'expected' }
    const journey = { status: 'required', surfaces: ['Library-Report/authoring'], source_refs: [] }
    const pending = [{ obligation_id: 'o1', implicated_property: 'applicability', source_refs: [ref], coverage_coordinates: [], required_client_journey: journey }]
    const packet = { items: [{ question_id: 'q1', claim_key: 'other-claim', spine_obligation_id: 'other', spine_source_refs: [ref],
      evidence_refs: [{ sha256: 'abc', locator: 'line:1', quote: 'expected' }], implicated_property: 'applicability',
      coverage_coordinates: [{ kind: 'platform', token: 'Library-Report', mode: 'authoring' }], required_client_journey: journey }] }
    const coverage = { mappings: [{ obligation_id: 'o1', disposition: 'question', question_id: 'q1' }] }
    expect(validateSpineClarificationCoverage({ coverage, pending, packet }).failures.join('\n')).toMatch(/question scope/i)
  })

  it('binds accepted decisions and source resolutions to current authority', () => {
    const pending = [{ obligation_id: 'o1', source_refs: [{ source_id: 'src', locator: 'line:1', sha256: 'abc' }] }]
    const decisions = { q1: { question_id: 'q1', claim_key: 'claim-1', spine_obligation_id: 'o1', status: 'accepted', selected_choice_id: 'in',
      implicated_property: 'applicability', coverage_coordinates: [{ kind: 'spine_pending', obligation_id: 'o1' }], required_client_journey: null,
      spine_source_refs: pending[0].source_refs,
      evidence_refs: [{ sha256: 'abc', locator: 'line:1', quote: undefined }], choices: [{ choice_id: 'in', closing_value: { decision: 'in_scope' } }] } }
    const authority = { decisions, spineReview: { status: 'accepted' }, spineReviewSha256: 'review-sha' }
    const forgedDecision = { mappings: [{ obligation_id: 'o1', disposition: 'accepted_decision', decision_id: 'missing' }], authority }
    expect(validateSpineClarificationCoverage({ coverage: forgedDecision, pending, packet: { items: [] } }).ok).toBe(false)
    const acceptedDecision = { mappings: [{ obligation_id: 'o1', disposition: 'accepted_decision', decision_id: 'q1',
      source_refs: pending[0].source_refs, required_client_journey: null }], authority }
    expect(validateSpineClarificationCoverage({ coverage: acceptedDecision, pending, packet: { items: [] } }).ok).toBe(true)
    const forgedSource = { mappings: [{ obligation_id: 'o1', disposition: 'source_resolution', source_refs: [{ source_id: 'other' }], spine_review_sha256: 'review-sha' }], authority }
    expect(validateSpineClarificationCoverage({ coverage: forgedSource, pending, packet: { items: [] } }).ok).toBe(false)
    const reviewedSource = { mappings: [{ obligation_id: 'o1', disposition: 'source_resolution', source_refs: pending[0].source_refs, spine_review_sha256: 'review-sha' }], authority }
    expect(validateSpineClarificationCoverage({ coverage: reviewedSource, pending, packet: { items: [] } }).ok).toBe(true)
    const partialRefs = { mappings: [{ obligation_id: 'o1', disposition: 'source_resolution', source_refs: [], spine_review_sha256: 'review-sha' }], authority }
    expect(validateSpineClarificationCoverage({ coverage: partialRefs, pending, packet: { items: [] } }).ok).toBe(false)
  })

  it('rejects an accepted decision outside the pending obligation scope', () => {
    const ref = { source_id: 'src', locator: 'line:1', sha256: 'abc' }
    const pending = [{ obligation_id: 'o1', implicated_property: 'applicability', source_refs: [ref],
      required_client_journey: { status: 'required', surfaces: ['Library-Report/authoring'] } }]
    const authority = { decisions: { q1: { question_id: 'q1', status: 'accepted', implicated_property: 'trigger_action',
      coverage_coordinates: [{ kind: 'platform', token: 'Workstation-Report', mode: 'authoring' }] } } }
    const coverage = { mappings: [{ obligation_id: 'o1', disposition: 'accepted_decision', decision_id: 'q1',
      implicated_property: 'applicability', source_refs: [ref], required_client_journey: pending[0].required_client_journey }], authority }
    expect(validateSpineClarificationCoverage({ coverage, pending, packet: { items: [] } }).failures.join('\n')).toMatch(/scope/i)
  })

  it('rejects an accepted decision that omits its own evidence even when mapping evidence is exact', () => {
    const ref = { source_id: 'src', sha256: 'abc', locator: 'line:1', quote: 'expected' }
    const journey = { status: 'required', surfaces: ['Library-Report/authoring'], source_refs: [] }
    const pending = [{ obligation_id: 'o1', implicated_property: 'applicability', coverage_coordinates: [], source_refs: [ref], required_client_journey: journey }]
    const authority = { decisions: { q1: { question_id: 'q1', claim_key: 'claim-1', spine_obligation_id: 'o1', status: 'accepted',
      implicated_property: 'applicability', spine_source_refs: [], evidence_refs: [], required_client_journey: journey,
      coverage_coordinates: [{ kind: 'platform', token: 'Library-Report', mode: 'authoring' }] } } }
    const coverage = { mappings: [{ obligation_id: 'o1', disposition: 'accepted_decision', decision_id: 'q1',
      source_refs: [ref], required_client_journey: journey }], authority }
    expect(validateSpineClarificationCoverage({ coverage, pending, packet: { items: [] } }).failures.join('\n')).toMatch(/decision scope/i)
  })

  it('keeps a property-free unresolved journey pending when question journey identity is missing', () => {
    const ref = { source_id: 'src', sha256: 'abc', locator: 'line:1', quote: 'unknown client' }
    const pending = [{ obligation_id: 'o1', implicated_property: null, coverage_coordinates: [], source_refs: [ref],
      required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [] } }]
    const packet = { items: [{ question_id: 'q1', claim_key: 'claim-1', spine_obligation_id: 'o1', spine_source_refs: [ref],
      evidence_refs: [{ sha256: 'abc', locator: 'line:1', quote: 'unknown client' }], implicated_property: null, coverage_coordinates: [] }] }
    const coverage = { mappings: [{ obligation_id: 'o1', disposition: 'question', question_id: 'q1' }] }
    expect(validateSpineClarificationCoverage({ coverage, pending, packet }).ok).toBe(false)
  })
})
