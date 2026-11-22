// "Why was this fix only a proposal?" (SPEC-verify-areview-cost §4.3, D7). Pure: every automation-review
// fix that ended proposal-only gets a Needs your input card; the owner's free-text answer is the
// correction's reason (corrections.jsonl), shown on the episode, and the card drops out.
import { describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { proposalReason } from '../../lib/metrics/fix.mjs'

const source = { kind: 'areview-fix', ref: 'automation-review/afternoon/2026-11-21_0100/handoff/fix/tc-1', hash: null, readAt: '2026-11-22T00:00:00Z' }
const fix = (tc, origin, disposition, extra = {}) => ({
  id: `fix:${origin}:${tc}:2026-11-21`, lane: 'fix', date: '2026-11-21', project: null, view: null, job: 'JOB', model: null, source,
  facts: { origin, tc, step: 'plan', outcome: 'open', pr: null, prs: [], disposition, proposals: [{ kind: 'assertion', summary: 'loosen the label check' }], ...extra },
  corrections: [], verdictOverride: null,
})
const rows = [
  fix('TC1_01', 'areview', 'proposal-only'),
  fix('TC2_01', 'areview', 'failed'),
  fix('TC3_01', 'areview', 'draft-pr'),
  fix('TC4_01', 'direct', 'proposal-only'),
]
let n = 0
const deps = { rows, asOf: '2026-11-22', now: () => '2026-11-22T03:00:00.000Z', newId: () => `c-${(n += 1)}` }
const ITEM = 'fix-proposal:fix:areview:TC1_01:2026-11-21'

describe('fix-proposal cards', () => {
  it('one card per proposal-only automation-review fix, asking why, with one free-text answer', () => {
    const items = reviewQueue(rows).filter((i) => i.kind === 'fix-proposal')
    expect(items).toEqual([expect.objectContaining({
      id: ITEM, rowId: 'fix:areview:TC1_01:2026-11-21', title: 'TC1_01 · proposal only', question: 'Why was this fix only a proposal?',
      answers: [{ id: 'save-reason', label: 'Save reason' }],
    })])
    expect(items[0].detail).toContain('loosen the label check')
  })

  it('the answer is the reason of one correction on the fix row; nothing else changes', () => {
    const out = answerToCorrections({ ...deps, body: { itemId: ITEM, answer: 'save-reason', reason: '  plan needed a product decision ' } })
    expect(out.ok).toBe(true)
    expect(out.corrections).toEqual([expect.objectContaining({
      rowId: 'fix:areview:TC1_01:2026-11-21', field: 'facts.proposalReasonGiven', to: true, reason: 'plan needed a product decision', actor: 'owner',
    })])
  })

  it('needs the reason text', () => {
    expect(answerToCorrections({ ...deps, body: { itemId: ITEM, answer: 'save-reason', reason: ' ' } })).toMatchObject({ ok: false, error: 'REASON_REQUIRED' })
  })

  it('the reason is cleaned like a note: bidi and zero-width marks dropped, line endings normalized', () => {
    const out = answerToCorrections({ ...deps, body: { itemId: ITEM, answer: 'save-reason', reason: 'plan\u202e needed\u200b a\r\ndecision\u0085' } })
    expect(out.corrections[0].reason).toBe('plan needed a\ndecision')
  })

  it('a reason of only invisible marks is no reason; a reason over 2000 characters is refused', () => {
    expect(answerToCorrections({ ...deps, body: { itemId: ITEM, answer: 'save-reason', reason: '\u200b\u202e\u2066' } })).toMatchObject({ ok: false, error: 'REASON_REQUIRED' })
    expect(answerToCorrections({ ...deps, body: { itemId: ITEM, answer: 'save-reason', reason: 'x'.repeat(2001) } })).toMatchObject({ ok: false, status: 400, error: 'REASON_TOO_LONG' })
  })

  it('once answered the card drops out and the reason reads back from the row', () => {
    const { corrections } = answerToCorrections({ ...deps, body: { itemId: ITEM, answer: 'save-reason', reason: 'plan needed a product decision' } })
    const corrected = applyCorrections(rows, corrections)
    expect(reviewQueue(corrected).filter((i) => i.kind === 'fix-proposal')).toEqual([])
    expect(proposalReason(corrected[0])).toBe('plan needed a product decision')
  })
})
