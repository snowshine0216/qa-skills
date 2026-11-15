import { describe, expect, it } from 'vitest'
import { answerToCorrections } from '../../lib/queue/answer.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const call = (tc, date) => ({
  id: `pipeline-tc:${date}:JOB:${tc}`, lane: 'pipeline-tc', date, project: null, view: 'ReportEditor', job: 'JOB', model: null, source,
  facts: { tc, triage: 'possible-prod', hand: null, jiraKeys: [] }, corrections: [], verdictOverride: null,
})
const rows = [call('TC1', '2026-10-15'), call('TC1', '2026-10-20'), call('TC2', '2026-10-15')]
let n = 0
const deps = { rows, asOf: '2026-11-15', now: () => '2026-11-15T03:00:00.000Z', newId: () => `c-${(n += 1)}` }

describe('answerToCorrections (pure)', () => {
  it('a prod-call answer writes one correction per call of that TC', () => {
    const out = answerToCorrections({ ...deps, body: { itemId: 'prod-call:pipeline-tc:2026-10-20:JOB:TC1', answer: 'not-product', reason: 'locator drift' } })
    expect(out.ok).toBe(true)
    expect(out.corrections.map((c) => [c.rowId, c.field, c.to, c.reason])).toEqual([
      ['pipeline-tc:2026-10-15:JOB:TC1', 'verdict', 'not-real', 'locator drift'],
      ['pipeline-tc:2026-10-20:JOB:TC1', 'verdict', 'not-real', 'locator drift'],
    ])
  })

  it('a bulk answer (itemIds) applies one answer and reason to every listed item', () => {
    const out = answerToCorrections({ ...deps, body: { itemIds: ['prod-call:pipeline-tc:2026-10-20:JOB:TC1', 'prod-call:pipeline-tc:2026-10-15:JOB:TC2'], answer: 'product', reason: 'same product bug' } })
    expect(out.corrections.map((c) => c.rowId)).toEqual(['pipeline-tc:2026-10-15:JOB:TC1', 'pipeline-tc:2026-10-20:JOB:TC1', 'pipeline-tc:2026-10-15:JOB:TC2'])
    expect(new Set(out.corrections.map((c) => c.to))).toEqual(new Set(['real']))
  })

  it('a bulk answer is all or nothing: one unknown item refuses the whole batch', () => {
    const out = answerToCorrections({ ...deps, body: { itemIds: ['prod-call:pipeline-tc:2026-10-15:JOB:TC2', 'nope'], answer: 'product', reason: 'x' } })
    expect(out).toMatchObject({ ok: false, status: 404, error: 'QUEUE_ITEM_NOT_FOUND' })
    expect(answerToCorrections({ ...deps, body: { itemIds: [], answer: 'product', reason: 'x' } })).toMatchObject({ ok: false, status: 400 })
  })
})
