import { test, expect } from 'vitest'
import { installation } from './fixtures/installation.mjs'
import { prepareOriginal, prepareSeries, adoptionRequest, adoptPublic, readPublicApi } from './fixtures/adoption.mjs'
import { dispatch } from './fixtures/processes.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

test.each(['source as-of', 'metric cutoff'])('%s must bind the authoritative report cutoff', async mode => {
  const f = installation()
  try {
    const original = await prepareOriginal(f), inventory = original.inventory.result, goals = inventory.snapshot.goals
    const changes = mode === 'source as-of' ? { sources: inventory.snapshot.sources.map(source => source.sourceId === 'cohort-producer' ?
      { ...source, asOf: '2026-10-17T16:00:00+08:00' } : source) } : { goals: goals.map(goal => goal.id === 'customer' ?
        { ...goal, metrics: goal.metrics.map(metric => ({ ...metric, cutoff: '2026-10-17T16:00:00+08:00' })) } : goal) }
    const corrected = dispatch(f, 'goal-evidence', ['correct'], { id: inventory.id, expectedRevision: inventory.headRevisionId,
      revisionId: inventory.resultRevisionId, digest: inventory.digest, sourceKey: 'known-fact-probe:cutoff-correction',
      actor: 'fixture-steward', source: 'supplied incompatible clock', reason: 'Adversarial source cutoff binding',
      recordedAt: '2026-10-16T15:20:00+08:00', actualAt: '2026-10-16T15:20:00+08:00', changes })
    const next = await prepareSeries(f, original.analytic, { inventoryRef: { id: corrected.id,
      revisionId: corrected.headRevisionId, digest: corrected.save.digest } }, 'monthly')
    const adopted = adoptPublic(f, next.skill, adoptionRequest(next.prepared, next.original))
    retain(mode, f, { ...original, corrected, next, adopted })
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(adopted.error).toBe('INVALID_CUSTOMER_METRIC_BINDING')
  } catch (error) { retainFailure(mode+'-failure', f, error); throw error }
  finally { f.cleanup() }
}, 245000)

test('source digest drift rejects a fresh adoption without appending', async () => {
  const f = installation()
  try {
    const original = await prepareOriginal(f), source = original.analytic.result
    const corrected = dispatch(f, 'customer-cohorts', ['correction'], { id: source.id, expectedRevision: source.headRevisionId,
      revisionId: source.resultRevisionId, digest: source.digest, sourceKey: 'known-fact-probe:source-correction',
      actor: 'fixture-steward', source: 'supplied frozen history', reason: 'Adversarial selected source drift',
      recordedAt: '2026-10-16T16:06:00+08:00', actualAt: '2026-10-16T16:06:00+08:00',
      changes: { sourceRules: { ...source.snapshot.sourceRules, version: '2' } } })
    const adopted = adoptPublic(f, original.skill, adoptionRequest(original.prepared, original.original))
    const read = await readPublicApi(f, original.prepared.id)
    retain('source-drift', f, { ...original, corrected, adopted, read })
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(adopted.error).toBe('STALE_EVIDENCE')
    expect(read.headRevisionId).toBe(original.prepared.revisionId)
  } catch (error) { retainFailure('source-drift-failure', f, error); throw error }
  finally { f.cleanup() }
}, 205000)
