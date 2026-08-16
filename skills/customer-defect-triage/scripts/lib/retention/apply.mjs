import { createDeletionManifest } from './deletion-manifest.mjs'
import { eligibleForDeletion } from './eligibility.mjs'
import { RETENTION_HORIZONS } from './policy.mjs'
import { quarantineArtifact } from './quarantine.mjs'

const diskState = (diskPressure) => {
  const active = diskPressure === true || diskPressure?.active === true
  return {
    health: active ? 'degraded' : 'ok',
    acceptNewWork: !active,
    policyShortened: false,
  }
}

const classify = (artifact, now, holds) => {
  const quarantine = quarantineArtifact(artifact)
  if (quarantine.required) return { artifact, outcome: 'quarantine', quarantine }
  if (eligibleForDeletion({ artifact, now, holds })) return { artifact, outcome: 'delete' }
  return { artifact, outcome: 'keep' }
}

export const applyRetention = (input) => {
  const artifacts = input.artifacts ?? []
  const holds = input.holds ?? []
  const classified = artifacts.map((artifact) => classify(artifact, input.now, holds))
  const reduction = {
    now: input.now,
    kept: classified.filter((row) => row.outcome === 'keep').map((row) => row.artifact),
    eligible: classified.filter((row) => row.outcome === 'delete').map((row) => row.artifact),
    quarantined: classified.filter((row) => row.outcome === 'quarantine')
      .map((row) => ({ id: row.artifact.id, findings: row.quarantine.findings })),
    retentionHorizons: RETENTION_HORIZONS,
    ...diskState(input.diskPressure),
  }
  const manifest = createDeletionManifest(reduction)
  const written = typeof input.appendManifest === 'function' ? input.appendManifest(manifest) : manifest
  return { ...reduction, manifest: written }
}
