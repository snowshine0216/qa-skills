import { testObjectManifestDigest, buildTestObjectManifest } from '../object-provisioning/testObjectManifest.mjs'
import { applyScopeToManifest } from '../object-provisioning/scopeDeferral.mjs'
import { evaluateDecisionsGate } from '../pipeline/testObjectDecisionsGate.mjs'

function previousScopeOf(previousManifest, alias) {
  return (previousManifest?.rows ?? []).find((row) => row.alias === alias)?.scope ?? null
}

function carriedDecision(row, previous) {
  const entry = previous?.get(row.alias)
  return {
    alias: row.alias,
    decision: entry?.decision ?? row.decision,
    ...(entry?.object_id != null ? { object_id: entry.object_id } : {}),
    ...(entry?.folder_path != null ? { folder_path: entry.folder_path } : {}),
    ...(entry?.note != null ? { note: entry.note } : {}),
  }
}

export function deltaAliases(previousManifest, manifest) {
  return (manifest?.rows ?? [])
    .filter((row) => row.scope === 'selected')
    .filter((row) => {
      const previous = previousScopeOf(previousManifest, row.alias)
      return previous === 'deferred' || previous == null
    })
    .map((row) => row.alias)
}

export function carryForwardDecisions({ previous, manifest, previousManifest = null }) {
  const previousByAlias = new Map((previous?.decisions ?? []).map((entry) => [entry.alias, entry]))
  return {
    decisions: {
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decided_by: previous?.decided_by ?? 'default',
      decided_at: previous?.decided_at ?? null,
      carried_from_sha256: previous?.manifest_sha256 ?? null,
      decisions: (manifest.rows ?? []).map((row) => carriedDecision(row, previousByAlias)),
    },
    deltaAliases: deltaAliases(previousManifest ?? previous?.manifest, manifest),
  }
}

export function gateDelta({ manifest, decisions, manifestMd = null, deltaAliases: requiredAliases }) {
  return evaluateDecisionsGate({
    manifest,
    decisionsJson: decisions ?? null,
    manifestMd,
    requiredAliases: requiredAliases ?? null,
  })
}

export function rebuildScopedManifest({
  aggregate, inventoryManifest, scenarios, runId, generatedAt, scenarioIds, expression = null,
}) {
  return applyScopeToManifest({
    manifest: buildTestObjectManifest({
      aggregate, inventoryManifest, scenarios, runId, generatedAt,
    }),
    scenarioIds,
    expression,
  })
}

export function pendingMatchesManifest(pending, manifest) {
  if (pending?.manifest == null || manifest == null) return false
  return testObjectManifestDigest(pending.manifest) === testObjectManifestDigest(manifest)
}

export function withRowDecisions(manifest, decisions) {
  const byAlias = new Map((decisions?.decisions ?? []).map((entry) => [entry.alias, entry.decision]))
  return {
    ...manifest,
    rows: (manifest.rows ?? []).map((row) => ({
      ...row,
      decision: byAlias.get(row.alias) ?? row.decision,
    })),
  }
}
