import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { installation } from './fixtures/installation.mjs'
import { analyticChain, declareSeries } from './fixtures/analytic-chain.mjs'
import { reportChain } from './fixtures/report-chain.mjs'
import { retain } from './fixtures/retain.mjs'

async function sourceVariant(f, created) {
  const path = 'lib/q4-workflow/tests/customer-cohorts/fixtures/history.mjs'
  const history = await f.module(path), original = history.issue()
  const issue = { ...original, created, history: { ...original.history,
    initial: { ...original.history.initial, at: created } } }
  const payload = history.snapshot([issue])
  return { ...f, module: name => name === path ? Promise.resolve({ ...history,
    snapshot: () => structuredClone(payload) }) : f.module(name) }
}
async function actualLegacy(f, issue) {
  const { deriveTiming } = await f.module('lib/q4-workflow/customer-cohorts/clocks/completion/timing.mjs')
  const changes = issue.history.pages[0].events.map(event => ({ created: event.at,
    items: [{ field: 'status', fromString: event.changes.statusId === 'done' ? 'Open' : 'Done',
      toString: event.changes.statusId === 'done' ? 'Done' : 'Open' }] }))
  return deriveTiming({ key: issue.key, created: issue.created, statusCategory: 'done',
    changelog: changes, snapshotAt: '2026-10-16T16:00:00+08:00' })
}
//16public20s children +5s headroom for each independent baseline/variant installed copy.
test.each([
  ['baseline', '2026-07-01T00:00:00+08:00', 31, 62],
  ['one-day creation variant', '2026-07-02T00:00:00+08:00', 30, 61],
])('%s report declarations and adopted documents use actual independent legacy and Fixed facts', async (name, created, days, proxy) => {
  const original = installation(), f = await sourceVariant(original, created)
  try {
    const analytic = await analyticChain(f), legacy = await actualLegacy(f, analytic.payload.issues[0])
    expect(legacy).toMatchObject({ durationDays: days, durationStatus: 'measured',
      firstCompletionAt: '2026-08-01T00:00:00+08:00', latestCompletionAt: '2026-09-01T00:00:00+08:00' })
    const q = analytic.result.projection.quarters.Q3
    expect(q).toMatchObject({ eligible: 1, fixed: 1, sample: 1, median: proxy, p75: proxy,
      cutoff: '2026-10-16T16:00:00+08:00', maturity: 'provisional' })
    expect(q.issues[0].clock.at).toBe('2026-09-01T00:00:00+08:00')
    expect(analytic.legacy.timings[0]).toEqual(legacy)
    expect(analytic.legacy.summary).toMatchObject({ nDone: 1, nLeadTimeMeasured: 1, medianDays: days, p75Days: days })
    const inventory = await declareSeries(f, analytic)
    const goal = inventory.payload.goals[0]
    expect(goal.records[0].metadata.legacyFirstDoneDays).toBe(legacy.durationDays)
    expect(goal.records[0].metadata.analyticSeries).toEqual(analytic.result.projection)
    expect(goal.records[0].metadata.legacy).toEqual(analytic.legacy)
    expect(goal.metrics[0]).toMatchObject({ numerator: { value: q.fixed }, denominator: { value: q.eligible },
      sample: { value: q.sample }, cutoff: q.cutoff })
    const reports = []
    for (const kind of ['weekly', 'monthly']) {
      const report = await reportChain(f, inventory, analytic, kind); reports.push(report)
      for (const document of [kind, 'detail']) {
        const bytes = readFileSync(report.read.artifacts[document], 'utf8')
        expect(bytes).toBe(report.authored[document].markdown)
        expect(bytes).toContain(`legacy first-Done Fix lead time:${days} days`)
        expect(bytes).toContain(`Jira Fixed closure time (customer-resolution proxy): ${proxy} days`)
        expect(bytes).toContain(analytic.producerRef.digest)
        expect(bytes).toContain(`Q3 known eligible:${q.eligible}`)
        expect(bytes).toContain(`Q3 Fixed:${q.fixed}`)
        expect(bytes).toContain(`Q3 valid sample:${q.sample}`)
        expect(bytes).toContain(`Q3 median/p75:${q.median}/${q.p75}`)
        expect(bytes).toContain(`Q3 cutoff:${q.cutoff}`)
        expect(bytes).toContain('Q3 known Fixed entry timestamps:[{"jiraKey":"BCIN-1","at":"2026-09-01T00:00:00+08:00"}]')
      }
    }
    retain('source-scalars-'+created.slice(8,10), f, { analytic, legacy, inventory, reports })
  } finally { original.cleanup() }
}, 325000)
//12public20s children +5s headroom; empty and partial-source values retain their owning counters.
test.each(['empty', 'partial'])('installed %s source keeps no-events/unknown clocks distinct from observed zero', async mode => {
  const f = installation()
  try {
    const path = 'lib/q4-workflow/tests/customer-cohorts/fixtures/history.mjs', history = await f.module(path)
    const payload = history.snapshot(mode === 'empty' ? [] : [{ ...history.issue(),
      history: { ...history.issue().history, status: 'partial' } }])
    const variant = { ...f, module: name => name === path ? Promise.resolve({ ...history,
      snapshot: () => structuredClone(payload) }) : f.module(name) }
    const analytic = await analyticChain(variant), q = analytic.result.projection.quarters.Q3
    expect(q).toMatchObject({ eligible: mode === 'empty' ? 0 : 1, fixed: 0, sample: 0, median: null, p75: null })
    expect(q.unknownMembership).toBe(0)
    expect(q.unknownState).toBe(mode === 'empty' ? 0 : 1)
    if (mode === 'partial') expect(q.issues[0].clock).toMatchObject({ state: 'missing', cutoffState: 'unknown' })
    expect(analytic.legacy.summary.medianDays).toBe(mode === 'empty' ? null : 31)
    if (mode === 'partial') expect(analytic.legacy.timings[0].historyComplete).toBe(true)
    const inventory = await declareSeries(variant, analytic)
    expect(inventory.payload.goals[0].metrics[0].declaredRatio.state).toBe('unknown')
    const report = await reportChain(variant, inventory, analytic, 'weekly')
    expect(report.authored.weekly.markdown).toContain('Jira Fixed closure time (customer-resolution proxy): null days')
    expect(report.authored.weekly.markdown).toContain(`Q3 unknown membership/state:${q.unknownMembership}/${q.unknownState}`)
    expect(report.authored.weekly.markdown).not.toContain('Jira Fixed closure time (customer-resolution proxy): 0 days')
    expect(report.read.snapshot.projection.coverage.fullCoveragePermitted).toBe(false)
    retain('source-scalars-'+mode, f, { analytic, inventory, report })
  } finally { f.cleanup() }
}, 245000)
