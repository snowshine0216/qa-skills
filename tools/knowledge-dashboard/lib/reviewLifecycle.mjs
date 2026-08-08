const terminalType = type => ({
  'review.approved': 'approved', 'review.rejected': 'rejected', 'processing.completed': 'processed',
})[type]
const terminalStatus = event => event.resulting_status ?? event.review_status ?? event.status ?? terminalType(event.type)

const activeRequest = events => {
  const retracted = new Set(events.filter(event => event.type === 'review.change-request.retracted').flatMap(event => event.evidence_refs ?? []))
  return events.findLast(event => event.type === 'review.change-requested' && !retracted.has(event.event_id)) ?? null
}

const canGovern = artifact => artifact.governable === true
  && !['processed', 'rejected', 'approved', 'current'].includes(artifact.status)
  && artifact.kind !== 'system-file'

export const deriveReviewState = ({ artifact, events }) => {
  const relevant = events.filter(event => event.artifact_id === artifact.artifact_id && event.artifact_digest === artifact.digest)
  const terminal = relevant.findLast(event => terminalType(event.type))
  const governable = canGovern(artifact) && !terminal
  const request = terminal ? null : activeRequest(relevant)
  const status = terminal ? terminalStatus(terminal) : request ? 'changes-requested' : artifact.status
  const available_actions = governable
    ? request ? ['approve', 'retract-change-request', 'reject']
      : artifact.status === 'draft' ? ['request-changes', 'reject'] : ['approve', 'request-changes', 'reject']
    : []
  return Object.freeze({ status, governable, active_change_request: request, available_actions: Object.freeze(available_actions) })
}

export const deriveReviewStateFromProjection = ({ artifact, projection }) => {
  const state = projection.find(item => item.artifact_id === artifact.artifact_id && item.artifact_digest === artifact.digest)
  return state ? Object.freeze({ ...deriveReviewState({ artifact, events: [] }), status: state.projected_status, projected: state }) : deriveReviewState({ artifact, events: [] })
}

const requireGovernable = ({ artifact, current }) => {
  if (!current.governable || !current.available_actions.length) throw new Error(`Artifact "${artifact.artifact_id}" cannot be governed`)
}

export const validateReviewTransition = ({ artifact, current, action, reason = '', expected_digest }) => {
  requireGovernable({ artifact, current })
  if (expected_digest !== artifact.digest) throw new Error('Artifact digest is stale')
  if (!current.available_actions.includes(action)) throw new Error(`Review action "${action}" is not available`)
  const note = reason.trim()
  if (!note) throw new Error('Review comment is required')
  const common = { artifact_id: artifact.artifact_id, artifact_digest: artifact.digest, reason: note || null }
  if (action === 'approve') return Object.freeze({ ...common, type: 'review.approved', status: 'approved', application_state: 'not-applied', evidence_refs: [] })
  if (action === 'reject') return Object.freeze({ ...common, type: 'review.rejected', status: 'rejected', application_state: 'preserved', evidence_refs: [] })
  if (action === 'request-changes') return Object.freeze({ ...common, type: 'review.change-requested', status: 'changes-requested', application_state: 'not-applied', evidence_refs: [] })
  return Object.freeze({ ...common, type: 'review.change-request.retracted', status: 'needs-review', application_state: 'not-applied', evidence_refs: [current.active_change_request.event_id] })
}
