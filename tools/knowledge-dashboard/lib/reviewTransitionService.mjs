import { deriveReviewState } from './reviewLifecycle.mjs'

const required = value => {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Review comment is required')
  return value.trim()
}
const stale = message => Object.assign(new Error(message), { code: 'REVIEW_STALE' })
const expected = (artifact, state, input) => {
  if (input.expected_digest !== artifact.digest) throw stale('Artifact digest is stale')
  if (input.expected_status !== state.status) throw stale('Artifact status is stale')
  if (input.expected_version !== undefined && input.expected_version !== artifact.version) throw stale('Artifact version is stale')
}
const summaryFor = ({ action, artifact, comment }) => action === 'request-changes'
  ? `Requested changes to ${artifact.title ?? artifact.artifact_id}: ${comment}`
  : action === 'retract-change-request'
    ? `Retracted change request for ${artifact.title ?? artifact.artifact_id}`
    : `${action} ${artifact.title ?? artifact.artifact_id}`
const eventFor = ({ artifact, review, action, comment, actor, requestId }) => {
  const values = {
    approve: ['review.approved', 'needs-process', 'not-applied'],
    'request-changes': ['review.change-requested', 'changes-requested', 'not-applied'],
    reject: ['review.rejected', 'rejected', 'preserved'],
    feedback: ['review.feedback', artifact.status, 'not-applied'],
    'retract-change-request': ['review.change-request.retracted', 'needs-review', 'not-applied'],
  }[action]
  if (!values) throw new Error(`Unsupported review action "${action}"`)
  const [type, status, application_state] = values
  return { event_id: `journey:review:${requestId}`, type, status, application_state, actor, reason: comment, artifact_id: artifact.artifact_id, artifact_digest: artifact.digest,
    previous_status: review.status, resulting_status: status, source_path: artifact.path ?? artifact.source_path,
    evidence_refs: action === 'retract-change-request' ? [review.active_change_request?.event_id].filter(Boolean) : [], summary: summaryFor({ action, artifact, comment }) }
}

export function createReviewTransitionService({ artifactReader, journal, projection, reservations, hooks = {} }) {
  const artifactState = async artifactId => {
    const artifact = await artifactReader.inventoryPreview(artifactId)
    const events = (await journal.read()).filter(event => event.artifact_id === artifactId)
    const review = deriveReviewState({ artifact, events })
    return { artifact, events, review }
  }
  const transition = async (artifactId, input) => {
    const comment = required(input.comment)
    const request = { ...input, comment }
    const validateCurrent = async ({ read } = {}) => {
      const artifact = await artifactReader.inventoryPreview(artifactId)
      const events = read ? (await read()).filter(event => event.artifact_id === artifactId) : (await journal.read()).filter(event => event.artifact_id === artifactId)
      const review = deriveReviewState({ artifact, events })
      expected(artifact, review, input)
      if (input.action !== 'feedback' && !review.available_actions.includes(input.action)) throw stale(`Review action "${input.action}" is not available`)
      return { artifact, events, review }
    }
    const prior = await reservations.read(artifactId, input.request_id)
    if (!prior) await validateCurrent()
    const execute = async ({ read, append } = {}) => {
      const { artifact, events, review } = await validateCurrent({ read })
      const event = await (append ?? journal.append)(eventFor({ artifact, review, action: input.action, comment, actor: input.actor, requestId: input.request_id }))
      return { event, status: event.status ?? event.review_status, review: deriveReviewState({ artifact, events: [...events, event] }) }
    }
    return reservations.run(artifactId, request, async ({ record, replay, save }) => {
      if (replay) return { ...record.event, deduplicated: true }
      if (record.state === 'failed') throw Object.assign(new Error(record.error.message), { code: record.error.code })
      await hooks.afterClaim?.()
      let result = record.event
      if (!result) {
        const all = await journal.read()
        const event = all.find(candidate => candidate.event_id === `journey:review:${input.request_id}`)
        if (event) {
          const artifact = await artifactReader.inventoryPreview(artifactId)
          const events = all.filter(candidate => candidate.artifact_id === artifactId)
          result = { event, status: event.status ?? event.review_status, review: deriveReviewState({ artifact, events }) }
        }
      }
      if (!result) {
        try { result = journal.transact ? await journal.transact(execute) : await execute() } catch (error) {
          if (error.code === 'REVIEW_STALE') await save({ state: 'failed', error: { code: error.code, message: error.message } })
          throw error
        }
        await hooks.afterAppend?.()
        await save({ state: 'effect-applied', event: result })
      }
      await projection?.()
      await hooks.beforeComplete?.()
      await save({ state: 'completed', event: result })
      return result
    })
  }
  const listDecisions = async () => (await journal.read()).filter(event => ['review.approved', 'review.rejected', 'review.change-requested', 'review.promoted'].includes(event.type))
  return Object.freeze({ artifactState, transition, listDecisions })
}
