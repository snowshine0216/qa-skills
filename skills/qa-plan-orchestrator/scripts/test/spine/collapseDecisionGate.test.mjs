import { describe, expect, it } from 'vitest'
import { COLLAPSE_VERDICTS, partitionCollapseProposals } from '../../lib/spine/collapseDecisionGate.mjs'
import { collectCollapseProposals } from '../../lib/spine/collapseProposals.mjs'
import { collapseSemanticId } from '../../lib/spine/collapseDecisionIdentity.mjs'

const spineWith = (dimensionId, members, repValue = 'REP') => ({
  dimensions: [{
    id: dimensionId,
    values: [
      { value: repValue, role: 'representative', class_id: 'cls' },
      ...members.map((value) => ({
        value, role: 'collapsed', collapsed_into: repValue, covered_by_class: 'cls',
        equivalence_status: 'verified', evidence_ids: ['CT10'], reason: 'shared path',
      })),
    ],
  }],
})

const decision = (verdict, extra = {}) => ({
  verdict, rationale: 'because', evidence_refs: ['CT10'],
  decided_by: 'operator', decided_at: '2026-07-30T00:00:00.000Z', ...extra,
})

const parity = () => collectCollapseProposals(
  spineWith('d', ['Workstation column'], 'Library dropdown'))
const plain = () => collectCollapseProposals(spineWith('delivery', ['File'], 'FTP'))
const decisionFor = (proposal, verdict, extra = {}) => decision(verdict, {
  semantic_id: collapseSemanticId(proposal), ...extra,
})

describe('the verdict vocabulary', () => {
  it('is exactly accept and reject', () => {
    expect(COLLAPSE_VERDICTS).toEqual(['accept', 'reject'])
  })
})

describe('partitionCollapseProposals — no map', () => {
  it('makes every proposal pending', () => {
    const result = partitionCollapseProposals({ proposals: plain(), decisions: {} })
    expect(result.pending).toHaveLength(1)
    expect(result.confirmed).toEqual([])
    expect(result.rejected).toEqual([])
  })

  it('reports nothing to answer for a spine with no collapses', () => {
    const result = partitionCollapseProposals({ proposals: [], decisions: {} })
    expect(result).toMatchObject({ confirmed: [], rejected: [], pending: [] })
    expect(result.halts).toBe(false)
  })
})

describe('partitionCollapseProposals — an answered proposal', () => {
  it('confirms on an exact key hit with accept', () => {
    const proposals = plain()
    const result = partitionCollapseProposals({
      proposals, decisions: { 'delivery:cls': decisionFor(proposals[0], 'accept') },
    })
    expect(result.confirmed.map((c) => c.proposal.key)).toEqual(['delivery:cls'])
    expect(result.pending).toEqual([])
    expect(result.halts).toBe(false)
  })

  it('does NOT confirm on reject — a refused collapse the spine still proposes halts', () => {
    // reject means "do not collapse". The resolver proposing it again is not a
    // question to re-ask (the answer is on file); it is a spine that has to be
    // re-resolved without it.
    const result = partitionCollapseProposals({
      proposals: plain(), decisions: { 'delivery:cls': decision('reject') },
    })
    expect(result.rejected.map((r) => r.proposal.key)).toEqual(['delivery:cls'])
    expect(result.confirmed).toEqual([])
    expect(result.pending).toEqual([])
    expect(result.halts).toBe(true)
  })

  it('resolves a renamed File/FTP proposal through its legacy semantic alias', () => {
    const proposals = collectCollapseProposals(spineWith(
      'subscription-delivery-type-selector-options', ['File'], 'FTP',
    ))
    const result = partitionCollapseProposals({
      proposals,
      decisions: {
        'subscription-type-selector-options:delivery-type-privilege-gated-item': decision('accept'),
      },
    })
    expect(result.confirmed).toHaveLength(1)
    expect(result.pending).toEqual([])
  })

  it('treats an incomplete or unknown-verdict decision as no answer at all', () => {
    // A half-filled shard must never suppress the halt that would have asked
    // properly — the same fail-closed rule the design map applies.
    for (const bad of [
      decision('maybe'), decision('accept', { decided_by: '' }), decision('accept', { decided_at: '  ' }),
      { verdict: 'accept' }, null, 'accept',
    ]) {
      const result = partitionCollapseProposals({ proposals: plain(), decisions: { 'delivery:cls': bad } })
      expect(result.pending, JSON.stringify(bad)).toHaveLength(1)
      expect(result.confirmed).toEqual([])
    }
  })
})

describe('6.3 — a parity proposal is pending on first sight, whatever else is true', () => {
  it('stays pending when the agent marked the collapse high-confidence', () => {
    const proposals = collectCollapseProposals({
      dimensions: [{
        id: 'd',
        values: [
          { value: 'Library dropdown', role: 'representative', class_id: 'cls' },
          {
            value: 'Workstation column', role: 'collapsed', collapsed_into: 'Library dropdown',
            covered_by_class: 'cls', equivalence_status: 'verified', collapse_supports: 'shared-path',
            evidence_ids: ['CT10', 'PR-1'], reason: 'identical rendering path, high confidence',
          },
        ],
      }],
    })
    expect(proposals[0].parity).toBe(true)
    const result = partitionCollapseProposals({ proposals, decisions: {} })
    expect(result.pending).toHaveLength(1)
    expect(result.confirmed).toEqual([])
  })

  it('stays pending when a DIFFERENT dimension is already confirmed', () => {
    const result = partitionCollapseProposals({
      proposals: parity(),
      decisions: { 'some-other-dimension:cls': decision('accept') },
    })
    expect(result.pending).toHaveLength(1)
    expect(result.confirmed).toEqual([])
  })

  it('stays pending when a different CLASS of the same dimension is confirmed', () => {
    const result = partitionCollapseProposals({
      proposals: parity(), decisions: { 'd:some-other-class': decision('accept') },
    })
    expect(result.pending).toHaveLength(1)
  })

  it('is confirmable only by its own exact key', () => {
    const proposals = parity()
    const result = partitionCollapseProposals({
      proposals, decisions: { 'd:cls': decisionFor(proposals[0], 'accept') },
    })
    expect(result.confirmed).toHaveLength(1)
    expect(result.confirmed[0].proposal.parity).toBe(true)
  })
})

describe('partitionCollapseProposals — purity and reporting', () => {
  it('does not mutate the proposals or the decisions it is given', () => {
    const proposals = plain()
    const decisions = { 'delivery:cls': decision('accept') }
    const before = JSON.stringify({ proposals, decisions })
    partitionCollapseProposals({ proposals, decisions })
    expect(JSON.stringify({ proposals, decisions })).toBe(before)
  })

  it('carries the decision alongside the proposal, so the caller can cite who answered', () => {
    const proposals = plain()
    const result = partitionCollapseProposals({
      proposals, decisions: { 'delivery:cls': decisionFor(proposals[0], 'accept', { decided_by: 'bill' }) },
    })
    expect(result.confirmed[0].decision.decided_by).toBe('bill')
  })

  it('halts when anything is pending, even alongside a confirmed one', () => {
    const proposals = [...plain(), ...parity()]
    const result = partitionCollapseProposals({
      proposals, decisions: { 'delivery:cls': decisionFor(proposals[0], 'accept') },
    })
    expect(result.confirmed).toHaveLength(1)
    expect(result.pending).toHaveLength(1)
    expect(result.halts).toBe(true)
  })
})
