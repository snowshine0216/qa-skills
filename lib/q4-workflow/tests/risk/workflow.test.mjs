import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { recordConcern, recordProgress, projectRisk } from '../../risk/workflow.mjs'
import { setup, request, progress, concern, accept, recordedAt, eventAt } from './fixtures.mjs'
it('uses the reviewed source event clock: exactly fourteen calendar days is not stalled', async () => {
  const { root, store } = setup()
  try {
    const p = await recordProgress(request('progress-9', progress()), { store })
    expect(p.exitCode).toBe(0)
    expect((await accept(p, store)).review.state).toBe('accepted')
    const c = await recordConcern(request('concern-9', concern()), { store })
    expect((await accept(c, store)).review.state).toBe('accepted')
    const result = await projectRisk('concern-9', { store, now: recordedAt })
    expect(result.aging).toEqual({ state: 'known', origin: eventAt, originKind: 'substantive-progress', elapsedDays: 14, stalled: false })
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('keeps pending review and partial history unknown instead of resetting or claiming all clear', async () => {
  const { root, store } = setup()
  try {
    await recordProgress(request('progress-9', progress()), { store })
    const c = await recordConcern(request('concern-9', concern()), { store })
    await accept(c, store)
    const pending = await projectRisk('concern-9', { store, now: recordedAt })
    expect(pending.aging.state).toBe('unknown')
    expect(pending.reviewRequested).toBe(true)
    const facts = concern(recordedAt, { coverage: { ...concern().coverage, status: 'partial', omissions: ['Earlier history'] } })
    const changed = await recordConcern(request('concern-9', facts, { expectedRevision: (await store.read('concern-9')).revisionId,
      sourceKey: 'fixture:partial', source: request('concern-9', facts).source }), { store })
    await accept(changed, store)
    expect((await projectRisk('concern-9', { store, now: recordedAt })).aging.state).toBe('unknown')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('returns a verified save and separate recording, review and actual event clocks', async () => {
  const { root, store } = setup()
  try {
    const saved = await recordProgress(request('progress-9', progress()), { store })
    expect(saved.apiVersion).toBe('q4-workflow/v1')
    expect(saved.save.verified).toBe(true)
    expect(saved.status).toBe('saved')
    await accept(saved, store, { reviewedAt: '2026-10-15T11:00:00+08:00' })
    const read = await import('../../risk/workflow.mjs').then(api => api.readRiskEvidence('progress-9', { store }))
    expect(read.snapshot.facts.actualAt).toBe(eventAt)
    expect(read.recordedAt).toBe(recordedAt)
    expect(read.review.reviewedAt).toBe('2026-10-15T11:00:00+08:00')
    expect(read.actor).toBe('fixture-steward')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
