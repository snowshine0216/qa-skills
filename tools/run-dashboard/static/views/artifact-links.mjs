import { loud } from '../core/api.mjs'
import { el, tag } from '../core/dom.mjs'
import { bytes } from '../core/format.mjs'
import { openArtifact } from './artifact-viewer.mjs'

export function artifactAnchor(ctx, run, path, label) {
  const query = new URLSearchParams({ skill: run.skill, feature: run.feature, run: run.run_id, path })
  return el(ctx, 'a', {
    text: label,
    title: path,
    on: { click: loud(ctx, () => openArtifact(ctx, { name: label, path }, '/api/artifact?' + query.toString())) },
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
    artifactAnchor(ctx, run, artifact.path, artifact.name),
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
