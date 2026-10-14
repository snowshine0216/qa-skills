import { test, expect } from 'vitest'
import { installation } from './fixtures/installation.mjs'
import { fcChain } from './fixtures/fc-chain.mjs'
import { riskChain } from './fixtures/risk-chain.mjs'
import { analyticChain, declareSeries } from './fixtures/analytic-chain.mjs'
import { reportChain } from './fixtures/report-chain.mjs'
import { resourcesChain } from './fixtures/resources-chain.mjs'
import { retain } from './fixtures/retain.mjs'

//Complete public walk:46node-dispatch20s maximum child bounds plus5s headroom.
test('one installed manual pilot links autosave review correction resume risk draft inventory analytic weekly monthly detail', async () => {
  const f = installation()
  try {
    const original = fcChain(f), resources = resourcesChain(f, original)
    const fc = { ...original, current: resources.read }, risk = await riskChain(f, fc)
    expect(risk.facts.workIds).toEqual([fc.first.workId])
    expect(risk.aging.aging.origin).toBe('2026-10-15T12:00:00+08:00')
    expect(risk.aging.aging.stalled).toBe(false)
    expect(risk.checkin.snapshot.lifecycle).toBe('interrupted')
    expect(risk.continued.snapshot.answers.impact.state).toBe('unknown')
    expect(risk.reviewedDraft.communication.delivery.state).toBe('unknown')
    const analytic = await analyticChain(f), inventory = await declareSeries(f, analytic, fc.first.workId)
    const fcRef = { id: fc.current.id, revisionId: fc.current.headRevisionId, digest: fc.current.save.digest }
    const concernRef = { id: risk.concern.id, revisionId: risk.concern.headRevisionId, digest: risk.concern.save.digest }
    const weekly = await reportChain(f, inventory, analytic, 'weekly', [fcRef, concernRef])
    const monthly = await reportChain(f, inventory, analytic, 'monthly', [fcRef, concernRef])
    expect(weekly.read.snapshot.projection.census.some(row => row.workId === fc.first.workId)).toBe(true)
    expect(monthly.read.snapshot.projection.bindings).toContainEqual(expect.objectContaining(fcRef))
    expect(weekly.read.snapshot.projection.coverage.fullCoveragePermitted).toBe(false)
    expect(monthly.read.snapshot.projection.monthly.customerComparison.state).toBe('withheld')
    expect(resources.result.resources.effort.personMinutes).toBe(12)
    expect(monthly.read.review.resourceProjection.effort.personMinutes).toBe(12)
    retain('integrated-pilot', f, { fc, resources, risk, analytic, inventory, weekly, monthly })
  } finally { f.cleanup() }
}, 925000)
