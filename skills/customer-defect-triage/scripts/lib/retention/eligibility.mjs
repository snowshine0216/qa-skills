import { HOLD_KINDS, UNRESOLVED_KINDS, reachedHorizon } from './policy.mjs'
import { quarantineArtifact } from './quarantine.mjs'

const named = (hold, artifact) =>
  hold.artifactId === artifact.id || (hold.artifactIds ?? []).includes(artifact.id)

export const isHoldClass = (artifact) =>
  UNRESOLVED_KINDS.includes(artifact.kind) || artifact.uncertain === true

export const hasActiveHold = (artifact, holds) => (holds ?? []).some((hold) =>
  HOLD_KINDS.includes(hold.kind) && hold.resolved !== true && named(hold, artifact))

export const eligibleForDeletion = ({ artifact, now, holds }) => {
  if (isHoldClass(artifact) || hasActiveHold(artifact, holds)) return false
  if (quarantineArtifact(artifact).required) return false
  return reachedHorizon(artifact, now)
}
