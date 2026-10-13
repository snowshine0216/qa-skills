import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { reviewedScenario, concern, progress, eventAt } from './fixtures.mjs'
const now = '2026-10-16T10:00:00+08:00'
it('requires substantive action on the specific blocker before resetting a blocked concern', async () => {
  const facts = concern(now, { blockerId: 'blocked-environment', coverage: { ...concern(now).coverage, progressIds: ['progress-9', 'progress-1'] } })
  const state = await reviewedScenario(operations, { now, facts, events: [progress({ blockerAction: {
    blockerId: 'blocked-environment', type: 'action', description: 'Obtained a reproducible environment failure for its owner' } }),
    progress({ actualAt: '2026-10-14T10:00:00+08:00', classification: 'engineering-action', concrete: true,
      owner: 'engineering', description: 'Unrelated module cleanup', blockerAction: { blockerId: 'other', type: 'action', description: 'Other work' } })] })
  try {
    const result = await operations.projectRisk('concern-9', { store: state.store, now })
    expect(result.aging.origin).toBe(eventAt)
    expect(result.aging.stalled).toBe(true)
    expect(result.triggers).toContain('stalled-progress')
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
it.each([
  ['finding', { reproducible: true }], ['workaround', { usable: true }],
  ['engineering-action', { concrete: true, owner: 'engineering' }],
  ['path-owner-decision', { material: true, owner: 'release-owner' }]
])('reviewed source-backed %s advances the clock', async (classification, attributes) => {
  const state = await reviewedScenario(operations, { now, events: [progress(), progress({ classification,
    actualAt: '2026-10-14T10:00:00+08:00', description: 'Concrete source-backed substantive change', ...attributes })] })
  try {
    const result = await operations.projectRisk('concern-9', { store: state.store, now })
    expect(result.aging.elapsedDays).toBe(2)
    expect(result.aging.stalled).toBe(false)
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
it.each([{ classification: 'finding', reproducible: false }, { classification: 'workaround', usable: false },
  { classification: 'engineering-action', concrete: false }, { classification: 'path-owner-decision', material: false },
  { actualAt: { state: 'unknown', reason: 'Historical instant unavailable' } },
  { classification: 'constructor', reproducible: false }, { classification: 'toString', reproducible: false },
  { classification: '__proto__', reproducible: false }])('retains unsupported substantive claims as unknown', async changes => {
  const state = await reviewedScenario(operations, { now, events: [progress(changes)] })
  try {
    expect((await operations.projectRisk('concern-9', { store: state.store, now })).aging.state).toBe('unknown')
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
