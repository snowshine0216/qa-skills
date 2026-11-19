// Person-recorded hand verdicts (`run.sh outcome add … --event hand-verdict`, source.kind 'person')
// → the areview rows they settle, and how they combine with the executor's hand files (T21 step 0).
// Pure: real values, no mocks.
import { describe, expect, it } from 'vitest'
import { combineHands, personHands } from '../../../lib/readers/areview/personHands.mjs'

const REF = 'output/automation-review/registry/outcomes.jsonl'
const RUN = 'afternoon:2026-11-20'
const KEY = 'wdio-jenkins:LibraryHomePage_WDIO:TC99187_04'
const ROW = 'pipeline-tc:areview:afternoon:2026-11-20:LibraryHomePage_WDIO:TC99187_04'
const LATER_ROW = 'pipeline-tc:areview:afternoon:2026-11-22:LibraryHomePage_WDIO:TC99187_04'
const CALLS = [
  { rowId: ROW, caseKey: KEY, reviewDate: '2026-11-20' },
  { rowId: LATER_ROW, caseKey: KEY, reviewDate: '2026-11-22' },
]

const event = (over = {}, value = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: KEY, settles: `${RUN}:${KEY}`, event: 'hand-verdict',
  value: { verdict: 'FAIL PRODUCT', when: '2026-11-21', ...value },
  observedAt: '2026-11-21T09:00:00Z', source: { kind: 'person', ref: 'outcome add' }, ...over,
})
const lines = (...values) => values.map((value, i) => ({ n: i + 1, value }))

describe('personHands: person-recorded hand-verdict outcomes → row hand records', () => {
  it('a named call: one own record on its row, ref = the outcomes line', () => {
    const out = personHands(lines(event({}, { jira: 'BCIN-9999' })), REF, CALLS)
    expect(out.warnings).toEqual([])
    expect(out.index.get(ROW)).toEqual({
      record: { caseId: `${RUN}:${KEY}`, verdict: 'FAIL PRODUCT', class: null, when: '2026-11-21', jira: 'BCIN-9999', siblings: [] },
      inherited: false, ref: `${REF}#L1`, n: 1, by: 'person', runId: null,
    })
  })

  it('hand-check events are not read: hand files are the executor\'s source (no double count)', () => {
    const out = personHands(lines(event({ source: { kind: 'hand-check', ref: `${RUN} hand/x.json` } })), REF, CALLS)
    expect(out.index.size).toBe(0)
  })

  it('other events are not hand verdicts', () => {
    expect(personHands(lines(event({ event: 'known-promoted' }, { ref: 'K-0001' })), REF, CALLS).index.size).toBe(0)
  })

  it('settles null: the TC\'s latest call reviewed on or before the verdict date (as openCalls attaches it)', () => {
    expect([...personHands(lines(event({ settles: null }, { when: '2026-11-21' })), REF, CALLS).index.keys()]).toEqual([ROW])
    expect([...personHands(lines(event({ settles: null }, { when: '2026-11-23' })), REF, CALLS).index.keys()]).toEqual([LATER_ROW])
    expect([...personHands(lines(event({ settles: null }, { when: '2026-11-22' })), REF, CALLS).index.keys()]).toEqual([LATER_ROW])
  })

  it('settles null without value.when: the observedAt day', () => {
    const out = personHands(lines(event({ settles: null, observedAt: '2026-11-22T01:00:00Z' }, { when: undefined })), REF, CALLS)
    expect([...out.index.keys()]).toEqual([LATER_ROW])
    expect(out.index.get(LATER_ROW).record.when).toBe('2026-11-22')
  })

  it('a verdict naming no row (or before every call) is a HAND_WITHOUT_CALL warning, never a guess', () => {
    const named = personHands(lines(event({ settles: 'afternoon:2026-11-25:wdio-jenkins:X:TC1_01' })), REF, CALLS)
    const early = personHands(lines(event({ settles: null }, { when: '2026-11-19' })), REF, CALLS)
    expect(named.index.size).toBe(0)
    expect(named.warnings).toEqual([{ ref: `${REF}#L1`, reason: 'HAND_WITHOUT_CALL', detail: 'afternoon:2026-11-25:wdio-jenkins:X:TC1_01' }])
    expect(early.warnings).toEqual([{ ref: `${REF}#L1`, reason: 'HAND_WITHOUT_CALL', detail: KEY }])
  })

  it('two on one row: the later when wins, then the later line', () => {
    const later = personHands(lines(event({}, { verdict: 'PASS', when: '2026-11-23' }), event({}, { verdict: 'FAIL SCRIPT', when: '2026-11-22' })), REF, CALLS)
    expect(later.index.get(ROW).record.verdict).toBe('PASS')
    const sameDay = personHands(lines(event({}, { verdict: 'PASS' }), event({}, { verdict: 'FAIL SCRIPT' })), REF, CALLS)
    expect(sameDay.index.get(ROW)).toMatchObject({ record: { verdict: 'FAIL SCRIPT' }, n: 2 })
  })
})

describe('combineHands: the settling record and the executor record per row', () => {
  const file = (verdict, when, inherited = false) => ({
    record: { caseId: `${RUN}:${KEY}`, verdict, class: null, when, jira: null, siblings: [] },
    inherited, ref: 'output/automation-review/afternoon/2026-11-20/hand/x.json', by: 'hand-check', runId: RUN,
  })
  const person = (verdict, when) => personHands(lines(event({}, { verdict, when })), REF, CALLS).index

  it('executor only: it settles and is the executor record', () => {
    const out = combineHands(new Map([[ROW, file('PASS', '2026-11-21')]]), new Map())
    expect(out.get(ROW)).toEqual({ settling: file('PASS', '2026-11-21'), executor: file('PASS', '2026-11-21') })
  })

  it('person only: it settles; there is no executor record', () => {
    const out = combineHands(new Map(), person('PASS', '2026-11-21'))
    expect(out.get(ROW)).toMatchObject({ settling: { by: 'person' }, executor: null })
  })

  it('an own person verdict beats an inherited executor verdict, whatever the dates', () => {
    const out = combineHands(new Map([[ROW, file('FAIL PRODUCT', '2026-11-25', true)]]), person('PASS', '2026-11-21'))
    expect(out.get(ROW).settling.by).toBe('person')
    expect(out.get(ROW).executor.inherited).toBe(true)
  })

  it('own against own: the later when wins; on the same day the person record wins', () => {
    expect(combineHands(new Map([[ROW, file('INCONCLUSIVE (no output)', '2026-11-22')]]), person('PASS', '2026-11-21')).get(ROW).settling.by).toBe('hand-check')
    expect(combineHands(new Map([[ROW, file('INCONCLUSIVE (no output)', '2026-11-21')]]), person('PASS', '2026-11-22')).get(ROW).settling.by).toBe('person')
    expect(combineHands(new Map([[ROW, file('INCONCLUSIVE (no output)', '2026-11-21')]]), person('PASS', '2026-11-21')).get(ROW).settling.by).toBe('person')
  })
})
