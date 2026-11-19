// Re-step cards: a run reported a confirmed escape recorded as missed at plan or run (SPEC-data-accuracy §4.3).
import { describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { restepLive } from '../../lib/queue/restepItems.mjs'
import { defect } from '../metrics/fixtures.mjs'

const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-17T00:00:00Z' }
const issue = (issueId, facts = {}) => ({
  id: `run-finding:BCIN-9416-web:20261101-r:${issueId}`, lane: 'run-finding', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', issueId, title: 'Grid sort lost', verdict: null, jiraKey: 'BCFR-6572', jiraKeySource: 'issue-file', planKey: 'BCIN-9416', feature: 'BCIN-9416-web', run: '20261101-r', inProgress: false, ...facts },
  corrections: [], verdictOverride: null,
})
const escape = (missedAt, facts = {}) => defect('BCFR-6572', { summary: 'Grid sort lost', labels: [], escapeFeature: 'BCIN-9416', escapeState: 'confirmed', missedAt, ...facts })
const asOf = '2026-11-18'
const restep = (rows) => reviewQueue(rows, { asOf }).filter((i) => i.kind === 'escape-restep')
const answer = (rows, item, ans) => answerToCorrections({
  rows, asOf, body: { itemId: item.id, answer: ans, reason: 'the run did report it' }, now: () => '2026-11-18T00:00:00Z', newId: () => 'c1',
})

describe('re-step cards', () => {
  it('a finding linked to a confirmed escape missed at plan → one card on the defect, naming the issue and run', () => {
    const [card] = restep([escape('plan'), issue('I-09')])
    expect(card).toMatchObject({ rowId: 'defect:BCFR-6572', title: 'BCFR-6572', findingIds: ['run-finding:BCIN-9416-web:20261101-r:I-09'] })
    expect(card.question).toBe('The run reported BCFR-6572 as I-09 (20261101-r), but your answer says missed at plan. Change missed-at to filing?')
    expect(card.answers.map((a) => a.id)).toEqual(['filing', 'keep'])
  })

  it('missed at run too, by any key source; two findings → one card naming both', () => {
    const [card] = restep([escape('run'), issue('I-09', { jiraKeySource: 'owner' }), { ...issue('I-10', { run: '20261102-s' }), id: 'run-finding:y:I-10' }])
    expect(card.question).toContain('as I-09 (20261101-r), I-10 (20261102-s)')
    expect(card.question).toContain('missed at run')
  })

  it('missed at filing or misclassified, unconfirmed, rejected, no linked finding → no card', () => {
    expect(restep([escape('filing'), issue('I-09')])).toEqual([])
    expect(restep([escape('misclassified'), issue('I-09')])).toEqual([])
    expect(restep([escape(null, { escapeState: 'candidate' }), issue('I-09')])).toEqual([])
    expect(restep([escape('plan', { escapeState: 'rejected' }), issue('I-09')])).toEqual([])
    expect(restep([escape('plan')])).toEqual([])
  })

  it('Change → facts.missedAt = filing on the defect; the card drops out', () => {
    const rows = [escape('plan'), issue('I-09')]
    const [card] = restep(rows)
    expect(correctionsForAnswer(card, 'filing')).toEqual([{ field: 'facts.missedAt', to: 'filing' }])
    const out = answer(rows, card, 'filing')
    expect(out.corrections).toMatchObject([{ rowId: 'defect:BCFR-6572', field: 'facts.missedAt', to: 'filing' }])
    expect(restep(applyCorrections(rows, out.corrections))).toEqual([])
  })

  it('Keep records every linked finding, leaves missed-at alone, and the card stops; a new finding asks again', () => {
    const rows = [escape('plan'), issue('I-09')]
    const [card] = restep(rows)
    expect(correctionsForAnswer(card, 'keep')).toEqual([{ field: 'facts.restepKept', to: ['run-finding:BCIN-9416-web:20261101-r:I-09'] }])
    const kept = applyCorrections(rows, answer(rows, card, 'keep').corrections)
    expect(kept[0].facts.missedAt).toBe('plan')
    expect(restep(kept)).toEqual([])
    const later = [...kept, { ...issue('I-10'), id: 'run-finding:y:I-10' }]
    expect(restep(later)[0].findingIds).toEqual(['run-finding:BCIN-9416-web:20261101-r:I-09', 'run-finding:y:I-10'])
  })

  it('a match answer that links a finding to such an escape brings the re-step card', () => {
    const rows = [escape('plan'), issue('I-09', { jiraKey: null, jiraKeySource: null })]
    const [match] = reviewQueue(rows, { asOf }).filter((i) => i.kind === 'finding-match')
    const out = answer(rows, match, 'same:BCFR-6572')
    expect(restep(applyCorrections(rows, out.corrections)).map((c) => c.rowId)).toEqual(['defect:BCFR-6572'])
  })

  it('only a run on or before the day the defect was created can trigger the card', () => {
    const created = { created: '2026-11-01T09:30:00.000+0800' }
    expect(restep([escape('plan', created), issue('I-09')]).map((c) => c.rowId)).toEqual(['defect:BCFR-6572'])
    expect(restep([escape('plan', { created: '2026-10-31T23:00:00.000+0800' }), issue('I-09')])).toEqual([])
    const [card] = restep([escape('plan', created), issue('I-09'), { ...issue('I-10', { run: '20261105-s' }), id: 'run-finding:y:I-10', date: '2026-11-05' }])
    expect(card.findingIds).toEqual(['run-finding:BCIN-9416-web:20261101-r:I-09'])
  })

  it('with no created date the defect row date is the filing day', () => {
    expect(restep([{ ...escape('plan'), date: '2026-10-30' }, issue('I-09')])).toEqual([])
    expect(restep([{ ...escape('plan'), date: '2026-11-01' }, issue('I-09')]).map((c) => c.rowId)).toEqual(['defect:BCFR-6572'])
  })

  it('a finding the run or the owner called not real does not trigger the card', () => {
    expect(restep([escape('plan'), issue('I-09', { verdict: 'false-alarm' })])).toEqual([])
    expect(restep([escape('plan'), { ...issue('I-09'), verdictOverride: 'not-real' }])).toEqual([])
    expect(restep([escape('plan'), { ...issue('I-09', { verdict: 'false-alarm' }), verdictOverride: 'real' }]).map((c) => c.rowId)).toEqual(['defect:BCFR-6572'])
  })
})

describe('restepLive', () => {
  const later = { ...issue('I-10', { run: '20261110-s' }), id: 'run-finding:y:I-10', date: '2026-11-10' }

  it('live with the issues that reported the defect first', () => {
    expect(restepLive(escape('plan'), [escape('plan'), issue('I-09'), later])).toEqual({ live: true, issues: [{ issueId: 'I-09', run: '20261101-r' }] })
  })

  it('not live once kept, still naming the issues', () => {
    const kept = escape('plan', { restepKept: ['run-finding:BCIN-9416-web:20261101-r:I-09'] })
    expect(restepLive(kept, [kept, issue('I-09')])).toEqual({ live: false, issues: [{ issueId: 'I-09', run: '20261101-r' }] })
  })

  it('not live for a step the run cannot contradict, or with no finding', () => {
    expect(restepLive(escape('filing'), [escape('filing'), issue('I-09')]).live).toBe(false)
    expect(restepLive(escape('plan'), [escape('plan')])).toEqual({ live: false, issues: [] })
  })
})
