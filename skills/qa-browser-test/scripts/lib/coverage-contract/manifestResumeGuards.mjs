// skills/qa-browser-test/scripts/lib/coverage-contract/manifestResumeGuards.mjs
// The three fail-closed preconditions generateCoverageExecutionManifest applies to
// the legacy v1/v2 path, split out of manifestGeneration.mjs. Each one returns
// undefined or throws — they are guards, never producers, so a caller reads them
// as "proceed or stop" without having to thread a result through.

import { validateFixtureCoverage } from './fixtureCoverage.mjs'
import { resolveManifestSchemaVersion } from './manifestSchemaVersion.mjs'
import { buildManifest, buildManifestLegacy } from './manifestBuilder.mjs'
import { freezeManifest } from './manifestFreeze.mjs'
import { assertManifestNotStale } from './manifestStaleGuard.mjs'

// Pure: ADR 0024 decision 1/12, extended (P1 #374): a v1 classification must be checked
// against what is already frozen on disk BEFORE returning. Returning null while a
// v2 manifest exists silently downgrades the run to v1 — every coverage artifact
// derived from that manifest stays on disk and in use while no longer matching its
// source plan. Fail closed instead; only the operator may resolve the contradiction.
export function assertNoFrozenV2Manifest(existing) {
  if (existing?.coverage_contract_version !== 2) return
  throw new Error(
    'coverage_execution_manifest: source plan downgraded from v2 to v1 while a frozen ' +
    'v2 manifest exists; start a fresh run dir or explicitly regenerate the coverage artifacts'
  )
}

// Pure: ADR 0024 decision 3 — Stage 3 cannot proceed until every declared Iterates:
// value has an exact fixture binding. Runs before the env/policy reads and before
// any write, so an incomplete Stage 2 leaves the run dir exactly as it found it.
export function assertFixtureCoverageComplete(parsedPlan, objectsToCreate) {
  const coverage = validateFixtureCoverage(parsedPlan, objectsToCreate)
  if (coverage.ok) return
  throw new Error(
    `coverage_execution_manifest: fixture coverage incomplete before Stage 3 — ` +
    `${coverage.missing.length} missing, ${coverage.dangling.length} dangling declared value(s). ` +
    `Stage 2 must bind every Iterates: value to a fixture before test_plan runs.`
  )
}

// Fix A3 part 1 (Task 6): a resume must re-derive its comparison manifest with
// whichever builder produced what is ALREADY on disk, not unconditionally with
// whatever builder is current. `buildManifest` gains `manifest_schema_version: 2`
// and any future schema-shape change (e.g. Task 7's tagged-union checks) lands
// there; `buildManifestLegacy` is a frozen-in-time re-export of today's exact
// output. Every manifest ever frozen before this task carries no
// `manifest_schema_version` field at all — resolveManifestSchemaVersion resolves
// that absence to v1 — so it re-derives through buildManifestLegacy forever and
// never spuriously hash-mismatches just because buildManifest's shape moved on.
export function assertResumeRederivationMatches(existing, buildArgs) {
  const rebuild = resolveManifestSchemaVersion(existing) === 1 ? buildManifestLegacy : buildManifest
  assertManifestNotStale(existing, freezeManifest(rebuild(buildArgs)))
}
