// "The run did not file this issue. Is it real?" (SPEC-no-silent-pending §4.3). Pure.
import { describe, expect, it } from 'vitest'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { defect } from '../metrics/fixtures.mjs'

const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-20T00:00:00Z' }
const finding = (id, date, facts = {}, extra = {}) => ({
  id: `run-finding:BCVE-11350:${id}`, lane: 'run-finding', date, project: 'BCVE', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCVE-11350', run: id.split(':')[0], findingId: id.split(':')[1], issueId: id.split(':')[1], title: `[Area] ${id}`,
    issueKind: 'suspected', verdict: null, jiraKey: null, jiraKeySource: null, filing: null, severity: 'Low', runState: 'finished', inProgress: false, ...facts },
  corrections: [], verdictOverride: null, ...extra,
})
const queue = (rows, asOf = '2026-11-20') => reviewQueue(rows, { asOf })
const kinds = (items) => items.map((i) => [i.kind, i.rowId.split(':').slice(2).join(':')])

describe('unfiled run issues', () => {
  it('an issue the run handed to the owner is asked at once when the run is finished or paused', () => {
    const rows = [
      finding('r1:I-01', '2026-11-19', { filing: { state: 'owner-decides', text: 'no fresh-session try' } }),
      finding('r2:I-01', '2026-11-19', { filing: { state: 'owner-decides', text: '' }, runState: 'paused', inProgress: true }),
      finding('r3:I-01', '2026-11-19', { filing: { state: 'owner-decides', text: '' }, runState: 'running', inProgress: true }),
    ]
    const items = queue(rows)
    expect(kinds(items)).toEqual([['finding-unfiled', 'r1:I-01'], ['finding-unfiled', 'r2:I-01']])
    expect(items[0]).toMatchObject({
      title: 'BCVE-11350 · I-01', question: 'The run did not file this issue. Is it real?',
      answers: [{ id: 'real', label: 'Real' }, { id: 'not-real', label: 'Not real' }],
    })
    expect(items[0].detail).toContain('the run says: no fresh-session try')
    expect(correctionsForAnswer(items[0], 'not-real')).toEqual([{ field: 'verdict', to: 'not-real' }])
  })

  it('a suspected or intermittent issue with no key and no decision is asked at once when the run is done, not as a match card', () => {
    const rows = [
      finding('r1:I-02', '2026-11-13'),
      finding('r1:I-03', '2026-11-13', { issueKind: 'intermittent' }),
      finding('r1:I-04', '2026-11-20'),
      finding('r1:I-05', '2026-11-13', { issueKind: 'confirmed' }),
      finding('r1:I-09', '2026-11-20', { issueKind: 'confirmed' }),
      finding('r2:I-01', '2026-11-20', { runState: 'running', inProgress: true }),
    ]
    expect(kinds(queue(rows))).toEqual([['finding-match', 'r1:I-05'], ['finding-unfiled', 'r1:I-02'], ['finding-unfiled', 'r1:I-03'], ['finding-unfiled', 'r1:I-04']])
  })

  it('no card once there is a key, a verdict, a decision not to file, or an owner answer', () => {
    const rows = [
      defect('BCVE-1', { resolution: 'Done' }),
      finding('r1:I-06', '2026-11-01', { jiraKey: 'BCVE-1', jiraKeySource: 'earlier-run' }),
      finding('r1:I-07', '2026-11-01', { verdict: 'false-alarm', filing: { state: 'false-alarm', text: 'x' } }),
      finding('r1:I-08', '2026-11-01', { filing: { state: 'owner-decides', text: '' } }, { verdictOverride: 'real' }),
    ]
    expect(queue(rows).filter((i) => i.kind.startsWith('finding-'))).toEqual([])
  })
})
