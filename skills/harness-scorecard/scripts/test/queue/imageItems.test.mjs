// "Was this IMAGE failure only a baseline change?" cards (SPEC-areview-metric-fixes ask 3). Pure.
// One card per TC covering every pending areview IMAGE first call, asked at once; answered and
// suspended calls are not asked.
import { describe, expect, it } from 'vitest'
import { IMAGE_KIND, imageItems } from '../../lib/queue/imageItems.mjs'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { tc } from '../metrics/fixtures.mjs'
import { ar, clearanceRow } from '../metrics/clearanceFixtures.mjs'

const image = (id, date = '2026-11-01', facts = {}) => ar(id, { triage: 'image', ...facts }, date)
const answered = (row, to) => ({ ...row, facts: { ...row.facts, imageVerdict: to }, corrections: [{ field: 'facts.imageVerdict', to, reason: 'r', at: '2026-11-10T00:00:00Z' }] })

describe('imageItems', () => {
  it('one card per TC covering all its pending IMAGE calls; the latest call is the row', () => {
    const rows = [image('TC1', '2026-11-03'), image('TC1', '2026-11-01'), image('TC2', '2026-11-02')]
    const items = imageItems(rows)
    expect(items.map((i) => [i.kind, i.title, i.rowId, i.rowIds, i.group])).toEqual([
      [IMAGE_KIND, 'TC1', image('TC1', '2026-11-03').id, [image('TC1', '2026-11-01').id, image('TC1', '2026-11-03').id], '2026-11-03'],
      [IMAGE_KIND, 'TC2', image('TC2', '2026-11-02').id, [image('TC2', '2026-11-02').id], '2026-11-02'],
    ])
    expect(items[0]).toMatchObject({
      kind: 'image-call',
      question: 'Was this IMAGE failure only a baseline change?',
      detail: 'Called IMAGE on 2026-11-01, 2026-11-03 · JOB · LibraryHome · no hand verdict that settles it and no baseline update yet',
      answers: [{ id: 'baseline', label: 'Only a baseline change' }, { id: 'not-baseline', label: 'More than a baseline change' }],
    })
  })

  it('settled, answered and suspended calls are not asked; nor are Grok or non-IMAGE rows', () => {
    const rows = [
      image('S1', '2026-11-01', { hand: 'hand-pass', handVerdict: 'PASS' }),
      answered(image('S2'), 'baseline'),
      image('S3'), clearanceRow(image('S3').id, { callClass: 'IMAGE' }),
      tc('G1', { triage: 'image', inSummary: true }),
      ar('P1', { triage: 'script' }),
    ]
    expect(imageItems(rows)).toEqual([])
  })

  it('a TC with one answered and one pending call asks only about the pending one', () => {
    const rows = [answered(image('TC3', '2026-11-01'), 'not-baseline'), image('TC3', '2026-11-04')]
    expect(imageItems(rows).map((i) => i.rowIds)).toEqual([[image('TC3', '2026-11-04').id]])
  })

  it('is in the review queue with no day wait, and its answers map to an IMAGE verdict (never the product verdict)', () => {
    const item = reviewQueue([image('TC4')], { asOf: '2026-11-01' }).find((i) => i.kind === IMAGE_KIND)
    expect(item).toMatchObject({ id: `image-call:${image('TC4').id}`, rowId: image('TC4').id })
    expect(correctionsForAnswer(item, 'baseline')).toEqual([{ field: 'facts.imageVerdict', to: 'baseline' }])
    expect(correctionsForAnswer(item, 'not-baseline')).toEqual([{ field: 'facts.imageVerdict', to: 'not-baseline' }])
    expect(correctionsForAnswer(item, 'toString')).toBeNull()
  })
})

describe('answerToCorrections: image-call cards', () => {
  const rows = [image('TC5', '2026-11-01'), image('TC5', '2026-11-03')]
  let n = 0
  const deps = { rows, asOf: '2026-11-03', now: () => '2026-11-23T03:00:00.000Z', newId: () => `c-${(n += 1)}` }

  it('an answer writes an IMAGE verdict correction for every call of the TC', () => {
    const out = answerToCorrections({ ...deps, body: { itemId: `image-call:${image('TC5', '2026-11-03').id}`, answer: 'baseline', reason: 'new toolbar icon' } })
    expect(out.ok).toBe(true)
    expect(out.corrections.map((c) => [c.rowId, c.field, c.to, c.reason])).toEqual([
      [image('TC5', '2026-11-01').id, 'facts.imageVerdict', 'baseline', 'new toolbar icon'],
      [image('TC5', '2026-11-03').id, 'facts.imageVerdict', 'baseline', 'new toolbar icon'],
    ])
  })

  it('a reason is required', () => {
    const out = answerToCorrections({ ...deps, body: { itemId: `image-call:${image('TC5', '2026-11-03').id}`, answer: 'not-baseline' } })
    expect(out).toMatchObject({ ok: false, status: 400, error: 'REASON_REQUIRED' })
  })
})
