// "Why was MOSS's PR closed?" (SPEC-feature-delivery §5.2 rule 4, §6, T5). Pure: every closed MOSS PR that
// rules 1 and 2 do not settle and the owner has not answered gets a card with the PR, the defect, the
// feature and the last reviewer comment; the five codes are its answers, the free text its reason. The
// answer is facts.mossCloseReason in corrections.jsonl; moss.close-reason reads it and the card drops out.
// In the golden rows #944 is replaced by MOSS's own productstrings#17589 (rule 2, owner 2026-11-24), so
// there is no card; the card tests use the variant "#944 without MOSS's later PR" (readGoldenAsked944).
import { beforeAll, describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { readGolden, readGoldenAsked944 } from '../metrics/delivery/goldenDelivery.mjs'

let GOLDEN, ROWS, RECEIPTS
beforeAll(async () => {
  ({ rows: GOLDEN } = await readGolden())
  ;({ rows: ROWS, receipts: RECEIPTS } = await readGoldenAsked944())
})

const ID_944 = 'delivery-pr:26.12:mstr-kiai/workstation-homescreen-admin#944:BCIN-10936'
const ITEM = `moss-close:${ID_944}`
const cards = (rows) => reviewQueue(rows).filter((i) => i.kind === 'moss-close')
let n = 0
const deps = () => ({ rows: ROWS, now: () => '2026-11-24T09:00:00.000Z', newId: () => `c-${(n += 1)}` })

describe('moss-close cards: golden BCIN-6386', () => {
  it('no card: every closed MOSS PR is settled by rule 1 or 2 (#944 by MOSS\'s own merged PR)', () => {
    expect(cards(GOLDEN)).toEqual([])
  })
})

describe('moss-close cards: variant #944 without MOSS\'s later PR', () => {
  it('exactly one card, for #944: PR link, defect key, summary and resolution, feature, close comment, five codes', () => {
    const items = cards(ROWS)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      id: ITEM, rowId: ID_944, rowIds: [ID_944], title: 'workstation-homescreen-admin#944 · BCIN-10936', question: "Why was MOSS's PR closed?",
      pr: { ref: 'workstation-homescreen-admin#944', url: 'https://github.com/mstr-kiai/workstation-homescreen-admin/pull/944' },
      defect: { key: 'BCIN-10936', summary: '[Filter memory] defect 14 found in new feature testing', resolution: 'Done', featureKey: 'BCIN-6386' },
      closeComment: { author: 'enli_mstr', createdAt: '2026-11-21T09:58:00Z', body: 'string will update automatically. close PR' },
      answers: [
        { id: 'wrong-fix', label: 'wrong fix' }, { id: 'incomplete', label: 'incomplete' }, { id: 'replaced', label: 'replaced' },
        { id: 'defect-not-valid', label: 'defect not valid' }, { id: 'other', label: 'other' },
      ],
    })
    expect(items[0].detail).toBe('BCIN-10936 [Filter memory] defect 14 found in new feature testing · resolved Done · feature BCIN-6386 · closed 2026-11-21')
  })

  it('answering "other" with text writes one facts.mossCloseReason correction with the text as its reason', () => {
    const out = answerToCorrections({ ...deps(), body: { itemId: ITEM, answer: 'other', reason: ' strings are generated ' } })
    expect(out.ok).toBe(true)
    expect(out.corrections).toEqual([expect.objectContaining({ rowId: ID_944, field: 'facts.mossCloseReason', to: 'other', reason: 'strings are generated', actor: 'owner' })])
  })

  it('a code needs the free text; an answer that is not one of the five codes is refused', () => {
    expect(answerToCorrections({ ...deps(), body: { itemId: ITEM, answer: 'other', reason: ' ' } })).toMatchObject({ ok: false, error: 'REASON_REQUIRED' })
    expect(answerToCorrections({ ...deps(), body: { itemId: ITEM, answer: 'toString', reason: 'x' } })).toMatchObject({ ok: false, error: 'ANSWER_NOT_OFFERED' })
    expect(answerToCorrections({ ...deps(), body: { itemId: ITEM, answer: 'asked', reason: 'x' } })).toMatchObject({ ok: false, error: 'ANSWER_NOT_OFFERED' })
  })

  it('end to end: the answer moves #944 to other 1, asked 0, and the card drops out', () => {
    const { corrections } = answerToCorrections({ ...deps(), body: { itemId: ITEM, answer: 'other', reason: 'strings are generated' } })
    const corrected = applyCorrections(ROWS, corrections)
    expect(cards(corrected)).toEqual([])
    const r = computeOne('moss.close-reason', corrected, { receipts: RECEIPTS, release: '26.12', filter: { feature: 'BCIN-6386' } })
    expect(Object.fromEntries(r.byCode.map((c) => [c.code, c.count]))).toMatchObject({ 'defect-not-valid': 4, replaced: 1, other: 1 })
    expect(r.pending).toBe(0)
  })

  it('an unresolved defect with no later person\'s merge is asked; a PR with no close comment says so', () => {
    const reopened = ROWS.map((r) => (r.lane === 'delivery-defect' && r.facts.key === 'BCIN-10870' ? { ...r, facts: { ...r.facts, resolution: null, status: 'In Progress' } } : r))
    const asked = cards(reopened).find((i) => i.title.startsWith('react-report-editor#1898'))
    expect(asked.defect).toMatchObject({ key: 'BCIN-10870', resolution: null })
    expect(asked.detail).toContain('· unresolved (In Progress) ·')
    const noComment = ROWS.map((r) => (r.id === ID_944 ? { ...r, facts: { ...r.facts, closeComment: null } } : r))
    expect(cards(noComment)[0].closeComment).toBeNull()
  })

  it('L2: only tracked releases ask: rows for 26.12 and 27.1, tracked [26.12] → no 27.1 card or row', () => {
    const to271 = (r) => ({ ...r, id: r.id.replace(':26.12:', ':27.1:'), facts: { ...r.facts, release: '27.1' } })
    const only271 = ROWS.map((r) => (r.facts?.release === '26.12' ? to271(r) : r))
    expect(reviewQueue(only271).filter((i) => i.kind === 'moss-close')).toHaveLength(1)
    expect(reviewQueue(only271, { tracked: ['26.12'] }).filter((i) => i.kind === 'moss-close')).toEqual([])
    const both = [...ROWS, ...ROWS.filter((r) => r.facts?.release === '26.12').map(to271)]
    expect(reviewQueue(both, { tracked: ['26.12'] }).filter((i) => i.kind === 'moss-close').map((i) => i.rowIds)).toEqual([[ID_944]])
    const item271 = `moss-close:${ID_944.replace(':26.12:', ':27.1:')}`
    const answer = (tracked) => answerToCorrections({ ...deps(), rows: only271, tracked, body: { itemId: item271, answer: 'other', reason: 'x' } })
    expect(answer(null)).toMatchObject({ ok: true })
    expect(answer(['26.12'])).toMatchObject({ ok: false, error: 'QUEUE_ITEM_NOT_FOUND' })
  })

  it('the same PR × key in two releases is one card covering both rows', () => {
    const copy = ROWS.filter((r) => (r.lane === 'delivery-pr' || r.lane === 'delivery-defect') && r.facts.key === 'BCIN-10936')
      .map((r) => ({ ...r, id: r.id.replace(':26.12:', ':27.1:'), facts: { ...r.facts, release: '27.1' } }))
    const items = cards([...ROWS, ...copy])
    expect(items).toHaveLength(1)
    expect(items[0].rowIds).toEqual([ID_944, ID_944.replace(':26.12:', ':27.1:')])
    const out = answerToCorrections({ ...deps(), rows: [...ROWS, ...copy], body: { itemId: ITEM, answer: 'wrong-fix', reason: 'x' } })
    expect(out.corrections.map((c) => c.rowId)).toEqual(items[0].rowIds)
  })
})
