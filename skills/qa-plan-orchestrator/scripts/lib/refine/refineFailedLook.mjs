import { reconcileEvidenceStateFromArtifact } from '../risk/evidenceStateArtifactIO.mjs'
import { EVIDENCE_STATES } from '../risk/evidenceStateContract.mjs'
import { LIVE_ALWAYS_RECAPTURE_FAMILIES } from './evidenceRedispatchPolicy.mjs'
import { restoreRefineSnapshots } from './refineEvidenceSnapshot.mjs'
import { clearRefineRecaptureRound } from './refineRecaptureRound.mjs'

export function frozenLiveRecaptureError() {
  return new Error(
    'This run is bound to frozen evidence; refusing live Jira/GitHub recapture. Replay the lock.',
  )
}

export function assertFrozenAllowsRecapture(frozenBound, families) {
  if (!frozenBound) return
  if (families.some((family) => LIVE_ALWAYS_RECAPTURE_FAMILIES.includes(family))) {
    throw frozenLiveRecaptureError()
  }
}

export function failedLookError(sourceFamily) {
  return new Error(
    `Refine ${sourceFamily} look failed; previous artifacts were restored. No new qa_plan_final.md.`,
  )
}

export async function haltFailedLook({ runDir, featureId, families, ts, sourceFamily, cause }) {
  await restoreRefineSnapshots(runDir, featureId, families, ts)
  await clearRefineRecaptureRound(runDir, featureId, families)
  const err = failedLookError(sourceFamily)
  if (cause) err.cause = cause
  throw err
}

export async function evaluateGithubLook({ runDir, featureId }) {
  const entry = await reconcileEvidenceStateFromArtifact({ runDir, featureId, sourceFamily: 'github' })
  if (!entry || entry.status === EVIDENCE_STATES.UNAVAILABLE) {
    return { ok: false, status: entry?.status || EVIDENCE_STATES.UNAVAILABLE }
  }
  return { ok: true, status: entry.status }
}
