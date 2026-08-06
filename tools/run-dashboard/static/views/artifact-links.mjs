import { loud } from '../core/api.mjs'
import { el, tag } from '../core/dom.mjs'
import { bytes } from '../core/format.mjs'
import { openArtifact } from './artifact-viewer.mjs'

// `path` is the canonical identity path — the annotation and provenance key.
// `openPath` / `servedPath` (design §3.3) name the server-confined physical
// bytes to fetch. When those decoration fields are omitted entirely, legacy
// callers still open `path`. When decoration explicitly sets both to null,
// there are no openable bytes — render plain text, never fall back to the
// identity path (which may be a stale/missing canonical row after relocation).
// `relocated` is an explicit flag, NOT inferred from `openPath !== path`:
// `decorateArtifactOpenPaths` realpaths every open_path, including a present
// row's own canonical path, so on a host where the run tree sits behind a
// symlink (`/tmp` → `/private/tmp` on macOS) that comparison would call an
// ordinary, un-relocated artifact "relocated" for spelling its own path two
// ways.
export function artifactAnchor(ctx, run, path, label, {
  openPath,
  servedPath,
  identitySha256 = null,
  servedSha256 = null,
  relocated = false,
} = {}) {
  const decorated = openPath !== undefined || servedPath !== undefined
  const targetPath = servedPath ?? openPath ?? (decorated ? null : path)
  if (!targetPath) {
    return el(ctx, 'span', { text: label, title: path })
  }
  const query = new URLSearchParams({ skill: run.skill, feature: run.feature, run: run.run_id, path: targetPath })
  return el(ctx, 'a', {
    text: label,
    title: path,
    on: { click: loud(ctx, () => openArtifact(ctx, {
      name: label,
      path,
      identityPath: path,
      identitySha256,
      servedPath: targetPath,
      servedSha256,
      relocated,
    }, '/api/artifact?' + query.toString())) },
  })
}

export function artifactStateTag(ctx, artifact) {
  const artifactState = artifact.artifact_state || (artifact.missing ? 'missing_required' : 'present')
  const stateClass = artifactState === 'missing_required' ? 'red'
    : artifactState === 'present' ? 'green'
      : artifactState === 'skipped' || artifactState === 'relocated' ? 'amber' : null
  return tag(ctx, artifactState === 'relocated' ? 'relocated/rejected' : artifactState, stateClass)
}

export function artifactApplicabilityText(ctx, artifact) {
  const causality = artifact.causality || {}
  const ownership = artifact.origin === 'producer-attributed'
    ? 'producer-attributed (historical): ' + (artifact.ownership_reason || artifact.ownership_source || 'producer contract')
    : artifact.origin === 'run-system'
      ? 'run-system metadata: ' + (artifact.ownership_reason || 'not a phase deliverable')
      : null
  return [
    ownership,
    artifact.relocated_to ? 'relocated to: ' + artifact.relocated_to : null,
    artifact.artifact_state_source ? 'state source: ' + artifact.artifact_state_source : null,
    artifact.applicability_reason ? 'reason: ' + artifact.applicability_reason : null,
    artifact.activation_condition || causality.activation_condition
      ? 'activation: ' + (artifact.activation_condition || causality.activation_condition) : null,
    artifact.impact || causality.impact ? 'impact: ' + (artifact.impact || causality.impact) : null,
  ].filter(Boolean).join(' · ')
}

export function artifactExplanationText(ctx, artifact) {
  const applicability = artifactApplicabilityText(ctx, artifact)
  const causality = artifact.causality
    ? 'lookup: ' + artifact.causality.producer + ' → ' + artifact.causality.consumer
      + ' · artifact source: ' + artifact.causality.source_type
      + ' · absent: ' + artifact.causality.absence_reason
    : null
  return [causality, applicability].filter(Boolean).join(' · ') || '—'
}

export function artifactLink(ctx, run, artifact) {
  const explanation = artifactApplicabilityText(ctx, artifact)
  return el(ctx, 'li', {}, [
    artifactAnchor(ctx, run, artifact.path, artifact.name, {
      openPath: artifact.open_path,
      servedPath: artifact.served_path,
      identitySha256: artifact.identity_sha256,
      servedSha256: artifact.served_sha256,
      relocated: artifact.artifact_state === 'relocated',
    }),
    artifactStateTag(ctx, artifact),
    el(ctx, 'span', { cls: 'sz', text: bytes(ctx, artifact.bytes) }),
    explanation ? el(ctx, 'span', { cls: 'muted', text: explanation }) : null,
  ])
}

export function fileList(ctx, run, artifacts, emptyText, declaredCount) {
  if (!artifacts.length) {
    // The COUNT comes from the trace's io records; the LIST comes from the
    // artifact ledger's touched_by. They can disagree — an artifact declared in
    // the trace whose path the ledger never resolved. "no declared inputs"
    // beside a count of 3 is the tool contradicting itself on one screen, so
    // the disagreement is stated instead.
    return el(ctx, 'p', { cls: 'none' }, [declaredCount > 0
      ? `the trace declares ${declaredCount}, but none resolved to a file in the artifact ledger — the two halves disagree`
      : emptyText])
  }
  const seen = new Set()
  const unique = artifacts.filter((artifact) => (seen.has(artifact.path) ? false : seen.add(artifact.path)))
  return el(ctx, 'ul', { cls: 'flist' }, unique.map((artifact) => artifactLink(ctx, run, artifact)))
}
