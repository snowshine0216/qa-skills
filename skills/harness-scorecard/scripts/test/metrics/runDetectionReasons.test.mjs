// Every run.detection unit carries a reason, and run recall lists what it leaves out
// (SPEC-data-accuracy §4.5). Pure.
import { describe, expect, it } from 'vitest'
import { RUN_DETECTION_METRICS, expectedOutcome } from '../../lib/metrics/runDetection.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { allSources, defect } from './fixtures.mjs'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'

const ctx = { sources: allSources('jira', 'qa-test-run'), asOf: '2026-11-18', includeUnits: true }
const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-17T00:00:00Z' }
const finding = (id, facts = {}, extra = {}) => ({
  id: `run-finding:BCIN-1140-ios:r1:${id}`, lane: 'run-finding', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCIN-1140-ios', run: 'r1', verdict: null, jiraKey: null, ...facts }, corrections: [], verdictOverride: null, ...extra,
})
const escape = (key, facts = {}, extra = {}) =>
  defect(key, { escapeFeature: 'BCIN-1140', labels: [], resolution: 'Done', ...facts }, extra)
const answer = (rowId, field, to, reason = 'owner') =>
  ({ id: `c-${rowId}-${field}`, rowId, field, from: null, to, reason, actor: 'owner', at: '2026-11-18T00:00:00.000Z' })
const recall = (rows, c = ctx) => RUN_DETECTION_METRICS['run.detection.recall-observed'](rows, c)
const precision = (rows) => RUN_DETECTION_METRICS['run.detection.precision'](rows, ctx)
const reasonsOf = (list) => Object.fromEntries(list.map((u) => [u.rowId, u.reason]))

describe('run recall: each unit names why it counts', () => {
  const rows = [
    escape('BCIN-1', { escapeState: 'ai-found', labels: ['ai-discovered'] }),
    escape('BCIN-2', { escapeState: 'ai-found', labels: ['ai-filed'], resolution: 'Will Not Fix', mergedPrs: 1 }),
    escape('BCIN-3', { escapeState: 'confirmed', missedAt: 'run' }),
    escape('BCIN-4', { escapeState: 'confirmed', missedAt: 'misclassified' }),
    escape('BCIN-5', { escapeState: 'confirmed' }),
    escape('BCIN-6', { escapeState: 'confirmed', missedAt: 'run', resolution: 'Will Not Fix', mergedPrs: 1 }),
  ]
  it('hits, misses and pending carry a code and a sentence that names the evidence', () => {
    const reasons = reasonsOf(recall(rows).units)
    expect(reasons['defect:BCIN-1']).toEqual({ code: 'ai-found-real', text: 'ai-discovered label · real (Done)' })
    expect(reasons['defect:BCIN-2']).toMatchObject({ code: 'ai-found-unconfirmed' })
    expect(reasons['defect:BCIN-2'].text).toContain('ai-filed label')
    expect(reasons['defect:BCIN-2'].text).toContain('Will Not Fix')
    expect(reasons['defect:BCIN-3']).toEqual({ code: 'confirmed-at-run', text: 'confirmed escape · missed at run' })
    expect(reasons['defect:BCIN-4'].code).toBe('confirmed-misclassified')
    expect(reasons['defect:BCIN-5']).toEqual({ code: 'confirmed-no-step', text: 'confirmed escape · waiting for the missed-at step' })
    expect(reasons['defect:BCIN-6'].code).toBe('confirmed-unconfirmed')
  })
  it('the owner marking a defect real shows in the sentence', () => {
    const r = applyCorrections([escape('BCIN-7', { escapeState: 'ai-found', labels: ['ai-discovered'], resolution: 'Will Not Fix' })], [answer('defect:BCIN-7', 'verdict', 'real')])
    expect(reasonsOf(recall(r).units)['defect:BCIN-7'].text).toBe('ai-discovered label · real (Will Not Fix, you marked it real)')
  })
})

describe('run recall: left-out units, with why (only with includeUnits)', () => {
  const rows = [
    escape('BCIN-10', { escapeState: 'confirmed', missedAt: 'plan' }),
    escape('BCIN-11', { escapeState: 'confirmed', missedAt: 'filing' }),
    escape('BCIN-12', { escapeState: 'confirmed', missedAt: 'out-of-reach' }),
    escape('BCIN-10464', { escapeState: 'confirmed', missedAt: 'run', resolution: 'Will Not Fix' }),
    escape('BCIN-13', { escapeState: 'confirmed', missedAt: 'run', archived: true }),
    escape('BCIN-14', { escapeState: 'ai-found', labels: ['ai-discovered'], resolution: 'Will Not Fix' }),
    escape('BCIN-15', { escapeState: 'candidate' }),
    escape('BCIN-1', { escapeState: 'ai-found' }),
    defect('BCIN-99', { escapeState: 'ai-found' }),   // not on a tested feature: neither a unit nor left out
  ]
  const rejected = applyCorrections([escape('BCIN-16', { escapeState: 'candidate' })], [answer('defect:BCIN-16', 'facts.escapeState', 'rejected', 'a config change')])

  it('lists every escape run recall does not count, and leaves k / n / pending alone', () => {
    const result = recall([...rows, ...rejected])
    expect(result).toMatchObject({ k: 1, n: 1, pending: 0, unitCount: 1 })
    const reasons = reasonsOf(result.leftOut)
    expect(Object.keys(reasons)).toHaveLength(8)
    expect(reasons['defect:BCIN-10']).toEqual({ code: 'left-out-missed-at-plan', text: 'missed at plan, so the run could not catch it' })
    expect(reasons['defect:BCIN-11'].code).toBe('left-out-missed-at-filing')
    expect(reasons['defect:BCIN-12'].code).toBe('left-out-out-of-reach')
    expect(reasons['defect:BCIN-10464']).toEqual({ code: 'left-out-wont-fix', text: 'confirmed escape, missed at run, but Will Not Fix · not counted' })
    expect(reasons['defect:BCIN-13'].code).toBe('left-out-archived')
    expect(reasons['defect:BCIN-14'].code).toBe('left-out-not-real')
    expect(reasons['defect:BCIN-15'].code).toBe('left-out-candidate')
    expect(reasons['defect:BCIN-16']).toEqual({ code: 'left-out-rejected', text: 'you answered: not an escape ("a config change")' })
  })
  it('a left-out unit the answer moved out of the count is corrected', () => {
    const left = recall(rejected).leftOut
    expect(left.map((u) => [u.rowId, u.corrected])).toEqual([['defect:BCIN-16', false]])   // candidate was outside run recall too
    const wasMissed = applyCorrections([escape('BCIN-17', { escapeState: 'confirmed', missedAt: 'run' })], [answer('defect:BCIN-17', 'facts.missedAt', 'plan')])
    expect(recall(wasMissed).leftOut.map((u) => [u.rowId, u.corrected])).toEqual([['defect:BCIN-17', true]])
  })
  it('without includeUnits there is no leftOut field', () => {
    expect(recall(rows, { ...ctx, includeUnits: false })).not.toHaveProperty('leftOut')
  })
  it('the unit filter narrows left-out units too', () => {
    const result = recall(rows, { ...ctx, unitFilter: (r) => r.id === 'defect:BCIN-10' })
    expect(result.leftOut.map((u) => u.rowId)).toEqual(['defect:BCIN-10'])
  })
  it('expectedOutcome is unchanged by the reasons', () => {
    expect(rows.map(expectedOutcome)).toEqual([null, null, null, null, null, null, null, 'found', null])
  })
})

describe('run precision: each finding names why it counts', () => {
  const rows = [
    finding('I-01', { jiraKey: 'BCIN-10864', jiraKeySource: 'filing-table' }),
    finding('I-02', { jiraKey: 'BCIN-10867', jiraKeySource: 'issue-file' }),
    finding('I-03', { inProgress: false, runState: 'finished' }),
    finding('I-04', { jiraKey: 'BCIN-404', jiraKeySource: 'issue-file', inProgress: false, runState: 'finished' }),
    finding('I-05', { jiraKey: 'BCIN-3', jiraKeySource: 'filing-table' }),
    finding('DC-01', { verdict: 'duplicate' }),
    finding('DC-02', { verdict: 'false-alarm' }),
    defect('BCIN-10864', { resolution: null, status: 'To Do' }),
    defect('BCIN-10867', { resolution: 'Will Not Fix' }),
    defect('BCIN-3', { resolution: 'Will Not Fix', mergedPrs: 1 }),
  ]
  const id = (s) => `run-finding:BCIN-1140-ios:r1:${s}`
  it('defect, run and pending reasons', () => {
    const reasons = reasonsOf(precision(rows).units)
    expect(reasons[id('I-01')]).toEqual({ code: 'finding-real-defect', text: 'linked BCIN-10864 (filing table) · real (To Do)' })
    expect(reasons[id('I-02')]).toEqual({ code: 'finding-false-alarm-defect', text: 'linked BCIN-10867 (issue file) · Will Not Fix · false alarm' })
    expect(reasons[id('I-03')]).toEqual({ code: 'pending-no-key', text: 'no Jira key and no filing decision · asked in Needs your input from 2026-11-08 ("Which Jira defect is this?")', due: '2026-11-08' })
    expect(reasons[id('I-04')].code).toBe('pending-key-no-defect')
    expect(reasons[id('I-05')].code).toBe('pending-defect-unconfirmed')
    expect(reasons[id('DC-01')]).toEqual({ code: 'finding-real-run', text: "the run's verdict: duplicate" })
    expect(reasons[id('DC-02')].code).toBe('finding-false-alarm-run')
  })
  it("the owner's answer names itself and its reason", () => {
    const f = finding('I-06')
    const r = applyCorrections([f], [answer(f.id, 'verdict', 'not-real', 'cannot reproduce')])
    expect(reasonsOf(precision(r).units)[f.id]).toEqual({ code: 'finding-false-alarm-owner', text: 'you answered: not real ("cannot reproduce")' })
    const g = finding('I-07')
    expect(reasonsOf(precision(applyCorrections([g], [answer(g.id, 'verdict', 'real')])).units)[g.id].code).toBe('finding-real-owner')
  })
  it('precision has no left-out group', () => {
    expect(precision(rows)).not.toHaveProperty('leftOut')
  })
})

// The match card's answer runs through the real queue path: card → corrections → applied on read.
describe('run precision: a match answer', () => {
  it('a same:<key> answer settles the pending finding and counts as corrected', () => {
    const rows = [
      escape('BCIN-21', { summary: 'Grid sort order lost after refresh', escapeState: 'ai-found', labels: ['ai-discovered'], featureKeys: ['BCIN-1140'] }),
      finding('I-07', { issueId: 'I-07', title: 'Grid sort order lost after refresh', planKey: 'BCIN-1140', inProgress: false }),
    ]
    const before = precision(rows)
    const [card] = reviewQueue(rows, { asOf: '2026-11-18' }).filter((i) => i.kind === 'finding-match')
    expect(card.answers.map((a) => a.id)).toContain('same:BCIN-21')
    const out = answerToCorrections({
      rows, asOf: '2026-11-18', body: { itemId: card.id, answer: 'same:BCIN-21', reason: 'same bug' }, now: () => '2026-11-18T00:00:00Z', newId: () => 'c1',
    })
    expect(out.ok).toBe(true)
    const after = precision(applyCorrections(rows, out.corrections))
    expect([after.pending, after.n, after.k, after.corrected]).toEqual([before.pending - 1, before.n + 1, before.k + 1, 1])
    const unit = after.units.find((u) => u.rowId === 'run-finding:BCIN-1140-ios:r1:I-07')
    expect(unit.reason).toEqual({ code: 'finding-real-defect', text: 'linked BCIN-21 (your match) · real (Done)' })
  })
})
