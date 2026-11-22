import { describe, expect, it } from 'vitest'
import { reviewQueue, correctionsForAnswer } from '../../lib/queue/reviewQueue.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const row = (lane, id, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null, ...extra })

describe('reviewQueue: possible-prod calls nobody settled for 7 days (owner 2026-11-15)', () => {
  const call = (tc, date, facts = {}, extra = {}) =>
    row('pipeline-tc', `${date}:JOB:${tc}`, { origin: 'areview', tc, triage: 'possible-prod', hand: null, jiraKeys: [], ...facts }, { date, job: 'JOB', view: 'ReportEditor', ...extra })
  const rows = [
    call('TC1', '2026-10-15'), call('TC1', '2026-10-20'),             // one question for both days
    call('TC2', '2026-11-01'),                                        // newer → listed first
    call('TC3', '2026-11-10'),                                        // < 7 days old → not yet
    call('TC4', '2026-10-15', { hand: 'product' }),                   // hand-checked → settled
    call('TC5', '2026-10-15', {}, { verdictOverride: 'not-real' }),   // answered → settled
    call('TC6', '2026-10-15', { triage: 'script' }),                  // not a prod call
  ]
  const items = reviewQueue(rows, { asOf: '2026-11-15' })

  it('one question per TC, covering every unsettled call at least 7 days old, newest first', () => {
    expect(items.map((i) => [i.kind, i.title, i.rowIds])).toEqual([
      ['prod-call', 'TC2', ['pipeline-tc:2026-11-01:JOB:TC2']],
      ['prod-call', 'TC1', ['pipeline-tc:2026-10-15:JOB:TC1', 'pipeline-tc:2026-10-20:JOB:TC1']],
    ])
    expect(items[1]).toMatchObject({ group: '2026-10-20', question: expect.stringMatching(/product issue/i), detail: expect.stringContaining('2026-10-15, 2026-10-20') })
  })

  it('product / not product become verdict corrections; without asOf nothing is asked', () => {
    expect(correctionsForAnswer(items[0], 'product')).toEqual([{ field: 'verdict', to: 'real' }])
    expect(correctionsForAnswer(items[0], 'not-product')).toEqual([{ field: 'verdict', to: 'not-real' }])
    expect(reviewQueue(rows).filter((i) => i.kind === 'prod-call')).toEqual([])
  })
})

describe('reviewQueue: what needs the owner (METRICS-CATALOG §7)', () => {
  const rows = [
    row('defect', 'BCIN-1', { labels: ['ai-discovered', 'ai-verify-pass'], resolution: "Won't Fix", mergedPrs: 0 }), // conflict (verified)
    row('defect', 'BCIN-2', { labels: ['ai-filed'], resolution: 'Will Not Fix', mergedPrs: 1 }),                    // conflict (merged PR)
    row('defect', 'BCIN-3', { labels: ['ai-filed'], resolution: 'Done', mergedPrs: 1 }),                            // real: not asked
    row('defect', 'BCIN-5', { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 0 }),                       // real (SPEC-nft-authentic §4.5): not asked
    row('defect', 'BCIN-6', { labels: ['ai-discovered'], resolution: null, mergedPrs: 0 }),                         // open is real: not asked
    row('defect', 'BCIN-4', { labels: ['ai-filed'], resolution: 'Done', mergedPrs: 0 }, { verdictOverride: 'real' }), // answered
    row('fix', 'direct:TC1:2026-10-01', { origin: 'direct', tc: 'TC1', pr: 'mstr-kiai/web-dossier#7', risky: [{ flag: 'timeout_increased', approved: null }, { flag: 'retry_added', approved: true }] }),
    row('fix', 'direct:TC2:2026-10-01', { origin: 'direct', tc: 'TC2', pr: null, risky: [{ flag: 'retry_added', approved: true }] }),
    row('plan-scenario', 'BCIN-9:scenario:C3', { kind: 'scenario', matchUnclear: true, inDraft: true, inApproved: false, title: 'Pause then resume' }),
  ]
  const items = reviewQueue(rows)

  it('asks about conflicting (Won\'t Fix with evidence) defects, risky changes with unknown approval and unclear plan matches', () => {
    expect(items.map((i) => [i.kind, i.rowId])).toEqual([
      ['defect-verdict', 'defect:BCIN-1'],
      ['defect-verdict', 'defect:BCIN-2'],
      ['risky-approval', 'fix:direct:TC1:2026-10-01'],
      ['plan-match', 'plan-scenario:BCIN-9:scenario:C3'],
    ])
  })

  it('names risky flags in plain words; product_code_touched reads as an edit outside tests/ (it flags any such path)', () => {
    const fix = row('fix', 'direct:TC9:2026-10-01', { origin: 'direct', tc: 'TC9', pr: null, risky: [{ flag: 'product_code_touched', approved: null }, { flag: 'timeout_increased', approved: null }] })
    const [item] = reviewQueue([fix])
    expect(item.detail).toBe('Changes without an approval record: edit outside tests/ (product_code_touched), timeout increased (timeout_increased)')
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
