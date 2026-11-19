// Clearance lane rows (SPEC-scorecard-areview §2, T20): every clearance Outcome in outcomes.jsonl
// becomes one `clearance` row keyed by the scorecard row id of the call it names: a Grok call by
// its ledger row id (value.call, settles null), an areview call by its caseId (→ the areview row id
// the reader builds). The metrics join these rows to the calls; nothing is settled here. Pure.
import { describe, expect, it } from 'vitest'
import { clearanceRows } from '../../../lib/readers/areview/clearances.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { CASE, RUN, clearance } from './fixtureRoot.mjs'

const READ_AT = '2026-11-23T00:00:00Z'
const FILE = 'output/automation-review/registry/outcomes.jsonl'
const GROK_ID = 'pipeline-tc:2026-11-18:LibraryHomePage_WDIO:TC99187_04'
const grokClearance = (attribution = 'test-changed-only') => ({
  ...clearance(CASE.prod, attribution), settles: null,
  value: { ...clearance(CASE.prod, attribution).value, call: GROK_ID, callClass: 'POSSIBLE PROD', failRun: 'grok:2026-11-18' },
})
const lines = (...values) => values.map((value, i) => ({ n: i + 1, value }))

describe('clearanceRows', () => {
  it('an areview call: the row names the areview row id of the caseId, with the event facts and its line ref', () => {
    const { rows, warnings } = clearanceRows(lines(clearance(CASE.prod)), FILE, READ_AT)
    expect(warnings).toEqual([])
    expect(rows).toEqual([{
      id: 'clearance:pipeline-tc%3Aareview%3Aafternoon%3A2026-11-20%3ALibraryHomePage_WDIO%3ATC99187_04',
      lane: 'clearance', date: '2026-11-22', project: null, view: null, job: 'LibraryHomePage_WDIO', model: null,
      facts: {
        callRowId: 'pipeline-tc:areview:afternoon:2026-11-20:LibraryHomePage_WDIO:TC99187_04', call: CASE.prod, callOrigin: 'areview',
        caseKey: CASE.prod.slice(RUN.length + 1), tc: 'TC99187_04', callClass: 'POSSIBLE PROD', attribution: 'test-changed-only',
        failRun: RUN, passRun: 'afternoon:2026-11-22', failBuild: null, passBuild: null,
        failCommit: '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e', passCommit: '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e',
        specChanged: ['tests/wdio/specs/a.spec.js'], productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' },
        observedAt: '2026-11-22T05:00:00Z',
      },
      source: { kind: 'areview-outcome', ref: `${FILE}#L1`, hash: null, readAt: READ_AT },
    }])
    expect(validateRow(rows[0])).toEqual({ ok: true, errors: [] })
  })

  it('a Grok call: the ledger row id in value.call is the call row id as is', () => {
    const { rows } = clearanceRows(lines(grokClearance()), FILE, READ_AT)
    expect(rows[0]).toMatchObject({ id: `clearance:${GROK_ID.replaceAll(':', '%3A')}`, facts: { callRowId: GROK_ID, call: GROK_ID, callOrigin: 'grok', failRun: 'grok:2026-11-18' } })
  })

  it('the row date is the review date of the run that saw the pass', () => {
    const late = { ...clearance(CASE.prod), value: { ...clearance(CASE.prod).value, passRun: 'afternoon:2026-11-25-2' } }
    expect(clearanceRows(lines(late), FILE, READ_AT).rows[0].date).toBe('2026-11-25')
  })

  it('every attribution is kept (settling is decided by the metrics), and other events are not clearance rows', () => {
    const hand = { ...clearance(CASE.script), event: 'hand-verdict', value: { verdict: 'PASS', when: '2026-11-21' } }
    const { rows } = clearanceRows(lines(clearance(CASE.prod, 'both'), hand, { ...clearance(CASE.script, null), value: { ...clearance(CASE.script).value, attribution: null, specChanged: null } }), FILE, READ_AT)
    expect(rows.map((r) => [r.facts.tc, r.facts.attribution, r.source.ref])).toEqual([['TC99187_04', 'both', `${FILE}#L1`], ['BCIN-152_01', null, `${FILE}#L3`]])
  })

  it('a call that is neither a caseId nor a pipeline-tc row id is a warning, not a row', () => {
    const odd = { ...grokClearance(), value: { ...grokClearance().value, call: 'something-else' } }
    expect(clearanceRows(lines(odd), FILE, READ_AT)).toEqual({ rows: [], warnings: [{ ref: `${FILE}#L1`, reason: 'CLEARANCE_WITHOUT_CALL', detail: 'something-else' }] })
  })

  it('two events on one call (the writer keeps one per call): the later observation wins', () => {
    const first = clearance(CASE.prod, 'neither')
    const second = { ...clearance(CASE.prod), observedAt: '2026-11-23T05:00:00Z' }
    const { rows } = clearanceRows(lines(second, first), FILE, READ_AT)
    expect(rows).toHaveLength(1)
    expect(rows[0].facts).toMatchObject({ attribution: 'test-changed-only', observedAt: '2026-11-23T05:00:00Z' })
  })
})

// T22b: an IMAGE call's clearance carries value.baseline (SPEC-outcomes "Baseline updated"); the row keeps it
// as is, and rows of events without it stay unchanged.
describe('clearanceRows: value.baseline (T22b)', () => {
  it('kept on the row when the event has it, absent otherwise', () => {
    const baseline = { updated: true, shots: [{ key: 'k', failTestId: 5, baselineTestId: 9, baselineUpdatedAt: '2026-11-21T01:00:00Z' }] }
    const image = { ...clearance(CASE.prod), value: { ...clearance(CASE.prod).value, callClass: 'IMAGE', baseline } }
    const [row] = clearanceRows(lines(image), FILE, READ_AT).rows
    expect(row.facts.baseline).toEqual(baseline)
    expect(validateRow(row).ok).toBe(true)
    expect(clearanceRows(lines(clearance(CASE.prod)), FILE, READ_AT).rows[0].facts).not.toHaveProperty('baseline')
  })
})
