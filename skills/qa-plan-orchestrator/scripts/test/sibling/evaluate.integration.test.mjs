import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluateSiblingRetrieval } from '../../lib/sibling/evaluate.mjs'
import { BENCHMARK_DIR, loadCorpus, buildRanker, buildHydrator } from '../../../benchmarks/sibling-retrieval/harness.mjs'
import { measureStaleCacheGate } from '../../../benchmarks/sibling-retrieval/staleCacheGate.mjs'
import { measureProvenanceInvalidCreditedGate } from '../../../benchmarks/sibling-retrieval/provenanceGate.mjs'

// Loads the SAME frozen corpus via the SAME construction run-eval.mjs uses
// (harness.mjs's loadCorpus/buildRanker/buildHydrator -- no duplicated
// wiring) and calls the real evaluateSiblingRetrieval. This is the
// repository-required `npm test` regression gate for spec sec 9: it must
// keep passing on every commit, with no network and no shortcuts (the
// hydrator built by buildHydrator runs the real XMind conversion via
// scripts/lib/sibling/xmindConvert.mjs against the committed .xmind bytes).
//
// I1 (adversarial review): stale_cache/provenance_invalid_credited are
// computed here the SAME way run-eval.mjs does (measureStaleCacheGate /
// measureProvenanceInvalidCreditedGate -- real production code, no
// duplicated wiring), so the "every gate ok:true" assertion below is no
// longer tautological for these two rows: it now depends on the real
// force-refresh and provenance-consumption invariants actually holding.

describe('sibling-retrieval frozen benchmark (spec sec 9)', () => {
  it('passes every shipping gate with the real ranker + real hydrator + real stale-cache/provenance gate measurements', async () => {
    const { catalog, cases } = await loadCorpus()
    const ranker = buildRanker()
    const { hydrate } = await buildHydrator(catalog)
    const staleCacheGate = await measureStaleCacheGate()
    const provenanceInvalidCreditedGate = measureProvenanceInvalidCreditedGate()
    const externalGates = { stale_cache: staleCacheGate, provenance_invalid_credited: provenanceInvalidCreditedGate }

    const result = evaluateSiblingRetrieval({ cases, catalog, ranker, hydrator: hydrate, externalGates })

    expect(result.gateResults.case_validation).toBeUndefined()
    expect(result.gateResults.stale_cache.unit).not.toBe('n/a')
    expect(result.gateResults.provenance_invalid_credited.unit).not.toBe('n/a')
    expect(result.passed).toBe(true)
    for (const [name, gate] of Object.entries(result.gateResults)) {
      expect(gate.ok, `gate "${name}" expected ok:true, got ${JSON.stringify(gate)}`).toBe(true)
    }
  })

  // Proves the "every gate ok:true" assertion above is load-bearing for
  // these two gates specifically: omitting externalGates must fail the
  // overall result via the not-measured default, never a silent pass.
  it('would fail (not silently pass) if stale_cache/provenance_invalid_credited were never measured', async () => {
    const { catalog, cases } = await loadCorpus()
    const ranker = buildRanker()
    const { hydrate } = await buildHydrator(catalog)

    const result = evaluateSiblingRetrieval({ cases, catalog, ranker, hydrator: hydrate })

    expect(result.gateResults.stale_cache.ok).toBe(false)
    expect(result.gateResults.provenance_invalid_credited.ok).toBe(false)
    expect(result.passed).toBe(false)
  })

  it('reports a populated legacy baseline that is demonstrably worse than the new ranker on BCIN-8337', async () => {
    const { catalog, cases } = await loadCorpus()
    const ranker = buildRanker()
    const { hydrate } = await buildHydrator(catalog)

    const result = evaluateSiblingRetrieval({ cases, catalog, ranker, hydrator: hydrate })

    expect(result.aggregate.legacy_baseline).toBeDefined()
    expect(typeof result.aggregate.legacy_baseline.recall_at_5).toBe('number')
    expect(typeof result.aggregate.legacy_baseline.precision_at_5).toBe('number')

    const bcin8337 = result.perCase.find((c) => c.id === 'bcin-8337-sparse-generic-summary')
    expect(bcin8337).toBeDefined()
    expect(bcin8337.legacy.recall_at_5).toBeLessThan(bcin8337.metrics.recall_at_5)
    // The new ranker recalls the real pertinent sibling (BCIN-9017) that the
    // legacy includes(anyTerm) filter buries under newer generic decoys.
    expect(bcin8337.metrics.recall_at_5).toBe(1)
    expect(bcin8337.legacy.recall_at_5).toBe(0)
  })

  it('converts every catalog XMind attachment to the frozen expected markdown via the real converter', async () => {
    const { catalog } = await loadCorpus()
    const { conversions } = await buildHydrator(catalog)

    expect(conversions.length).toBeGreaterThan(0)
    for (const conversion of conversions) {
      expect(conversion.status, `${conversion.page_id}#${conversion.attachment_id} conversion failed`).toBe('usable')
      const expected = readFileSync(join(BENCHMARK_DIR, conversion.xmind_markdown_fixture), 'utf8')
      expect(conversion.text).toBe(expected)
    }
  })
})
