// SPEC-data-accuracy §4.2 (decision 1): Won't Fix wins over a confirmed escape in escape.recall,
// while the leaked count and the step split keep it, tagged not counted. §4.4: "corrected" means
// the owner's answer changed the outcome. Pure.
import { describe, expect, it } from 'vitest'
import { ESCAPE_METRICS, countedEscape, escapesByStep, escapesByStepWeekly } from '../../lib/metrics/escape.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { allSources, defect } from './fixtures.mjs'

const ctx = { sources: allSources('jira', 'qa-test-run'), asOf: '2026-11-18', includeUnits: true }
const recall = (rows) => ESCAPE_METRICS['escape.recall'](rows, ctx)
const esc = (key, escapeState, facts = {}, extra = {}) =>
  defect(key, { labels: [], resolution: 'Done', escapeState, escapeFeature: 'BCIN-100', ...facts }, extra)
const answer = (key, field, to) =>
  ({ id: `c-${key}-${field}`, rowId: `defect:${key}`, field, from: null, to, reason: 'owner', actor: 'owner', at: '2026-11-18T00:00:00.000Z' })

const WONT_FIX = esc('BCIN-10464', 'confirmed', { missedAt: 'run', resolution: "Won't Fix" })
const UNCONFIRMED = esc('BCIN-2', 'confirmed', { missedAt: 'plan', resolution: "Won't Fix", mergedPrs: 1 })
const REAL = esc('BCIN-3', 'confirmed', { missedAt: 'plan' })

describe('escape.recall checks genuineness for confirmed escapes', () => {
  it('not real → left out; unconfirmed → pending; real → a miss', () => {
    const result = recall([WONT_FIX, UNCONFIRMED, REAL])
    expect(result).toMatchObject({ k: 0, n: 1, pending: 1 })
    expect(result.units.map((u) => [u.rowId, u.hit])).toEqual([['defect:BCIN-2', null], ['defect:BCIN-3', false]])
  })
  it('archived without evidence is not real and leaves recall', () => {
    expect(recall([esc('BCIN-4', 'confirmed', { archived: true })])).toMatchObject({ n: 0, pending: 0, unitCount: 0 })
  })
  it("the owner's real verdict brings a Won't Fix escape back as a miss", () => {
    expect(recall([{ ...WONT_FIX, verdictOverride: 'real' }])).toMatchObject({ k: 0, n: 1 })
  })
})

describe('the leaked count and step split still list it', () => {
  it('escapesByStep and escapesByStepWeekly count the Won\'t Fix escape', () => {
    expect(escapesByStep([WONT_FIX, REAL])).toMatchObject({ run: 1, plan: 1 })
    expect(escapesByStepWeekly([WONT_FIX])[0].counts.run).toBe(1)
  })
  it('countedEscape is false only for a confirmed escape that is not real', () => {
    expect(countedEscape(WONT_FIX)).toBe(false)
    expect(countedEscape(UNCONFIRMED)).toBe(true)
    expect(countedEscape(REAL)).toBe(true)
    expect(countedEscape({ ...WONT_FIX, verdictOverride: 'real' })).toBe(true)
    expect(countedEscape(esc('BCIN-5', 'ai-found', { resolution: "Won't Fix" }))).toBe(true)
  })
})

describe('escape.recall corrected = the answer changed the outcome', () => {
  it("marking a Won't Fix confirmed escape real is corrected (left out → miss)", () => {
    const rows = applyCorrections([WONT_FIX], [answer('BCIN-10464', 'verdict', 'real')])
    expect(recall(rows)).toMatchObject({ k: 0, n: 1, corrected: 1 })
  })
  it('a step answer on a confirmed escape changes nothing in escape.recall', () => {
    const rows = applyCorrections([REAL], [answer('BCIN-3', 'facts.missedAt', 'run')])
    expect(recall(rows)).toMatchObject({ k: 0, n: 1, corrected: 0 })
  })
  it('confirming a candidate is corrected (pending → miss)', () => {
    const rows = applyCorrections([esc('BCIN-6', 'candidate')], [answer('BCIN-6', 'facts.escapeState', 'confirmed')])
    expect(recall(rows)).toMatchObject({ k: 0, n: 1, corrected: 1 })
  })
  it('an old rejected answer overridden by the ai-discovered label is not corrected', () => {
    const settled = esc('BCIN-7', 'ai-found', { escapeSettledState: 'ai-found', labels: ['ai-discovered'] })
    const rows = applyCorrections([settled], [answer('BCIN-7', 'facts.escapeState', 'rejected')])
    expect(recall(rows)).toMatchObject({ k: 1, n: 1, corrected: 0 })
  })
})
