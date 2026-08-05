export const ARTIFACT_STATES = Object.freeze([
  'present',
  'not_supplied',
  'not_applicable',
  'skipped',
  'relocated',
  'missing_required',
])

const knownState = (value) => ARTIFACT_STATES.includes(value)
const NON_PRESENT_STATES = new Set(['not_supplied', 'not_applicable', 'skipped'])

export function projectArtifactState(artifact = {}, applicability = null) {
  const emittedState = knownState(applicability?.artifact_state) ? applicability.artifact_state : null
  const artifactStateConflict = artifact.present === true && NON_PRESENT_STATES.has(emittedState)
  const activatedRequired = emittedState === 'missing_required'
  const relocated = artifact.present !== true && artifact.relocation_present === true
  const artifactState = relocated
    ? 'relocated'
    : artifactStateConflict
    ? 'present'
    : activatedRequired
    ? (artifact.present === true ? 'present' : 'missing_required')
    : (emittedState ?? (artifact.present === true
        ? 'present'
        : (artifact.missing === true ? 'missing_required' : 'not_supplied')))
  return {
    artifact_state: artifactState,
    artifact_state_source: artifactStateConflict ? 'report_projection' : emittedState ? 'trace' : 'report_projection',
    artifact_state_conflict: artifactStateConflict,
    applicability_reason: applicability?.applicability_reason ?? null,
    activation_condition: applicability?.activation_condition ?? null,
    impact: applicability?.impact ?? null,
    missing: artifactState === 'missing_required',
  }
}
