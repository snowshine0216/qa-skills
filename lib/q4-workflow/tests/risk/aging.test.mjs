import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { reviewedScenario, concern, progress, eventAt } from './fixtures.mjs'
const later = '2026-10-15T10:00:01+08:00'
it.each(['routine-comment', 'invocation', 'promise', 'built', 'no-change', 'defer'])('%s on day thirteen leaves the >14 day clock intact', async classification => {
  const state = await reviewedScenario(operations, { now: later, events: [progress(), progress({ classification,
    actualAt: '2026-10-14T10:00:00+08:00', description: 'Routine update without advance' })] })
  try {
    const result = await operations.projectRisk('concern-9', { store: state.store, now: later })
    expect(result.aging.origin).toBe(eventAt)
    expect(result.aging.stalled).toBe(true)
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
it.each(['failed', 'partial', 'denied', 'unavailable', 'not-read', 'unknown'])('%s history cannot establish a stall or all clear', async status => {
  const facts = concern(later, { coverage: { ...concern(later).coverage, status } })
  const state = await reviewedScenario(operations, { now: later, facts })
  try {
    expect((await operations.projectRisk('concern-9', { store: state.store, now: later })).aging.state).toBe('unknown')
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
it.each([
  ['stale', { through: '2026-10-14T10:00:00+08:00' }],
  ['missing scope', { jiraKeys: ['OTHER-9'] }], ['partial origin', { from: '2026-10-02T10:00:00+08:00' }],
  ['missing inventory', { progressIds: ['missing-event'] }], ['omissions', { omissions: ['History page missing'] }],
  ['unqualified complete flag', { completeHistory: false }]
])('%s complete label is still unknown', async (_, changes) => {
  const facts = concern(later, { coverage: { ...concern(later).coverage, ...changes } })
  const state = await reviewedScenario(operations, { now: later, facts })
  try {
    expect((await operations.projectRisk('concern-9', { store: state.store, now: later })).aging.state).toBe('unknown')
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
it('uses Jira creation only with reviewed complete evidence establishing no advance', async () => {
  const facts = concern(later, { coverage: { ...concern(later).coverage, progressIds: [], noAdvanceEstablished: true } })
  const state = await reviewedScenario(operations, { now: later, facts, events: [] })
  try {
    const result = await operations.projectRisk('concern-9', { store: state.store, now: later })
    expect(result.aging.origin).toBe('2026-09-30T10:00:00+08:00')
    expect(result.aging.originKind).toBe('jira-creation')
    expect(result.aging.stalled).toBe(true)
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
