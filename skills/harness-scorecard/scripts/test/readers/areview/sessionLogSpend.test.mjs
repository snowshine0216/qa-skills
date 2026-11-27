// End to end with the T8 scheduled-session fixtures (SPEC-verify-areview-cost §4.4, §4.8): a session D
// whose case is unknown lies on the review run folder. Its run gets its own key (`#fix`), its cost lands
// in the Automation fix function's Spend once, and never in Automation review's. Pure.
// Both functions now read task metrics (SPEC D6, T11), so these session rows pay neither.
import { describe, expect, it } from 'vitest'
import { settle } from '../../../lib/collector/settle/index.mjs'
import { FUNCTIONS, runSkillsOf } from '../../../lib/metrics/functions.mjs'
import { totalMetricFor } from '../../../lib/metrics/totals.mjs'
import { applySessionLogs } from '../../../lib/readers/areview/sessionLogRows.mjs'
import { joinSessionLogs, placeSession } from '../../../lib/readers/areview/sessionLogs.mjs'
import { costSteps } from '../../../lib/ui/costSteps.mjs'
import { logName, scheduleLine, sessionJson } from './sessionLogFixtures.mjs'

const READ_AT = '2026-11-22T02:00:00.000Z'
const RUN = 'automation-review/afternoon/2026-11-19'
const T = { A: '2026-11-19T09:57:53Z', D: '2026-11-19T10:40:00Z' }
const END = { A: '2026-11-19T10:01:35Z', D: '2026-11-19T10:55:00Z' }
const ctx = { sources: new Map([['usage', { status: 'ok' }], ['taskmetrics', { status: 'ok' }]]) }
const fn = (id) => FUNCTIONS.find((f) => f.id === id)
const spend = (id, rows) => totalMetricFor('cost.total', fn(id))(rows, ctx)

// A stamped analyze session A (reported $3) and an unstamped session D with no fix-session.json.
const stampedA = {
  id: 'session-usage:claude:sa', lane: 'session-usage', date: '2026-11-19', project: null, view: null, job: null, model: 'claude-opus-5-5',
  facts: {
    runtime: 'claude', sessionId: 'sa', runs: [{ skill: 'automation-review', runDir: RUN }], firstStartedAt: T.A, lastEndedAt: END.A, warnings: [],
    status: 'reported', costUsd: 3, costSource: 'reported', costSkipReason: null, tokens: { input: 1, output: 1, cacheRead: 1, cacheCreation: 1 }, activeMs: 1000, timeSkipReason: null,
  },
  source: { kind: 'usage-claude', ref: 'harness-scorecard/cache/usage/claude-sa.json', hash: null, readAt: READ_AT },
}
const files = [['A', 'sa', 3], ['D', 'sd', 0.5]].map(([letter, sessionId, cost]) => ({ name: logName(T[letter], letter), value: sessionJson({ sessionId, cost }) }))
const lines = ['A', 'D'].map((letter) => scheduleLine({ session: letter, startedAt: T[letter], endedAt: END[letter] }))
const sessions = joinSessionLogs({ files, scheduleLines: lines }).sessions.map((s) => placeSession(s, []))
const rows = settle({ rows: applySessionLogs({ rows: [stampedA], sessions, readAt: READ_AT }).rows, asOf: '2026-11-22' })

describe('a scheduled session D with no identifiable case', () => {
  it('its run is `<review run>#fix`, a key apart from the analyze run', () => {
    const runCost = rows.filter((r) => r.lane === 'run-cost')
    expect(runCost.map((r) => [r.facts.skill, r.facts.runKey])).toEqual([['automation-review-fix', `${RUN}#fix`]])
    const fixRuns = costSteps(rows, { skills: runSkillsOf(fn('automation-fix')) }).runs
    expect(fixRuns.map((r) => r.runKey)).toEqual([`${RUN}#fix`])
  })

  // T40: settle links units to task-metric records only; a session row gets no attribution and pays for no row.
  it('pays no fix episode: settle attributes it to nothing', () => {
    expect(rows.find((r) => r.id === 'session-usage:claude:sd').facts.attribution).toBeUndefined()
  })

  // SPEC D6: automation-review is adopted, so these stored session rows pay nothing; its spend is read from task metrics only.
  it('Automation review and Automation fix spend never read these sessions (adopted skill: task metrics only)', () => {
    expect(spend('automation-review', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
    expect(spend('automation-fix', rows)).toMatchObject({ state: 'unavailable' })
  })
})
