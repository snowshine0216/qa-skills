// /api/functions → the Formal verification block (SPEC-scorecard-formal-tab §3, §5): its metrics, headline
// counts, the formal extras and the plan runs' cost by step. Pure apiResponse over the fixture rows.
import { beforeAll, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { formalLedger } from './formalLedger.mjs'

describe('/api/functions: Formal verification', () => {
  let fn
  beforeAll(() => {
    const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger(), '2026-11-30').body
    fn = body.functions.find((f) => f.id === 'formal-verification')
  })

  it('lists the eight formal metrics, with real numbers from the fixture records', () => {
    expect(fn.name).toBe('Formal verification')
    const byId = Object.fromEntries(fn.metrics.map((m) => [m.metricId, m]))
    expect(Object.keys(byId)).toEqual([
      'formal.tla.plans', 'formal.tla.arrow-coverage', 'formal.tla.results-placed', 'formal.tla.able-to-fail',
      'formal.pbt.runs', 'formal.pbt.replayed', 'formal.cost.model-share', 'formal.base.backlog-open',
    ])
    expect(byId['formal.tla.plans']).toMatchObject({ state: 'ok', count: 1 })
    expect(byId['formal.tla.arrow-coverage']).toMatchObject({ state: 'ok', k: 38, n: 46 })
    expect(byId['formal.tla.results-placed']).toMatchObject({ k: 5, n: 6 })
    expect(byId['formal.tla.able-to-fail']).toMatchObject({ k: 1, n: 1 })
    expect(byId['formal.pbt.runs']).toMatchObject({ count: 5 })
    expect(byId['formal.pbt.replayed']).toMatchObject({ k: 1, n: 2, pending: 1 })
    expect(byId['formal.cost.model-share']).toMatchObject({ state: 'unavailable' })
    expect(byId['formal.base.backlog-open']).toMatchObject({ count: 15, bySurface: { 'report-editor': 15 } })
  })

  it('headline counts: plans with a model, PBT runs, open backlog rows', () => {
    expect(fn.counts.map((c) => [c.id, c.value])).toEqual([['formal-plans', 1], ['pbt-runs', 5], ['backlog-open', 15]])
  })

  it('carries the formal extras and a cost-by-step view over qa-test-plan runs; no skill of its own', () => {
    expect(fn.skills).toEqual([])
    expect(fn.formal.plans.map((p) => p.folder)).toEqual(['BCIN-6386-formal'])
    expect(fn.formal.sideBySide.map((s) => s.key)).toEqual(['BCIN-6386'])
    expect(fn.formal.surfaces.map((s) => s.id)).toEqual(['report-editor'])
    expect(fn.costSteps).toMatchObject({ steps: [], runs: [] })
  })
})
