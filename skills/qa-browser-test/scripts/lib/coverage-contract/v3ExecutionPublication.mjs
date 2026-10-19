import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { recordStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { ensureScreenshotStages } from '../unit-commit/screenshotDispatchPrep.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { publishExecutionManifest } from '../dispatch-control/executionManifestPublication.mjs'

function accountForEntry(entry, lanePreparation) {
  const username = entry.laneSession
    ? lanePreparation.authentication?.lanes?.find((lane) => lane.session === entry.laneSession)?.user
    : lanePreparation.envInfo.QA_LIBRARY_DEFAULT_USER
  if (typeof username !== 'string' || username.trim() === '') {
    throw new Error(`coverage-contract v3 dispatch ${entry.scenario.id} is missing authenticated account identity`)
  }
  return username
}
async function recordV3Dispatches(runDir, entries, manifest, manifestPath, parallel, lanePreparation, commitClaim) {
  await recordStageDispatches(runDir, manifest.requests.map((request, index) => ({
    stage: 'execution_v3', unit_kind: 'scenario', unit_id: entries[index].scenario.id,
    generation: entries[index].generation, output_path: dispatchOf(request).args.output_file,
    session: dispatchOf(request).env.QA_BROWSER_PW_SESSION,
    account_username: accountForEntry(entries[index], lanePreparation), parallel,
    session_owner_dir: entries[index].sessionOwnerDir, manifest_path: manifestPath,
    request_index: index, ...dispatchLedgerEvidence(runDir, request),
  })), { commitClaim })
}
export async function publishV3Execution({ runDir, entries, manifest, manifestPath,
  parallel, lanePreparation, envInfo, sessionOwnerDir }) {
  assertRequiredEnv(manifest, process.env)
  await ensureScreenshotStages({ sessionOwnerDir, runDir, kind: 'scenario',
    unitIds: entries.map((entry) => entry.scenario.id) })
  await publishExecutionManifest({ runDir, manifestPath, manifest,
    unitIds: entries.map((entry) => entry.scenario.id),
    authentication: hasRequiredLibraryPolicy(envInfo) ? lanePreparation.authentication : null,
    record: (claim) => recordV3Dispatches(runDir, entries, manifest, manifestPath, parallel, lanePreparation, claim) })
}
