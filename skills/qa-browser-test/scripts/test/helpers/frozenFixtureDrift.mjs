// Pure/read-only: mirrors progressRepository.mjs's own on-disk detection (a
// legacy `test_progress.md` file OR a canonical `test_progress/` directory,
// both at the run's TOP LEVEL) so a drift guard can tell, without ever calling
// the async reconciler, whether reconcileProgress would find anything to
// reconcile. A v3-execution-contract run's planner shards live nested under
// `.staging/test_progress/` — a different location for a different purpose —
// which readProgress never looks at, so such a run always returns false here.
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function hasReconcilableProgressArtifact(runDir) {
  try {
    const legacyFile = join(runDir, 'test_progress.md')
    const canonicalDir = join(runDir, 'test_progress')
    const hasLegacy = existsSync(legacyFile) && lstatSync(legacyFile).isFile()
    const hasCanonical = existsSync(canonicalDir) && lstatSync(canonicalDir).isDirectory()
    return hasLegacy || hasCanonical
  } catch {
    return false
  }
}

// Pure/read-only: `generateCoverageExecutionManifest` (coverage-contract/manifestGeneration.mjs) takes a
// completely different branch for a v3-execution-contract run — it reads/writes
// a campaign-shaped manifest via `buildV3Manifest`/`assertManifestNotStale` and
// never touches `env_build_identity`, which only ever gets set by the legacy
// v1/v2 `buildManifestLegacy`/`buildManifest` path (manifestBuilder.mjs). A
// manifest frozen through the v3 branch — like BCIN-8194's real one, which is
// campaign-shaped (`coverage_contract_version: 3`) — never carries the field,
// so any fixture drift guard neutralizing "this copy's library user slots back
// to what the manifest recorded" must check for it first rather than assume it.
export function manifestCarriesEnvBuildIdentity(runDir) {
  try {
    const manifest = JSON.parse(readFileSync(join(runDir, 'coverage_execution_manifest.json'), 'utf8'))
    return manifest.env_build_identity !== undefined
  } catch {
    return false
  }
}
