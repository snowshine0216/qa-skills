// Unit tests over the pure guard seams extracted from generateCoverageExecutionManifest
// by the qa-browser-test size-ratchet decomposition. Before the split none of these
// four were reachable except through a run dir on disk: assertManifestNotStale was
// module-private, and the other three were inline blocks. Each is now a named export
// with no I/O, so its contract can be stated directly rather than inferred from a
// stage-level fixture.
import { describe, it, expect } from 'vitest'
import { assertManifestNotStale } from '../../lib/coverage-contract/manifestStaleGuard.mjs'
import {
  assertNoFrozenV2Manifest,
  assertFixtureCoverageComplete,
  assertResumeRederivationMatches,
} from '../../lib/coverage-contract/manifestResumeGuards.mjs'
import { buildManifest, buildManifestLegacy } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'

const V2_PLAN_MD = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: metric-data-type = Date; String
                - Given a report with a Date metric
                    - Then it renders formatted
`

const V1_PLAN_MD = `Legacy QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric renders correctly
            - Given a report
                - Then it renders
`

const V2_OBJECTS_TO_CREATE = {
  standalone_files: [],
  strategy_objects: [
    { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] },
  ],
  iteration_fixture_bindings: [
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
  ],
}

const buildArgsFor = (planMd, objectsToCreate) => ({
  parsedPlan: parseQaPlan(planMd),
  objectsToCreate,
  envBuildIdentity: { project: 'R', envs: {} },
  policy: {},
  contractVersion: 2,
})

describe('assertManifestNotStale', () => {
  it('is silent when the content hashes agree — the normal-resume case', () => {
    expect(() => assertManifestNotStale({ content_hash: 'abc' }, { content_hash: 'abc' })).not.toThrow()
  })

  it('throws when they disagree, naming BOTH hashes so the operator can tell which is which', () => {
    expect(() => assertManifestNotStale({ content_hash: 'onDisk' }, { content_hash: 'fresh' }))
      .toThrow(/onDisk.*!=.*fresh/s)
  })

  it('names the two remedies rather than resolving the contradiction itself', () => {
    expect(() => assertManifestNotStale({ content_hash: 'a' }, { content_hash: 'b' }))
      .toThrow(/fresh run dir.*regenerate the manifest/s)
  })

  // The guard compares hashes only. A manifest that differs in every other field but
  // agrees on content_hash is accepted — freezeManifest owns hash/body agreement, and
  // duplicating that check here would make the two disagree over time.
  it('compares content_hash alone, not the manifest bodies', () => {
    expect(() => assertManifestNotStale(
      { content_hash: 'same', coverage_contract_version: 2, checks: [1, 2, 3] },
      { content_hash: 'same', coverage_contract_version: 3, checks: [] },
    )).not.toThrow()
  })
})

describe('assertNoFrozenV2Manifest', () => {
  it('permits a v1 classification when nothing is frozen on disk yet', () => {
    expect(() => assertNoFrozenV2Manifest(null)).not.toThrow()
  })

  it('permits a v1 classification when the frozen manifest is itself v1', () => {
    expect(() => assertNoFrozenV2Manifest({ coverage_contract_version: 1 })).not.toThrow()
  })

  // The whole point of the guard: a v1 plan plus a frozen v2 manifest is a
  // contradiction only the operator may resolve, never a silent downgrade.
  it('refuses a v1 classification while a frozen v2 manifest exists', () => {
    expect(() => assertNoFrozenV2Manifest({ coverage_contract_version: 2 }))
      .toThrow(/downgraded from v2 to v1/)
  })

  it('names the operator remedy in the refusal', () => {
    expect(() => assertNoFrozenV2Manifest({ coverage_contract_version: 2 }))
      .toThrow(/fresh run dir or explicitly regenerate/)
  })

  // A v3 manifest is not a v2 one, so the v2-downgrade guard must not claim it.
  it('does not fire for a frozen v3 manifest', () => {
    expect(() => assertNoFrozenV2Manifest({ coverage_contract_version: 3 })).not.toThrow()
  })
})

describe('assertFixtureCoverageComplete', () => {
  it('is silent when every declared Iterates: value has a binding', () => {
    expect(() => assertFixtureCoverageComplete(parseQaPlan(V2_PLAN_MD), V2_OBJECTS_TO_CREATE)).not.toThrow()
  })

  it('throws when Stage 2 produced no bindings at all', () => {
    expect(() => assertFixtureCoverageComplete(
      parseQaPlan(V2_PLAN_MD),
      { standalone_files: [], strategy_objects: [], iteration_fixture_bindings: [] },
    )).toThrow(/fixture coverage incomplete before Stage 3/)
  })

  // The counts are the actionable part of the message — they tell an operator whether
  // Stage 2 under-produced (missing) or produced bindings for values the plan dropped
  // (dangling), which are different fixes.
  it('reports the missing and dangling counts separately', () => {
    expect(() => assertFixtureCoverageComplete(
      parseQaPlan(V2_PLAN_MD),
      { standalone_files: [], strategy_objects: [], iteration_fixture_bindings: [] },
    )).toThrow(/2 missing, 0 dangling/)
  })

  it('is silent for a v1 plan, which declares no Iterates: values to bind', () => {
    expect(() => assertFixtureCoverageComplete(parseQaPlan(V1_PLAN_MD), { standalone_files: [], strategy_objects: [] }))
      .not.toThrow()
  })
})

describe('assertResumeRederivationMatches', () => {
  const buildArgs = buildArgsFor(V2_PLAN_MD, V2_OBJECTS_TO_CREATE)

  // A manifest frozen by the CURRENT builder carries manifest_schema_version: 2, so the
  // re-derivation must go back through buildManifest and hash identically.
  it('accepts a resume of a manifest frozen by the current builder', () => {
    const existing = freezeManifest(buildManifest(buildArgs))
    expect(() => assertResumeRederivationMatches(existing, buildArgs)).not.toThrow()
  })

  // Fix A3 part 1: a manifest frozen before manifest_schema_version existed must be
  // re-derived with the frozen-in-time builder. Routing it through the current builder
  // instead is exactly the spurious hash mismatch this seam exists to prevent.
  it('accepts a resume of a legacy-shaped manifest by re-deriving it with the legacy builder', () => {
    const existing = freezeManifest(buildManifestLegacy(buildArgs))
    expect(existing.manifest_schema_version).toBeUndefined()
    expect(() => assertResumeRederivationMatches(existing, buildArgs)).not.toThrow()
  })

  // The two builders genuinely disagree, so the branch above is load-bearing rather
  // than a distinction without a difference.
  it('the two builders produce different hashes, so picking the wrong one would throw', () => {
    const legacy = freezeManifest(buildManifestLegacy(buildArgs))
    const current = freezeManifest(buildManifest(buildArgs))
    expect(legacy.content_hash).not.toBe(current.content_hash)
    expect(() => assertManifestNotStale(legacy, current)).toThrow(/stale manifest/)
  })

  it('throws when the inputs moved under an existing manifest', () => {
    const existing = freezeManifest(buildManifest(buildArgs))
    const movedArgs = buildArgsFor(V2_PLAN_MD, {
      ...V2_OBJECTS_TO_CREATE,
      strategy_objects: [{ name: 'QA-Renamed-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] }],
      iteration_fixture_bindings: V2_OBJECTS_TO_CREATE.iteration_fixture_bindings.map(
        (b) => ({ ...b, fixture_name: 'QA-Renamed-Report' }),
      ),
    })
    expect(() => assertResumeRederivationMatches(existing, movedArgs)).toThrow(/stale manifest/)
  })
})
