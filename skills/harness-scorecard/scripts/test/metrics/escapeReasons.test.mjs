// Every escape.recall unit carries a reason, and escape recall lists what it leaves out
// (SPEC-data-accuracy §4.5). Pure.
import { describe, expect, it } from 'vitest'
import { ESCAPE_METRICS } from '../../lib/metrics/escape.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { allSources, defect } from './fixtures.mjs'

const ctx = { sources: allSources('jira', 'qa-test-run'), asOf: '2026-11-18', includeUnits: true }
const recall = (rows, c = ctx) => ESCAPE_METRICS['escape.recall'](rows, c)
const esc = (key, escapeState, facts = {}, extra = {}) =>
  defect(key, { labels: [], resolution: 'Done', escapeState, escapeFeature: 'BCIN-100', ...facts }, extra)
const answer = (key, field, to, reason = 'owner') =>
  ({ id: `c-${key}-${field}`, rowId: `defect:${key}`, field, from: null, to, reason, actor: 'owner', at: '2026-11-18T00:00:00.000Z' })
const reasonsOf = (list) => Object.fromEntries(list.map((u) => [u.rowId.slice('defect:'.length), u.reason]))

describe('escape.recall: each unit names why it counts', () => {
  const rows = [
    esc('BCIN-1', 'ai-found', { labels: ['ai-discovered'], status: 'Done' }),
    esc('BCIN-2', 'ai-found', { labels: ['ai-discovered'], resolution: 'Will Not Fix', mergedPrs: 1 }),
    esc('BCIN-3', 'confirmed', { missedAt: 'plan' }),
    esc('BCIN-4', 'confirmed', { missedAt: 'run' }),
    esc('BCIN-5', 'confirmed', { missedAt: 'misclassified' }),
    esc('BCIN-6', 'confirmed', { missedAt: 'filing' }),
    esc('BCIN-7', 'confirmed', { missedAt: 'out-of-reach' }),
    esc('BCIN-8', 'confirmed'),
    esc('BCIN-9', 'confirmed', { missedAt: 'run', resolution: 'Will Not Fix', mergedPrs: 1 }),
    esc('BCIN-10', 'candidate'),
  ]
  it('plan, filing and out-of-reach escapes are misses here, each named by its step', () => {
    const result = recall(rows)
    expect(result).toMatchObject({ k: 1, n: 7, pending: 3 })
    const reasons = reasonsOf(result.units)
    expect(reasons['BCIN-1']).toEqual({ code: 'ai-found-real', text: 'ai-discovered label · real (Done)' })
    expect(reasons['BCIN-2'].code).toBe('ai-found-unconfirmed')
    expect(reasons['BCIN-3']).toEqual({ code: 'confirmed-at-plan', text: 'confirmed escape · missed at plan' })
    expect(reasons['BCIN-4']).toEqual({ code: 'confirmed-at-run', text: 'confirmed escape · missed at run' })
    expect(reasons['BCIN-5'].code).toBe('confirmed-misclassified')
    expect(reasons['BCIN-6'].code).toBe('confirmed-at-filing')
    expect(reasons['BCIN-7'].code).toBe('confirmed-out-of-reach')
    expect(reasons['BCIN-8']).toEqual({ code: 'confirmed-no-step', text: 'confirmed escape · no missed-at step given yet' })
    expect(reasons['BCIN-8'].text).not.toContain('waiting')
    expect(reasons['BCIN-9'].code).toBe('confirmed-unconfirmed')
    expect(reasons['BCIN-10']).toEqual({ code: 'candidate-unanswered', text: 'escape candidate · not answered yet' })
  })
  it('no left-out units when every escape counts', () => {
    expect(recall(rows).leftOut).toEqual([])
  })
})

describe('escape.recall: left out only when not real or rejected', () => {
  const rows = [
    esc('BCIN-10464', 'confirmed', { missedAt: 'run', resolution: 'Will Not Fix' }),
    esc('BCIN-11', 'confirmed', { missedAt: 'plan', archived: true }),
    esc('BCIN-12', 'ai-found', { labels: ['ai-discovered'], resolution: 'Will Not Fix' }),
    esc('BCIN-13', 'rejected'),
    esc('BCIN-1', 'ai-found'),
  ]
  it('lists them with why, and leaves k / n / pending alone', () => {
    const result = recall(rows)
    expect(result).toMatchObject({ k: 1, n: 1, pending: 0, unitCount: 1 })
    const reasons = reasonsOf(result.leftOut)
    expect(Object.keys(reasons)).toEqual(['BCIN-10464', 'BCIN-11', 'BCIN-12', 'BCIN-13'])
    expect(reasons['BCIN-10464']).toEqual({ code: 'left-out-wont-fix', text: 'confirmed escape, missed at run, but Will Not Fix · not counted' })
    expect(reasons['BCIN-11'].code).toBe('left-out-archived')
    expect(reasons['BCIN-12']).toEqual({ code: 'left-out-not-real', text: 'ai-discovered label but Will Not Fix · not counted' })
    expect(reasons['BCIN-13']).toEqual({ code: 'left-out-rejected', text: 'you answered: not an escape' })
  })
  it("a rejected answer's reason is quoted, and moving a candidate out is corrected", () => {
    const rows2 = applyCorrections([esc('BCIN-14', 'candidate')], [answer('BCIN-14', 'facts.escapeState', 'rejected', 'old behaviour')])
    expect(recall(rows2).leftOut.map((u) => [u.reason.text, u.corrected])).toEqual([['you answered: not an escape ("old behaviour")', true]])
  })
  it('without includeUnits there is no leftOut field', () => {
    expect(recall(rows, { ...ctx, includeUnits: false })).not.toHaveProperty('leftOut')
  })
})
