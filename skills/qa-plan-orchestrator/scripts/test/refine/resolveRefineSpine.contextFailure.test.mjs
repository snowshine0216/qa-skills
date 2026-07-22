// Moved verbatim from ../refine.contextFailure.test.mjs (batch-7, step 5:
// spine refresh) — physical home is now lib/refine/resolveRefineSpine.mjs.
//
// Fix round 2, Finding 4 (contract breach): buildRefineValidationContext can
// throw — parseTaxonomyAxisValues fail-louds with TAXONOMY_AXIS_UNRESOLVED on
// an incompatible interrogation-taxonomy.md heading rename (RD-Q3), and that
// throw propagated uncaught out of resolveRefineSpine, which documents that it
// "never throws for a spine failure". On the fresh-authoring path fail-loud is
// by design; on the refine leg it must degrade: catch, log loudly with the
// reason, and return { refreshed: false, status: 'stale' }.
//
// resolveRefineSpine takes an injectable contextBuilder (same injected-deps
// style as commitRefinedPlan's fsOps) so the throw can be forced without
// mocking modules or corrupting the real committed taxonomy reference. This
// is exactly the pre-existing characterization the batch-7 brief required be
// green BEFORE the try/catch it exercises was ever moved into
// buildSpineResultOrDegrade (a separate helper function, same file) — it is
// unchanged here (still calling the same public resolveRefineSpine signature).
import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveRefineSpine } from '../../lib/refine/resolveRefineSpine.mjs'

const FEATURE_ID = 'BCIN-CTX1'

const STALE_SPINE = {
  feature_key: FEATURE_ID,
  spine_contract_version: 2,
  dimensions: [{ id: 'metric-data-type', values: ['Integer'], source: 'kb:x', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

const FRESH_RESOLVED_SPINE = {
  feature_key: FEATURE_ID,
  dimensions: [{ id: 'sort-reset-flow', values: ['enabled', 'disabled'], source: 'figma', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

describe('resolveRefineSpine — context-build failure degrades to stale, never throws (round 2, F4)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('a TAXONOMY_AXIS_UNRESOLVED throw from the context builder is caught, logged loudly with the reason, and returned as status stale — coverage_spine.json untouched', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-ctx-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const staleJson = JSON.stringify(STALE_SPINE, null, 2)
    writeFileSync(join(runDir, 'coverage_spine.json'), staleJson)
    // Resolver output pre-seeded: no dispatch, straight to the validation leg.
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))

    const throwingContextBuilder = async () => {
      throw new Error('TAXONOMY_AXIS_UNRESOLVED: axis "data-type" matched 0 rows in interrogation-taxonomy.md (expected exactly 1) — a heading rename must keep the normalized-heading join intact')
    }

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let outcome
    try {
      outcome = await resolveRefineSpine(FEATURE_ID, runDir, { feature_type: 'parity-port' }, throwingContextBuilder)
    } finally {
      // (restore below after assertions on calls)
    }

    expect(outcome).toEqual({ refreshed: false, status: 'stale' })
    const warned = warnSpy.mock.calls.map(([m]) => String(m))
    expect(warned.some((m) => /TAXONOMY_AXIS_UNRESOLVED/.test(m))).toBe(true)
    expect(warned.some((m) => /degraded, not silent/i.test(m))).toBe(true)
    warnSpy.mockRestore()

    // The stale spine was never touched.
    expect(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8')).toBe(staleJson)
  })
})
