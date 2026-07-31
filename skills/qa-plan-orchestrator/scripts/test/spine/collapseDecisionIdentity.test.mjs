import { describe, expect, it } from 'vitest'
import {
  collapseSemanticId,
  renderRecordedCollapseDecisions,
  resolveCollapseDecision,
} from '../../lib/spine/collapseDecisionIdentity.mjs'

const proposal = ({ key, representative = 'FTP', members = ['File'] }) => ({
  key,
  dimensionId: key.split(':')[0],
  classId: key.split(':')[1],
  representative,
  members: members.map((value) => ({ value })),
})

const decision = (verdict, decidedAt, extra = {}) => ({
  verdict,
  rationale: null,
  evidence_refs: [],
  decided_by: 'xuyin',
  decided_at: decidedAt,
  ...extra,
})

describe('collapseSemanticId', () => {
  it('gives differently named File/FTP proposals one semantic identity', () => {
    const oldProposal = proposal({ key: 'subscription-type-selector-options:delivery-type-privilege-gated-item' })
    const newProposal = proposal({ key: 'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option' })
    expect(collapseSemanticId(oldProposal)).toBe(collapseSemanticId(newProposal))
  })

  it('changes when the collapsed member set changes', () => {
    const oneMember = proposal({ key: 'delivery:class-a', members: ['File'] })
    const twoMembers = proposal({ key: 'delivery:class-b', members: ['File', 'Snapshot'] })
    expect(collapseSemanticId(oneMember)).not.toBe(collapseSemanticId(twoMembers))
  })
})

describe('resolveCollapseDecision', () => {
  it('uses legacy aliases without changing the decision map and prefers the newest matching ruling', () => {
    const current = proposal({ key: 'delivery-v3:privilege-items' })
    const decisions = {
      'subscription-type-selector-options:delivery-type-privilege-gated-item': decision('accept', '2026-07-30T00:00:00.000Z'),
      'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option': decision('reject', '2026-07-31T06:18:47.543Z'),
    }
    const before = JSON.stringify(decisions)
    const aliases = {
      'subscription-type-selector-options:delivery-type-privilege-gated-item': proposal({ key: 'legacy:a' }),
      'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option': proposal({ key: 'legacy:b' }),
    }

    expect(resolveCollapseDecision({ proposal: current, decisions, aliases })).toMatchObject({ verdict: 'reject' })
    expect(JSON.stringify(decisions)).toBe(before)
  })

  it('does not reuse an exact-key decision whose semantic member set changed', () => {
    const original = proposal({ key: 'delivery:privilege', members: ['File'] })
    const expanded = proposal({ key: 'delivery:privilege', members: ['File', 'Snapshot'] })
    const decisions = {
      'delivery:privilege': decision('accept', '2026-07-31T00:00:00.000Z', {
        semantic_id: collapseSemanticId(original),
      }),
    }
    expect(resolveCollapseDecision({ proposal: expanded, decisions, aliases: {} })).toBeNull()
  })

  it('does not let a legacy alias override an explicit semantic mismatch', () => {
    const key = 'subscription-type-selector-options:delivery-type-privilege-gated-item'
    const current = proposal({ key, members: ['File'] })
    const expanded = proposal({ key, members: ['File', 'Snapshot'] })
    const decisions = {
      [key]: decision('accept', '2026-07-31T00:00:00.000Z', {
        semantic_id: collapseSemanticId(expanded),
      }),
    }
    expect(resolveCollapseDecision({ proposal: current, decisions })).toBeNull()
  })

  it('keeps exact-key compatibility for legacy decisions that predate semantic ids', () => {
    const current = proposal({ key: 'delivery:privilege', members: ['File', 'Snapshot'] })
    const legacy = decision('reject', '2026-07-31T00:00:00.000Z')
    expect(resolveCollapseDecision({
      proposal: current, decisions: { 'delivery:privilege': legacy }, aliases: {},
    })).toBe(legacy)
  })

  it('does not let a legacy exact-key accept authorize an expanded member set', () => {
    const key = 'subscription-type-selector-options:delivery-type-privilege-gated-item'
    const expanded = proposal({ key, members: ['File', 'Snapshot'] })
    const legacy = decision('accept', '2026-07-31T00:00:00.000Z')
    expect(resolveCollapseDecision({ proposal: expanded, decisions: { [key]: legacy } })).toBeNull()
  })

  it('reuses a legacy exact-key accept when its known alias proves the same member set', () => {
    const key = 'subscription-type-selector-options:delivery-type-privilege-gated-item'
    const current = proposal({ key })
    const legacy = decision('accept', '2026-07-31T00:00:00.000Z')
    expect(resolveCollapseDecision({ proposal: current, decisions: { [key]: legacy } })).toBe(legacy)
  })
})

describe('renderRecordedCollapseDecisions', () => {
  it('renders an exact reject and the explicit null-rationale fallback', () => {
    const decisions = {
      'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option': decision('reject', '2026-07-31T06:18:47.543Z'),
    }
    expect(renderRecordedCollapseDecisions(decisions)).toContain(
      'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option = reject',
    )
    expect(renderRecordedCollapseDecisions(decisions)).toContain('no rationale supplied')
  })
})
