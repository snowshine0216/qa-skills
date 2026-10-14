import { test, expect } from 'vitest'
import { installation } from './fixtures/installation.mjs'
import { api, dispatch } from './fixtures/processes.mjs'
import { analyticChain, declareSeries } from './fixtures/analytic-chain.mjs'
import { retain } from './fixtures/retain.mjs'

//Tenpublic20s children maximum plus5s headroom; READAPI control bypasses no product state or schema.
test('unchanged pending READ API exposes exact result and head revisions rather than START revisionId', async () => {
  const f = installation()
  try {
    const analytic = await analyticChain(f), inventory = await declareSeries(f, analytic)
    const prepared = dispatch(f, 'monthly-scorecard', ['start'], { apiVersion: 'q4-workflow/v1', permitted: true,
      id: 'monthly-selector-control', expectedRevision: null, sourceKey: 'installed:selector:start', actor: 'fixture-steward',
      preparedAt: '2026-10-16T16:05:00+08:00', asOf: '2026-10-16T16:00:00+08:00', monthStart: '2026-10-01T00:00:00+08:00',
      inventoryRef: inventory.inventoryRef, sourceRefs: [analytic.producerRef] })
    const pending = api(f, { module: 'lib/q4-workflow/reporting/monthly/workflow.mjs', operation: 'readMonthlyScorecard',
      input: { id: prepared.id } })
    expect(pending.snapshot.phase).toBe('awaiting-authoring')
    expect(pending.resultRevisionId).toBe(prepared.revisionId)
    expect(pending.headRevisionId).toBe(prepared.revisionId)
    expect(pending.digest).toBe(prepared.digest)
    expect(pending).not.toHaveProperty('revisionId')
    retain('selector-read-api-control', f, { prepared, pending,
      scope: 'Original unchanged READAPI only; current pending CLI publication still fails at ac8' })
  } finally { f.cleanup() }
}, 205000)
