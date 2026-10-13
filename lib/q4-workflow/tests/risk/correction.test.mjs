import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { reviewedScenario, request, source, progress, concern, accept } from './fixtures.mjs'
const now = '2026-10-16T10:00:00+08:00'
const later = '2026-10-16T11:00:00+08:00'
it('appends a sourced event-time correction, requires new review and preserves the historical clock', async () => {
  const state = await reviewedScenario(operations, { now, events: [progress({ actualAt: '2026-10-02T10:00:00+08:00' })] })
  try {
    const current = await operations.readRiskEvidence('progress-9', { store: state.store })
    const facts = progress({ actualAt: '2026-10-01T10:00:00+08:00' })
    const correction = await operations.correctRiskEvidence({ id: 'progress-9', expectedRevision: current.headRevisionId,
      revisionId: current.resultRevisionId, digest: current.digest, sourceKey: 'correction:progress9', actor: 'steward',
      recordedAt: later, actualAt: later, source: 'Verified original history snapshot', reason: 'Corrected original event instant',
      changes: { facts, source: source(facts, later) } }, { store: state.store })
    expect(correction.exitCode).toBe(0)
    expect(correction.review.state).toBe('pending')
    expect((await operations.projectRisk('concern-9', { store: state.store, now })).aging.state).toBe('unknown')
    await operations.reviewRiskEvidence({ id: 'progress-9', expectedRevision: correction.headRevisionId,
      revisionId: correction.resultRevisionId, digest: correction.digest, sourceKey: 'review:corrected',
      reviewer: 'steward', reviewedAt: later, action: 'accept' }, { store: state.store })
    const priorConcern = await state.store.read('concern-9')
    const cf = concern(later)
    const updated = await operations.recordConcern(request('concern-9', cf, { recordedAt: later, source: source(cf, later),
      sourceKey: 'coverage:later', expectedRevision: priorConcern.revisionId }), { store: state.store })
    await accept(updated, state.store, { reviewedAt: later })
    expect((await operations.projectRisk('concern-9', { store: state.store, now: later })).aging.stalled).toBe(true)
    const historical = await operations.projectRisk('concern-9', { store: state.store, now, cutoff: now })
    expect(historical.aging.elapsedDays).toBe(14)
    expect(historical.historical).toBe(true)
    const lineage = await operations.readRiskEvidence('progress-9', { store: state.store })
    expect(lineage.reviewHistory.filter(item => item.staleForCurrent)).toHaveLength(1)
    expect(lineage.snapshot.correction.actualAt).toBe(later)
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
