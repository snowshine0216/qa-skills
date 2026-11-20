// The queue and the pending reasons agree for every card route, on its due day and the day
// before; stale waits become stuck (SPEC-no-silent-pending §3, review 2026-11-20). Pure.
import { describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { RUN_DETECTION_METRICS } from '../../lib/metrics/runDetection.mjs'
import { plusDays } from '../../lib/metrics/findingRoutes.mjs'
import { stuckUnits } from '../../lib/metrics/stuck.mjs'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { allSources, defect } from './fixtures.mjs'

const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-20T00:00:00Z' }
const finding = (issueId, facts = {}) => ({
  id: `run-finding:BCIN-6386:r1:${issueId}`, lane: 'run-finding', date: '2026-11-10', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCIN-6386', run: 'r1', findingId: issueId, issueId, title: issueId, issueKind: 'confirmed', planKey: 'BCIN-6386',
    verdict: null, jiraKey: null, jiraKeySource: null, filing: null, runState: 'finished', inProgress: false, ...facts },
  corrections: [], verdictOverride: null,
})
const ctx = (asOf) => ({ sources: allSources('qa-test-run', 'jira'), asOf, includeUnits: true })
const precision = (rows, asOf) => RUN_DETECTION_METRICS['run.detection.precision'](rows, ctx(asOf))
const unitOf = (rows, asOf, id) => precision(rows, asOf).units.find((u) => u.rowId === id)
const queueOf = (rows, asOf) => reviewQueue(rows, { asOf })
const stuckOf = (rows, asOf) => stuckUnits(rows, { asOf, receipts: [], queueRowIds: new Set(queueOf(rows, asOf).map((i) => i.rowId)) })
const OWNER = { state: 'owner-decides', text: 'no fresh try' }
const PAUSED = { runState: 'paused', inProgress: true }

describe('every card route: no card the day before it is due, a card on the day, never stuck', () => {
  it.each([
    ['owner decides, finished run', finding('I-01', { filing: OWNER }), 'pending-owner-decides', '2026-11-10', 'finding-unfiled'],
    ['owner decides, paused run', finding('I-02', { filing: OWNER, ...PAUSED }), 'pending-owner-decides', '2026-11-10', 'finding-unfiled'],
    ['suspected, finished run', finding('I-03', { issueKind: 'suspected' }), 'pending-unfiled', '2026-11-10', 'finding-unfiled'],
    ['intermittent, paused run', finding('I-04', { issueKind: 'intermittent', ...PAUSED }), 'pending-unfiled', '2026-11-10', 'finding-unfiled'],
    ['confirmed, no key', finding('I-05'), 'pending-no-key', '2026-11-17', 'finding-match'],
    ['owner key not in the Jira read', finding('I-06', { jiraKey: 'BCIN-77', jiraKeySource: 'owner' }), 'pending-key-no-defect', '2026-11-17', 'finding-verdict'],
    ['run key not in the Jira read', finding('I-07', { jiraKey: 'BCIN-78', jiraKeySource: 'issue-file' }), 'pending-key-no-defect', '2026-11-17', 'finding-match'],
    ['finished run, open filing (no decision)', finding('I-08', { issueKind: 'suspected', filing: { state: 'open', text: 'retry' } }), 'pending-unfiled', '2026-11-10', 'finding-unfiled'],
  ])('%s', (_, row, code, due, kind) => {
    const before = plusDays(due, -1)
    expect(unitOf([row], before, row.id).reason).toMatchObject({ code, due })
    expect(queueOf([row], before).filter((i) => i.rowId === row.id)).toEqual([])
    expect(stuckOf([row], before)).toEqual([])
    expect(queueOf([row], due).filter((i) => i.rowId === row.id).map((i) => i.kind)).toEqual([kind])
    expect(stuckOf([row], due)).toEqual([])
  })
})

describe('the owner-decides reason names its day', () => {
  it('says since when it is in Needs your input', () => {
    expect(unitOf([finding('I-01', { filing: OWNER })], '2026-11-20', 'run-finding:BCIN-6386:r1:I-01').reason.text)
      .toBe('the run left it to you ("no fresh try") · in Needs your input since 2026-11-10')
  })
})

describe('a run still running is stale 14 days after it started', () => {
  const running = finding('I-09', { runState: 'running', inProgress: true })
  it('names the day it becomes stuck, and is stuck from then on', () => {
    expect(unitOf([running], '2026-11-20', running.id).reason).toEqual({ code: 'pending-run-open', text: 'the run is still running · asked once it finishes or pauses · stuck if still running on 2026-11-24', due: '2026-11-24' })
    expect(stuckOf([running], '2026-11-23')).toEqual([])
    expect(stuckOf([running], '2026-11-24')).toMatchObject([{ rowId: running.id, code: 'pending-run-open', why: 'stale', due: '2026-11-24' }])
  })
})

describe('answers round-trip: the card drops out and the metric takes the verdict', () => {
  it('unfiled card answered "Not real"', () => {
    const row = finding('I-03', { issueKind: 'suspected' })
    const [item] = queueOf([row], '2026-11-20')
    const rows = applyCorrections([row], correctionsForAnswer(item, 'not-real').map((c, i) => ({ id: `c${i}`, rowId: row.id, reason: 'r', actor: 'owner', at: '2026-11-20T01:00:00.000Z', ...c })))
    expect(queueOf(rows, '2026-11-20')).toEqual([])
    expect(unitOf(rows, '2026-11-20', row.id)).toMatchObject({ hit: false, reason: { code: 'finding-false-alarm-owner' } })
  })

  it('an earlier-run key, corrected by the owner, reads as your match; a not-real answer wins over its defect', () => {
    const linked = finding('I-10', { jiraKey: 'BCIN-10866', jiraKeySource: 'earlier-run', recurrenceOf: { run: 'r0', issueId: 'I-01' } })
    const answer = (field, to) => ({ id: field, rowId: linked.id, field, to, reason: 'r', actor: 'owner', at: '2026-11-20T01:00:00.000Z' })
    const relinked = applyCorrections([defect('BCIN-1'), linked], [answer('facts.jiraKey', 'BCIN-1'), answer('facts.jiraKeySource', 'owner')])
    expect(unitOf(relinked, '2026-11-20', linked.id).reason.text).toContain('linked BCIN-1 (your match)')
    const rejected = applyCorrections([defect('BCIN-10866', { resolution: 'Done' }), linked], [answer('verdict', 'not-real')])
    expect(unitOf(rejected, '2026-11-20', linked.id)).toMatchObject({ hit: false, reason: { code: 'finding-false-alarm-owner' } })
  })
})

describe('the match card names where a repeat key came from', () => {
  it('an earlier-run key not in the defect lane', () => {
    const row = finding('I-11', { jiraKey: 'BCIN-99', jiraKeySource: 'earlier-run', recurrenceOf: { run: 'r0', issueId: 'I-04' } })
    expect(queueOf([row], '2026-11-20')[0].detail).toContain('BCIN-99 from the same issue in run r0 I-04, not in the defect lane')
  })
})
