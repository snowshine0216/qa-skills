import { describe, it, expect } from 'vitest'
import { areviewRowId, grokCallOf, openCallsFrom, settledBy } from '../../lib/outcomes/openCalls.mjs'

const KEY = 'wdio-jenkins:Menubar:TC85654'
const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js'

const areview = (runId, reviewDate, over = {}) => ({
  origin: 'areview', id: `${runId}:${KEY}`, runId, caseKey: KEY, job: 'Menubar', tcId: 'TC85654', reviewDate,
  class: 'POSSIBLE PROD', build: 1031, spec: SPEC, paths: [SPEC], commit: '9f366312', libraryVersion: '11.6.1100.01311', ...over,
})

const row = (over = {}, facts = {}) => ({
  id: 'pipeline-tc:2026-11-17:Menubar:TC85654', lane: 'pipeline-tc', date: '2026-11-17', job: 'Menubar',
  facts: { tc: 'TC85654', triage: 'possible-prod', hand: null, known: false, build: 1030, spec: 'ReportEditor_menubar.spec.js', inSummary: true, ...facts },
  ...over,
})

const outcome = (event, value, over = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: KEY, settles: null, event, value, observedAt: '2026-11-19T05:00:00Z', source: { kind: 'test', ref: 't' }, ...over,
})
const clearance = (call, attribution) => outcome('clearance', { call, attribution })
const handVerdict = (verdict, when, settles = null) => outcome('hand-verdict', { verdict, when }, { settles })

describe('grokCallOf: a scorecard ledger pipeline-tc row as an open-call candidate (pure)', () => {
  it('maps a Grok first call to the call shape (commit and Library unknown, helpers unknown)', () => {
    expect(grokCallOf(row())).toEqual({
      origin: 'grok', id: 'pipeline-tc:2026-11-17:Menubar:TC85654', runId: null, caseKey: KEY, job: 'Menubar', tcId: 'TC85654',
      reviewDate: '2026-11-17', class: 'POSSIBLE PROD', build: 1030, spec: 'ReportEditor_menubar.spec.js', paths: null,
      commit: null, libraryVersion: null, ledgerSettled: false,
    })
  })

  it.each([
    ['an areview row (T19, origin areview)', row({}, { origin: 'areview' })],
    ['no job', row({ job: null })],
    ['a job-level id', row({}, { tc: 'JOB:Menubar' })],
    ['an unjudged triage', row({}, { triage: 'not-assessed' })],
    ['another lane', row({ lane: 'fix' })],
    ['a retired row', row({ retired: true })],
  ])('skips %s', (_, r) => {
    expect(grokCallOf(r)).toBeNull()
  })

  it('a conclusive Grok hand verdict or a known mark settles it in the ledger', () => {
    expect(grokCallOf(row({}, { hand: 'product' })).ledgerSettled).toBe(true)
    expect(grokCallOf(row({}, { hand: 'hand-pass' })).ledgerSettled).toBe(true)
    expect(grokCallOf(row({}, { known: true })).ledgerSettled).toBe(true)
    expect(grokCallOf(row({}, { hand: 'fallback' })).ledgerSettled).toBe(false)
  })
})

describe('settledBy (pure, documented)', () => {
  const a1 = areview('reporteditor:2026-11-10', '2026-11-10')
  const a2 = areview('reporteditor:2026-11-12', '2026-11-12')
  const calls = [a1, a2]

  it.each([
    ['nothing yet', a2, [], [], null],
    ['a test-changed-only clearance on it', a2, [clearance(a2.id, 'test-changed-only')], [], 'clearance'],
    ['a clearance with another attribution does not settle', a2, [clearance(a2.id, 'both')], [], null],
    ['a conclusive hand verdict naming it', a1, [handVerdict('PASS', '2026-11-11', a1.id)], [], 'hand'],
    ['a hand verdict that is not conclusive', a1, [handVerdict('BLOCKED (login)', '2026-11-11', a1.id)], [], null],
    ['an unnamed hand verdict settles the latest call on or before it', a1, [handVerdict('FAIL PRODUCT', '2026-11-11')], [], 'hand'],
    ['… and not an earlier one', a1, [handVerdict('FAIL PRODUCT', '2026-11-13')], [], null],
    ['an owner verdict correction on its scorecard row', a2, [], [{ rowId: areviewRowId(a2), field: 'verdict', to: 'not-real' }], 'owner'],
    ['an owner correction of another field', a2, [], [{ rowId: areviewRowId(a2), field: 'facts.note', to: 'x' }], null],
  ])('%s', (_, call, outcomes, corrections, expected) => {
    expect(settledBy(call, { calls, outcomes, corrections })).toBe(expected)
  })

  it('a Grok call settled in the ledger, or by an owner correction on its row id', () => {
    const g = grokCallOf(row({}, { hand: 'product' }))
    expect(settledBy(g, { calls: [g], outcomes: [], corrections: [] })).toBe('ledger')
    const open = grokCallOf(row())
    expect(settledBy(open, { calls: [open], outcomes: [], corrections: [{ rowId: open.id, field: 'verdict', to: 'real' }] })).toBe('owner')
  })

  it('areviewRowId follows the scorecard id pipeline-tc:areview:<profile>:<reviewDate>:<job>:<tcId>', () => {
    expect(areviewRowId(a2)).toBe('pipeline-tc:areview:reporteditor:2026-11-12:Menubar:TC85654')
  })
})

describe('openCallsFrom: earlier, unsettled, at most 30 days old, any origin (pure)', () => {
  const asOf = '2026-11-19'
  it('keeps unsettled areview and Grok calls inside the window, sorted by id', () => {
    const old = areview('reporteditor:2026-10-19', '2026-10-19')
    const inside = areview('reporteditor:2026-10-20', '2026-10-20')
    const known = areview('reporteditor:2026-11-15', '2026-11-15', { class: 'KNOWN' })
    const settled = areview('reporteditor:2026-11-16', '2026-11-16')
    const g = grokCallOf(row())
    const out = openCallsFrom({
      areview: [old, inside, known, settled], grok: [g],
      outcomes: [clearance(settled.id, 'test-changed-only')], corrections: [], asOf,
    })
    expect(out.map((c) => c.id)).toEqual([g.id, inside.id].toSorted())
  })

  it('never keeps a call dated after asOf', () => {
    expect(openCallsFrom({ areview: [areview('reporteditor:2026-11-20', '2026-11-20')], grok: [], outcomes: [], corrections: [], asOf })).toEqual([])
  })
})
