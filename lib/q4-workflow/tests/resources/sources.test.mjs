import { expect, test } from 'vitest'
import { importResources, readResources } from '../../resources/workflow.mjs'
import { request, resources, storeFixture, known, money } from './fixtures.mjs'

// Adversarial cases exercise the same public persistence/read boundary.
test.each(['cycle', 'overlap'])('cumulative %s cannot produce a complete double-counted expense', async kind => {
  const data = resources()
  data.meters = []
  data.usage = kind === 'cycle' ? [money('a', 100, { covers: ['billed-one/b'] }), money('b', 100, { covers: ['billed-one/a'] })] :
    [money('a', 100, { covers: ['billed-one/child'] }), money('b', 100, { covers: ['billed-one/child'] }), money('child', 50)]
  data.coverage = { status: 'complete', expectedUsage: data.usage.map(unit => 'billed-one/' + unit.id), expectedEffort: [], omissions: [] }
  data.effort = []
  const saved = await importResources(request(data), { store: storeFixture() })
  if (kind === 'cycle') expect(saved).toMatchObject({ exitCode: 1, error: 'INVALID_RESOURCES' })
  else {
    expect(saved.exitCode).toBe(0)
    expect(saved.resources.cost.status).toBe('partial')
    expect(saved.resources.usage.allocation.issues).toContain('Overlapping cumulative coverage: billed-one/child')
  }
})

test('missing token classes, an unknown rate, and empty capture do not become a complete measured-zero bill', async () => {
  const data = resources()
  delete data.meters[0].records[0].tokens.value.cache_read
  data.meters[0].rateAuthority = { schema_version: 1, authority_id: 'supplied-rates', as_of: '2026-10-13',
    currency: 'USD', unit: 'usd_per_million_tokens', models: {} }
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.usage.units[0].cost).toMatchObject({ value: null, status: 'unknown', missingClasses: ['cache_read'] })
  expect(saved.resources.cost.status).toBe('partial')
  expect(saved.resources.cost.totals).toEqual([])
})

test('a missing prior attempt resource scope remains a gap at the public detail boundary', async () => {
  const store = storeFixture(), supplied = request()
  await store.append({ id: 'legacy-work', kind: 'fc-work', expectedRevision: null, sourceKey: 'legacy-fc',
    actor: 'operator', recordedAt: supplied.recordedAt, payload: { workId: 'legacy-work', attempts: [
      { attemptId: 'legacy-attempt', usage: { state: 'unknown', reason: 'No capture' }, effort: { state: 'unknown', reason: 'No log' } }],
      resourceImports: [{ ...resources(), coverage: { status: 'complete', expectedUsage: [], expectedEffort: [], omissions: [] }, meters: [], effort: [] }] } })
  const detail = await readResources('legacy-work', { store })
  expect(detail.resources.coverage).toMatchObject({ status: 'partial', missingAttempts: ['legacy-attempt'] })
  expect(detail.resources.cost.status).toBe('partial')
})

test('strategy-test raw cumulative usage and missing keys survive public entry without inventing per-key breakdown or parent capture', async () => {
  const data = resources()
  data.meters = [{ kind: 'strategy-test', sourceId: 'strategy-run', provider: known('fixture-provider'), version: known('fixture-v1'),
    canonical: { requested: true, source: 'subagent_aggregate', captured_keys: ['agent-a'], missing_keys: ['agent-b'],
      coverage_status: 'partial', breakdown_status: 'total_only', totals: { total_tokens: 100, tool_uses: 2, duration_ms: 1000, total_tokens_scope: 'captured_keys_only' } } }]
  data.coverage.expectedUsage = ['strategy-run/agent-a', 'strategy-run/agent-b', 'strategy-run/parent']
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.exitCode).toBe(0)
  expect(saved.resources.usage.units.map(unit => unit.identity)).toEqual(['strategy-run/agent-a', 'strategy-run/agent-b'])
  expect(saved.resources.usage.units.map(unit => unit.cost.value)).toEqual([null, null])
  expect(saved.resources.meterCaptures[0]).toMatchObject({ source: 'subagent_aggregate', coverage_status: 'partial', breakdown_status: 'total_only' })
  expect(saved.resources.raw[0].meters[0].canonical.totals.total_tokens).toBe(100)
  expect(saved.resources.coverage.missingUsage).toContain('strategy-run/parent')
})

test('mixed owning trace rows and rejection gate remain raw while the owning fold attaches the failed call verdict', async () => {
  const data = resources()
  data.meters[0].records.push({ kind: 'gate', run_id: 'run-one', stage: 'review', attempt: 1, verdict: 'fail', reason: 'Rejected output' })
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.exitCode).toBe(0)
  expect(saved.resources.usage.units[0].call.verdict).toMatchObject({ value: 'fail', measurable: true })
  expect(saved.resources.raw[0].meters[0].records.at(-1).reason).toBe('Rejected output')
  expect(saved.resources.usage.units).toHaveLength(2)
})
