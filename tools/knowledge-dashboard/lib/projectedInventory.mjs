import { isRetrievalEligible, visibleStatus } from './knowledgeInventory.mjs'

const key = ({ artifact_id, artifact_digest, digest }) => `${artifact_id}\u0000${artifact_digest ?? digest}`
const mergeEvidence = (artifact, review) => Object.freeze([
  ...new Set([...(artifact.evidence_refs ?? []), ...(review?.evidence_refs ?? [])]),
])

export const createProjectionIndex = records => new Map(
  (records ?? []).map(record => [key(record), Object.freeze({ ...record })]),
)

export const projectInventory = (artifacts, records) => {
  const index = createProjectionIndex(records)
  return Object.freeze(artifacts.map(artifact => {
    const baseStatus = visibleStatus(artifact)
    const review = index.get(key(artifact))
    const status = review?.projected_status ?? baseStatus
    const projected = {
      ...artifact,
      base_status: baseStatus,
      status,
      latest_reason: review?.comment ?? null,
      review_actor: review?.actor ?? null,
      review_updated_at: review?.updated_at ?? null,
      evidence_refs: mergeEvidence(artifact, review),
    }
    return Object.freeze({ ...projected, searchable: isRetrievalEligible(projected) })
  }))
}
