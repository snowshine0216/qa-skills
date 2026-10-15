import { analyticChain, declareSeries } from './analytic-chain.mjs'
import { prepareSeries } from './adoption.mjs'

export async function sourceVariant(f, mode) {
  const path = 'lib/q4-workflow/tests/customer-cohorts/fixtures/history.mjs'
  const history = await f.module(path), issue = history.issue()
  const { pages: _pages, ...withoutPages } = issue.history
  const created = mode === 'one-day' ? '2026-07-02T00:00:00+08:00' : issue.created
  const changed = { ...issue, created, history: { ...(mode === 'missing' ? withoutPages : issue.history),
    initial: { ...issue.history.initial, at: created }, ...(mode === 'partial' ? { status: 'partial' } : {}),
    ...(mode === 'unresolved' ? { pages: issue.history.pages.map(page => ({ ...page, events: page.events.map(event =>
      event.id === 'done-2' ? { ...event, changes: { statusId: 'open', resolution: null } } : event) })) } : {}) } }
  const payload = history.snapshot(mode === 'empty' ? [] : [changed])
  return { ...f, module: name => name === path ? Promise.resolve({ ...history,
    snapshot: () => structuredClone(payload) }) : f.module(name) }
}
export async function declaredVariant(f, mode) {
  const analytic = await analyticChain(f), result = analytic.result, q3 = result.projection.quarters.Q3
  const projection = { ...result.projection, quarters: { ...result.projection.quarters, Q3: { ...q3,
    ...(mode === 'forged metadata' ? { median: 31, p75: 31, cutoff: '2026-10-18T16:00:00+08:00' } : {}),
    ...(mode === 'typed counts' ? { eligible: 2 } : {}) } } }
  const declared = { ...analytic, result: { ...result, projection,
    ...(mode === 'source version' ? { resultRevisionId: 'revision-forged' } : {}),
    ...(mode === 'metric review' ? { review: { ...result.review, digest: 'f'.repeat(64) } } : {}) } }
  const inventory = await declareSeries(f, declared)
  return prepareSeries(f, analytic, inventory)
}
