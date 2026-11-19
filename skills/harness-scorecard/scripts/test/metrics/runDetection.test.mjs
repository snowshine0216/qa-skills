// run.detection per feature (SPEC-nft-authentic §4.4; F4, F5). Pure.
import { describe, expect, it } from 'vitest'
import { expectedOutcome, findingVerdict, RUN_DETECTION_METRICS } from '../../lib/metrics/runDetection.mjs'
import { markEscapes } from '../../lib/collector/settle/escapes.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { allSources, defect } from './fixtures.mjs'

const ctx = { sources: allSources('jira', 'qa-test-run'), asOf: '2026-11-17' }
const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-17T00:00:00Z' }
const finding = (id, facts = {}, extra = {}) => ({
  id: `run-finding:BCIN-1140-ios:${id}`, lane: 'run-finding', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCIN-1140-ios', verdict: null, jiraKey: null, ...facts }, corrections: [], verdictOverride: null, ...extra,
})
const escape = (key, facts = {}, extra = {}) =>
  defect(key, { escapeFeature: 'BCIN-1140', labels: [], resolution: 'Done', ...facts }, extra)
const answer = (key, field, to, rowId = `defect:${key}`) =>
  ({ id: `c-${key}-${field}`, rowId, field, from: null, to, reason: 'owner', actor: 'owner', at: '2026-11-18T00:00:00.000Z' })
const index = (...defects) => new Map(defects.map((d) => [d.id.slice('defect:'.length), d]))

describe('findingVerdict: the run, else the named defect (§4.4)', () => {
  it('the run\'s own verdict wins', () => {
    expect(findingVerdict(finding('r1:DC-01', { verdict: 'duplicate', jiraKey: 'BCIN-1' }), index(defect('BCIN-1', { resolution: "Won't Fix" }))))
      .toEqual({ verdict: 'duplicate', source: 'run' })
  })
  it('no run verdict: a real defect makes it real (BCIN-10815)', () => {
    expect(findingVerdict(finding('r1:DC-01', { jiraKey: 'BCIN-10815' }), index(defect('BCIN-10815', { resolution: null }))))
      .toEqual({ verdict: 'real', source: 'defect' })
  })
  it("no run verdict: a not-real defect (Won't Fix) makes it a false alarm", () => {
    expect(findingVerdict(finding('r1:DC-01', { jiraKey: 'BCIN-2' }), index(defect('BCIN-2', { resolution: "Won't Fix" }))))
      .toEqual({ verdict: 'false-alarm', source: 'defect' })
  })
  it('an unconfirmed defect, an unknown key or no key leaves it pending', () => {
    const unconfirmed = defect('BCIN-3', { resolution: "Won't Fix", mergedPrs: 1 })
    expect(findingVerdict(finding('a', { jiraKey: 'BCIN-3' }), index(unconfirmed))).toEqual({ verdict: null, source: null })
    expect(findingVerdict(finding('b', { jiraKey: 'BCIN-404' }), index())).toEqual({ verdict: null, source: null })
    expect(findingVerdict(finding('c'), index())).toEqual({ verdict: null, source: null })
  })
  it('needs-info is not a verdict: the named defect decides', () => {
    expect(findingVerdict(finding('a', { verdict: 'needs-info', jiraKey: 'BCIN-1' }), index(defect('BCIN-1'))))
      .toEqual({ verdict: 'real', source: 'defect' })
  })
  it("the owner's answer (verdict correction) beats both", () => {
    const answered = finding('a', { verdict: 'real' }, { verdictOverride: 'not-real' })
    expect(findingVerdict(answered, index())).toEqual({ verdict: 'false-alarm', source: 'owner' })
    expect(findingVerdict(finding('b', {}, { verdictOverride: 'real' }), index())).toEqual({ verdict: 'real', source: 'owner' })
  })
})

describe('run.detection.precision = confirmed findings ÷ findings with a verdict', () => {
  it('real or duplicate confirm; false alarm misses; no verdict is pending', () => {
    const rows = [
      finding('r1:a', { verdict: 'real' }), finding('r1:b', { verdict: 'duplicate' }), finding('r1:c', { verdict: 'false-alarm' }),
      finding('r1:d', { jiraKey: 'BCIN-10815' }), finding('r1:e', { jiraKey: 'BCIN-2' }), finding('r1:f'),
      defect('BCIN-10815', { resolution: null }), defect('BCIN-2', { resolution: "Won't Fix" }),
    ]
    expect(RUN_DETECTION_METRICS['run.detection.precision'](rows, ctx)).toMatchObject({ k: 3, n: 5, pending: 1 })
  })
})

describe('expectedOutcome: one unit per (feature, defect) from the escape population', () => {
  it.each([
    ['ai-found and real → found', escape('BCIN-1', { escapeState: 'ai-found' }), 'found'],
    ['ai-found unconfirmed → pending', escape('BCIN-1', { escapeState: 'ai-found', resolution: "Won't Fix", mergedPrs: 1 }), 'pending'],
    ['ai-found not real → outside', escape('BCIN-1', { escapeState: 'ai-found', resolution: "Won't Fix" }), null],
    ['confirmed at run → missed', escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'run' }), 'missed'],
    ['confirmed at misclassified → misclassified', escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'misclassified' }), 'misclassified'],
    ['confirmed at plan → outside', escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'plan' }), null],
    ['confirmed at filing → outside', escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'filing' }), null],
    ['confirmed out of reach → outside', escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'out-of-reach' }), null],
    ['confirmed, step not given yet → pending', escape('BCIN-1', { escapeState: 'confirmed' }), 'pending'],
    ['confirmed, step null → pending', escape('BCIN-1', { escapeState: 'confirmed', missedAt: null }), 'pending'],
    ["confirmed at run but Won't Fix (not real) → outside", escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'run', resolution: "Won't Fix" }), null],
    ['confirmed at run but archived without evidence → outside', escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'run', archived: true }), null],
    ["confirmed at run, Won't Fix with evidence (unconfirmed) → pending", escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'run', resolution: "Won't Fix", mergedPrs: 1 }), 'pending'],
    ["confirmed at plan, Won't Fix with evidence → outside (plan is never in run recall)", escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'plan', resolution: "Won't Fix", mergedPrs: 1 }), null],
    ["confirmed at run, Won't Fix but the owner says real → missed", escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'run', resolution: "Won't Fix" }, { verdictOverride: 'real' }), 'missed'],
    ['rejected but settled ai-found and real → found', escape('BCIN-1', { escapeState: 'rejected', escapeSettledState: 'ai-found' }), 'found'],
    ['confirmed, a step named like a prototype key → outside', escape('BCIN-1', { escapeState: 'confirmed', missedAt: 'constructor' }), null],
    ['candidate (unanswered) → outside', escape('BCIN-1', { escapeState: 'candidate' }), null],
    ['rejected → outside', escape('BCIN-1', { escapeState: 'rejected' }), null],
    ['no tested feature → outside', defect('BCIN-1', { escapeState: 'ai-found' }), null],
  ])('%s', (_name, row, outcome) => {
    expect(expectedOutcome(row)).toBe(outcome)
  })
})

describe('run.detection.recall-observed = found ÷ (found + missed + misclassified)', () => {
  const recall = (rows) => RUN_DETECTION_METRICS['run.detection.recall-observed'](rows, { ...ctx, includeUnits: true })

  it('counts each defect once however many runs reported it, with no 30-day timer', () => {
    const rows = [
      finding('r1:DC-01', { jiraKey: 'BCIN-10815' }), finding('r2:DC-01', { jiraKey: 'BCIN-10815' }),
      finding('r3:DC-04', { jiraKey: 'BCIN-10815' }), finding('r4:DC-02', { jiraKey: 'BCIN-10815' }),
      escape('BCIN-10815', { escapeState: 'ai-found', labels: ['ai-discovered'] }),
    ]
    const result = recall(rows)
    expect(result).toMatchObject({ k: 1, n: 1, pending: 0 })
    expect(result.units.map((u) => u.rowId)).toEqual(['defect:BCIN-10815'])
  })

  it('found, missed and misclassified count; plan, filing, candidates and not-real stay out', () => {
    const rows = [
      escape('BCIN-1', { escapeState: 'ai-found' }),
      escape('BCIN-2', { escapeState: 'ai-found', resolution: "Won't Fix", mergedPrs: 1 }),   // pending
      escape('BCIN-3', { escapeState: 'ai-found', resolution: "Won't Fix" }),                 // not real: out
      escape('BCIN-4', { escapeState: 'confirmed', missedAt: 'run' }),
      escape('BCIN-5', { escapeState: 'confirmed', missedAt: 'misclassified' }),
      escape('BCIN-6', { escapeState: 'confirmed', missedAt: 'plan' }),
      escape('BCIN-7', { escapeState: 'confirmed', missedAt: 'filing' }),
      escape('BCIN-8', { escapeState: 'candidate' }),
    ]
    expect(recall(rows)).toMatchObject({ k: 1, n: 3, pending: 1 })
  })

  it("an owner's escape answer on read moves the unit (corrections are applied before metrics)", () => {
    const rows = applyCorrections([escape('BCIN-9', { escapeState: 'confirmed', missedAt: 'plan' })], [answer('BCIN-9', 'facts.missedAt', 'run')])
    expect(recall(rows)).toMatchObject({ k: 0, n: 1, corrected: 1 })
  })

  it('a confirmed escape with no step yet is a pending unit until the owner gives the step', () => {
    const result = recall([escape('BCIN-11', { escapeState: 'confirmed' }), escape('BCIN-12', { escapeState: 'confirmed', missedAt: 'run' })])
    expect(result).toMatchObject({ k: 0, n: 1, pending: 1 })
    expect(result.units.map((u) => [u.rowId, u.hit])).toEqual([['defect:BCIN-11', null], ['defect:BCIN-12', false]])
  })

  it('a defect linked to two tested features is one unit, under the lowest key settle gives it', () => {
    const runs = [{ feature: 'BCIN-1150-web', run: 'r2', date: '2026-11-01' }, { feature: 'BCIN-1140-ios', run: 'r1', date: '2026-11-01' }]
    const raw = defect('BCIN-20', { links: ['BCIN-1150', 'BCIN-1140'], regression: 'new-feature', resolution: 'Done' })
    const rows = markEscapes([
      finding('r1:DC-01', { jiraKey: 'BCIN-20' }),
      { ...finding('r2:DC-01', { jiraKey: 'BCIN-20', feature: 'BCIN-1150-web' }), id: 'run-finding:BCIN-1150-web:r2:DC-01' },
      raw,
    ], runs)
    const result = recall(rows)
    expect(result).toMatchObject({ k: 1, n: 1 })
    expect(result.units.map((u) => [u.rowId, u.row.facts.escapeFeature])).toEqual([['defect:BCIN-20', 'BCIN-1140']])
  })

  it('old stored expected-defect rows are never units', () => {
    const stale = finding('r1:expected:BCIN-1', { kind: 'expected-defect', outcome: 'found' })
    expect(recall([stale]).unitCount).toBe(0)
  })
})

describe("Won't Fix wins over a confirmed escape (SPEC-data-accuracy §4.2)", () => {
  const recall = (rows) => RUN_DETECTION_METRICS['run.detection.recall-observed'](rows, { ...ctx, includeUnits: true })
  it('a confirmed escape that is not real leaves run recall; an unconfirmed one is pending', () => {
    const rows = [
      escape('BCIN-10464', { escapeState: 'confirmed', missedAt: 'run', resolution: "Won't Fix" }),
      escape('BCIN-2', { escapeState: 'confirmed', missedAt: 'run', resolution: "Won't Fix", mergedPrs: 1 }),
      escape('BCIN-3', { escapeState: 'ai-found' }),
    ]
    const result = recall(rows)
    expect(result).toMatchObject({ k: 1, n: 1, pending: 1 })
    expect(result.units.map((u) => u.rowId)).toEqual(['defect:BCIN-2', 'defect:BCIN-3'])
  })
})

describe('corrected means the answer changed the outcome (SPEC-data-accuracy §4.4)', () => {
  const recall = (rows) => RUN_DETECTION_METRICS['run.detection.recall-observed'](rows, ctx)
  const precision = (rows) => RUN_DETECTION_METRICS['run.detection.precision'](rows, ctx)

  it("recall: marking a Won't Fix confirmed escape real brings it in, so it is corrected", () => {
    const rows = applyCorrections([escape('BCIN-10445', { escapeState: 'confirmed', missedAt: 'run', resolution: "Won't Fix" })], [answer('BCIN-10445', 'verdict', 'real')])
    expect(recall(rows)).toMatchObject({ k: 0, n: 1, corrected: 1 })
  })
  it('recall: an old rejected answer the ai-discovered label overrides changes nothing', () => {
    const settled = escape('BCIN-5', { escapeState: 'ai-found', escapeSettledState: 'ai-found', labels: ['ai-discovered'] })
    const rows = applyCorrections([settled], [answer('BCIN-5', 'facts.escapeState', 'rejected')])
    expect(recall(rows)).toMatchObject({ k: 1, n: 1, corrected: 0 })
  })
  it('recall: a step answer that keeps the same outcome is not corrected', () => {
    const rows = applyCorrections([escape('BCIN-6', { escapeState: 'confirmed', missedAt: 'run' })], [answer('BCIN-6', 'facts.missedAt', 'misclassified')])
    expect(recall(rows)).toMatchObject({ k: 0, n: 1, corrected: 0 })
  })
  it("precision: the owner's verdict counts as corrected only when it differs from the run's", () => {
    const same = finding('r1:a', { verdict: 'real' })
    const flipped = finding('r1:b', { verdict: 'false-alarm' })
    const rows = applyCorrections([same, flipped], [answer('a', 'verdict', 'real', same.id), answer('b', 'verdict', 'real', flipped.id)])
    expect(precision(rows)).toMatchObject({ k: 2, n: 2, corrected: 1 })
  })
})
