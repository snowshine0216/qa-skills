// Fix round 1, Finding 2: I/O edge — reconcile ONE source family's
// evidence_state_<KEY>.json entry against its on-disk phase-1 artifact. Pure
// classification/shape lives in evidenceStateReconcile.mjs; this is only
// read-file/hash/stat/write. Shared by postValidatePhase1.mjs (the original phase-1
// dispatch — the primary seam) and refine/redispatchStaleSourceEvidence.mjs (Finding 1's
// --refine re-dispatch leg — the reuse task-2-report.md's own fallback note anticipated).
import { readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileExists, readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { buildReconciledEvidenceEntry } from './evidenceStateReconcile.mjs'

// Only github's contract (promptDrafting/phase1ArtifactRequirements.mjs) writes the
// Evidence-Status marker today — jira/confluence/figma have no evidence_state entry to
// reconcile against real search content (Phase 0's tool/auth slice is their only signal).
const MARKER_ARTIFACT_BY_SOURCE_FAMILY = {
  github: (featureId) => `github_diff_${featureId}.md`,
}

export async function reconcileEvidenceStateFromArtifact({ runDir, featureId, sourceFamily }) {
  const artifactFileName = MARKER_ARTIFACT_BY_SOURCE_FAMILY[sourceFamily]?.(featureId)
  if (!artifactFileName) return null

  const artifactPath = join(runDir, 'context', artifactFileName)
  if (!(await fileExists(artifactPath))) return null

  const evidenceStatePath = join(runDir, 'context', `evidence_state_${featureId}.json`)
  const evidenceState = (await readJson(evidenceStatePath, null)) || { feature_id: featureId, generated_at: null, sources: {} }

  const [artifactText, artifactStat] = await Promise.all([
    readFile(artifactPath, 'utf8'),
    stat(artifactPath),
  ])
  const reconciledEntry = buildReconciledEvidenceEntry({
    existingEntry: evidenceState.sources?.[sourceFamily],
    artifactText,
    artifactDigest: createHash('sha256').update(artifactText).digest('hex'),
    updateMarker: artifactStat.mtime.toISOString(),
  })

  await writeJson(evidenceStatePath, {
    ...evidenceState,
    sources: { ...evidenceState.sources, [sourceFamily]: reconciledEntry },
  })
  return reconciledEntry
}
