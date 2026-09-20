import { relative, sep } from 'node:path'

function repoRelative(repoRoot, absolutePath) {
  return relative(repoRoot, absolutePath).split(sep).join('/')
}

export function buildSpineContractInputResult({
  repoRoot, manifestAbs, manifestDiagnosis, featureId, slug, gatedReason,
  resolvedAbs, candidateAbs, dimensions, stanzas, consumed, taxonomyAbs,
  taxonomyText, taxonomyAxisValues, siblingManifestDigest,
  siblingSelectedArtifactPaths, decision, spineEvidenceInputs,
}) {
  const rel = (path) => repoRelative(repoRoot, path)
  const expectedPath = slug && candidateAbs
    ? rel(candidateAbs)
    : `skills/qa-plan-orchestrator/references/parity-map/${featureId}.json`
  return {
    sourceInputs: {
      sibling: {
        manifest: manifestDiagnosis.value,
        manifestPath: rel(manifestAbs),
        manifestError: manifestDiagnosis.status === 'error' ? manifestDiagnosis.error : null,
      },
      capability: { slug, resolvedPath: resolvedAbs ? rel(resolvedAbs) : null, expectedPath, dimensions, stanzas, consumed, gatedReason },
      taxonomy: { readable: taxonomyText != null, path: rel(taxonomyAbs), reason: taxonomyText != null ? undefined : 'interrogation-taxonomy.md unreadable' },
    },
    taxonomyAxisValues,
    siblingManifestDigest,
    siblingSelectedArtifactPaths,
    featureType: decision?.feature_type ?? null,
    capabilityApplicability: decision?.capability_applicability ?? null,
    spineEvidenceInputs,
  }
}
