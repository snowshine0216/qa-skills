// "Did <feature> cause <defect>?" cards (SPEC-feature-delivery §5.3, T7). Pure. One card per unanswered
// sampled attribution of the latest sample of each release; right / wrong / can't tell with required free
// text; the answer is facts.attributionCheck on that sampled attribution's delivery-sample row.
import { describe, expect, it } from 'vitest'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { attributionCheckItems } from '../../lib/queue/attributionCheckItems.mjs'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { sampleRowId } from '../../lib/delivery/sampleRows.mjs'
import { answered, lineAt, SAMPLE_AT, withSamples } from '../metrics/delivery/sampleFixtures.mjs'

const RAW = withSamples([lineAt(SAMPLE_AT)])
const ROW_ID = sampleRowId('26.12', SAMPLE_AT, 'BCIN-6160', 'BCIN-6000')
const answerBody = (answer, reason = 'checked the PR') => ({ itemId: `attribution-check:${ROW_ID}`, answer, reason })
const toCorrections = (body) => answerToCorrections({ rows: RAW, body, now: () => '2026-11-25T00:00:00.000Z', newId: () => 'c-1' })

describe('attributionCheckItems', () => {
  it('one card per sampled attribution, with the method and the attribution reason', () => {
    const items = attributionCheckItems(RAW)
    expect(items.map((i) => i.title)).toEqual(['BCIN-6000 → BCIN-6160', 'BCIN-6000 → BCIN-9003', 'BCIN-6000 → BCIN-9005', 'BCIN-6000 → BCVE-10283', 'BCIN-6001 → BCIN-9004'])
    expect(items[0]).toMatchObject({
      kind: 'attribution-check', rowId: ROW_ID, question: 'Did BCIN-6000 cause BCIN-6160?',
      featureKey: 'BCIN-6000', defectKey: 'BCIN-6160', method: 'jira', release: '26.12', sampleAt: SAMPLE_AT,
      reason: "parent in BCIN-6000's family · created 2026-10-25, after delivery 2026-10-20",
      detail: "R2 regression · method jira: parent in BCIN-6000's family · created 2026-10-25, after delivery 2026-10-20 · sample of 26.12 drawn 2026-11-24",
      answers: [{ id: 'right', label: 'Right' }, { id: 'wrong', label: 'Wrong' }, { id: 'cant-tell', label: "Can't tell" }],
    })
    expect(items[4].detail.startsWith('customer defect · method jira')).toBe(true)
  })

  it('are in Needs your input; an answered one drops out, can\'t tell included', () => {
    expect(reviewQueue(RAW).filter((i) => i.kind === 'attribution-check')).toHaveLength(5)
    const rows = answered(RAW, { 'BCIN-6160': 'right', 'BCIN-9003': 'cant-tell' })
    expect(attributionCheckItems(rows).map((i) => i.defectKey)).toEqual(['BCIN-9005', 'BCVE-10283', 'BCIN-9004'])
  })

  it('L2: only tracked releases ask: samples of 26.12 and 27.1, tracked [26.12] → no 27.1 card', () => {
    const sample271 = RAW.filter((r) => r.lane === 'delivery-sample').map((r) => ({ ...r, id: r.id.replace(':26.12:', ':27.1:'), facts: { ...r.facts, release: '27.1' } }))
    const rows = [...RAW, ...sample271]
    expect(new Set(attributionCheckItems(rows).map((i) => i.release))).toEqual(new Set(['26.12', '27.1']))
    expect(new Set(attributionCheckItems(rows, ['26.12']).map((i) => i.release))).toEqual(new Set(['26.12']))
    expect(reviewQueue(rows, { tracked: ['26.12'] }).filter((i) => i.kind === 'attribution-check')).toHaveLength(5)
  })

  it('only the latest sample of each release asks', () => {
    const later = '2026-11-26T09:00:00.000Z'
    const items = attributionCheckItems(withSamples([lineAt(SAMPLE_AT), lineAt(later)]))
    expect(new Set(items.map((i) => i.sampleAt))).toEqual(new Set([later]))
    expect(items).toHaveLength(5)
  })
})

describe('an answer → the correction', () => {
  it('right / wrong / can\'t tell → facts.attributionCheck on the sampled row, with the free text as its reason', () => {
    ;['right', 'wrong', 'cant-tell'].forEach((answer) => {
      const result = toCorrections(answerBody(answer))
      expect(result).toMatchObject({ ok: true, corrections: [{ rowId: ROW_ID, field: 'facts.attributionCheck', to: answer, reason: 'checked the PR', actor: 'owner' }] })
    })
  })

  it('the free text is required, and only the three answers are offered', () => {
    expect(toCorrections(answerBody('right', ' '))).toEqual({ ok: false, status: 400, error: 'REASON_REQUIRED' })
    expect(toCorrections(answerBody('maybe'))).toEqual({ ok: false, status: 400, error: 'ANSWER_NOT_OFFERED' })
  })
})
