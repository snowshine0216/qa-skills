import { describe, expect, it } from 'vitest'
import { reviewQueue, correctionsForAnswer } from '../../lib/queue/reviewQueue.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const row = (lane, id, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null, ...extra })

describe('reviewQueue: what needs the owner (METRICS-CATALOG §7)', () => {
  const rows = [
    row('defect', 'BCIN-1', { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 0 }),                       // unconfirmed
    row('defect', 'BCIN-2', { labels: ['ai-filed'], resolution: 'Will Not Fix', mergedPrs: 1 }),                    // conflict
    row('defect', 'BCIN-3', { labels: ['ai-filed'], resolution: 'Done', mergedPrs: 1 }),                            // real: not asked
    row('defect', 'BCIN-4', { labels: ['ai-filed'], resolution: 'Done', mergedPrs: 0 }, { verdictOverride: 'real' }), // answered
    row('fix', 'grok:TC1:2026-10-01', { origin: 'grok', tc: 'TC1', pr: 'mstr-kiai/web-dossier#7', risky: [{ flag: 'timeout_increased', approved: null }, { flag: 'retry_added', approved: true }] }),
    row('fix', 'grok:TC2:2026-10-01', { origin: 'grok', tc: 'TC2', pr: null, risky: [{ flag: 'retry_added', approved: true }] }),
    row('plan-scenario', 'BCIN-9:scenario:C3', { kind: 'scenario', matchUnclear: true, inDraft: true, inApproved: false, title: 'Pause then resume' }),
  ]
  const items = reviewQueue(rows)

  it('asks about unconfirmed and conflicting defects, risky changes with unknown approval and unclear plan matches', () => {
    expect(items.map((i) => [i.kind, i.rowId])).toEqual([
      ['defect-verdict', 'defect:BCIN-1'],
      ['defect-verdict', 'defect:BCIN-2'],
      ['risky-approval', 'fix:grok:TC1:2026-10-01'],
      ['plan-match', 'plan-scenario:BCIN-9:scenario:C3'],
    ])
  })

  it('asks only about AI-claimed defects (defect.precision\'s population), not every unconfirmed defect', () => {
    const plain = row('defect', 'BCFR-1', { labels: [], resolution: 'Done', mergedPrs: 0, onOwnedFeature: true })
    const verifyOnly = row('defect', 'BCIN-7', { labels: ['ai-verify-pass'], resolution: 'Will Not Fix', mergedPrs: 0 })
    expect(reviewQueue([plain, verifyOnly]).map((i) => i.rowId)).toEqual([])
  })

  it('every item has a question, context and answers', () => {
    expect(items[1]).toMatchObject({ title: 'BCIN-2', question: expect.stringMatching(/real/i), detail: expect.stringContaining('Will Not Fix'), answers: [{ id: 'real' }, { id: 'not-real' }] })
    expect(items[2].detail).toContain('timeout_increased')
  })

  it('an answer turns into corrections the existing validator accepts', () => {
    expect(correctionsForAnswer(items[0], 'not-real')).toEqual([{ field: 'verdict', to: 'not-real' }])
    expect(correctionsForAnswer(items[2], 'approved')).toEqual([{ field: 'facts.risky', to: [{ flag: 'timeout_increased', approved: true }, { flag: 'retry_added', approved: true }] }])
    expect(correctionsForAnswer(items[3], 'same')).toEqual([{ field: 'facts.inApproved', to: true }, { field: 'facts.matchUnclear', to: false }])
    expect(correctionsForAnswer(items[0], 'maybe')).toBeNull()
  })
})
