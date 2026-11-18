// A finished run's finding with no verdict, 7 days on, whose owner-given Jira key has no defect row
// (SPEC-nft-authentic §4.4; SPEC-data-accuracy §4.3: no key, or the run's own key with no row, is a match card).
import { describe, expect, it } from 'vitest'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { defect } from '../metrics/fixtures.mjs'

const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-17T00:00:00Z' }
const finding = (id, date, facts = {}, extra = {}) => ({
  id: `run-finding:BCIN-1140-ios:${id}`, lane: 'run-finding', date, project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCIN-1140-ios', run: id.split(':')[0], findingId: id.split(':')[1], verdict: null, jiraKey: null, severity: 'P2', runState: 'finished', inProgress: false, ...facts },
  corrections: [], verdictOverride: null, ...extra,
})
const owned = (jiraKey) => ({ jiraKey, jiraKeySource: 'owner' })
const asOf = '2026-11-17'
const findingItems = (rows) => reviewQueue(rows, { asOf }).filter((i) => i.kind === 'finding-verdict')

describe('reviewQueue: run findings with no Jira key', () => {
  it('7 days after the run → one real / not real question; 6 days → none yet', () => {
    const items = findingItems([finding('20261110-x:DC-01', '2026-11-10', owned('BCIN-404')), finding('20261111-x:DC-02', '2026-11-11', owned('BCIN-405'))])
    expect(items.map((i) => i.rowId)).toEqual(['run-finding:BCIN-1140-ios:20261110-x:DC-01'])
    expect(items[0]).toMatchObject({
      id: 'finding-verdict:run-finding:BCIN-1140-ios:20261110-x:DC-01', title: 'BCIN-1140-ios · DC-01',
      question: 'Is this run finding a real defect?', answers: [{ id: 'real', label: 'Real' }, { id: 'not-real', label: 'Not real' }],
    })
    expect(items[0].detail).toContain('2026-11-10')
  })

  it('an owner-given Jira key with no row in the defect lane is asked about, 7 days on', () => {
    const items = findingItems([finding('20261110-x:DC-01', '2026-11-10', owned('BCIN-404')), finding('20261111-x:DC-02', '2026-11-11', owned('BCIN-405'))])
    expect(items.map((i) => i.rowId)).toEqual(['run-finding:BCIN-1140-ios:20261110-x:DC-01'])
    expect(items[0].detail).toContain('BCIN-404')
    expect(correctionsForAnswer(items[0], 'real')).toEqual([{ field: 'verdict', to: 'real' }])
  })

  it('a run still in progress, a Jira key with a defect row, a run verdict or an owner answer → no question', () => {
    const rows = [
      defect('BCIN-10815'), defect('BCIN-3', { resolution: "Won't Fix", mergedPrs: 1 }),
      finding('a:DC-01', '2026-11-01', { inProgress: true, runState: 'paused' }),
      finding('b:DC-01', '2026-11-01', { jiraKey: 'BCIN-10815' }),
      finding('e:DC-01', '2026-11-01', { jiraKey: 'BCIN-3' }),
      finding('c:DC-01', '2026-11-01', { verdict: 'false-alarm' }),
      finding('d:DC-01', '2026-11-01', {}, { verdictOverride: 'real' }),
    ]
    expect(findingItems(rows)).toEqual([])
  })

  it('without asOf nothing is asked', () => {
    expect(reviewQueue([finding('a:DC-01', '2026-11-01', owned('BCIN-404'))]).filter((i) => i.kind === 'finding-verdict')).toEqual([])
  })

  it('no key, or the run\'s own key with no defect row → a match card instead, never both', () => {
    const rows = [finding('a:DC-01', '2026-11-01'), finding('b:DC-01', '2026-11-01', { jiraKey: 'BCIN-404', jiraKeySource: 'filing-table' })]
    expect(findingItems(rows)).toEqual([])
    expect(reviewQueue(rows, { asOf }).map((i) => i.kind)).toEqual(['finding-match', 'finding-match'])
  })

  it('the answer is a verdict correction on the finding, so it flows back as its verdict', () => {
    const [item] = findingItems([finding('a:DC-01', '2026-11-01', owned('BCIN-404'))])
    expect(correctionsForAnswer(item, 'real')).toEqual([{ field: 'verdict', to: 'real' }])
    expect(correctionsForAnswer(item, 'not-real')).toEqual([{ field: 'verdict', to: 'not-real' }])
    const out = answerToCorrections({
      rows: [finding('a:DC-01', '2026-11-01', owned('BCIN-404'))], asOf, body: { itemId: item.id, answer: 'not-real', reason: 'flaky env' },
      now: () => '2026-11-17T00:00:00Z', newId: () => 'c1',
    })
    expect(out).toMatchObject({ ok: true, corrections: [{ rowId: item.rowId, field: 'verdict', to: 'not-real' }] })
  })
})
