import { freezeCheckpointAttemptAuthority } from './checkpointAttemptAuthority.mjs'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readJson, nowIso, parseJsonNamed } from '../../../../../lib/json-io.mjs'
import { appendObjectStartEvent, appendScenarioStartEvent, appendSpawnEvent, readEvents } from './eventsLogger.mjs'
import { countFindings, writeFindingsBeforeCache } from './findingsTracker.mjs'
import {
  attemptResultPath, auxiliaryContainerDir, objectContainerDir, scenarioContainerDir,
  unitResultPath, unitScreenshotsDir,
} from './unitContainer.mjs'
import { traceUnitDispatch } from '../trace/unitTrace.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { clearStagedScreenshots as defaultClearStagedScreenshots, screenshotHopPaths } from './screenshotHop.mjs'
import { runAfterLifecycleEffects } from '../dispatch-control/lifecycleEffectBoundary.mjs'
import { assertUnitAdmission } from '../execution-control/scopedAdmission.mjs'
import { withCommitLock } from './commitLock.mjs'
import { drainCheckpoints } from '../execution-control/controllerRepository.mjs'
function requestUnitId(request) {
  return dispatchOf(request).env?.QA_BROWSER_UNIT_ID
}
function assertOutputPathOwned({ runDir, kind, unitId, attempt, subagent, outputPath }) {
  if (outputPath === undefined || (kind === 'object' && subagent === 'qa-standalone-file-creator')) return
  const containerDir = kind === 'object' ? objectContainerDir(runDir, unitId)
    : kind === 'auxiliary' ? auxiliaryContainerDir(runDir, unitId)
      : scenarioContainerDir(runDir, unitId)
  const ownedPaths = new Set([
    unitResultPath(containerDir), attemptResultPath(runDir, kind, unitId, attempt),
  ])
  if (ownedPaths.has(outputPath)) return
  throw new Error(
    `Dispatch output path for ${kind} ${unitId} generation ${attempt} is not canonical or attempt-owned: ${outputPath}`,
  )
}
function correlationError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}
async function readManifestRequests(manifestPath) {
  if (!manifestPath) {
    throw correlationError('DISPATCH_MANIFEST_REQUIRED', 'Dispatch manifest path is required before marking a launch')
  }
  let raw
  try {
    raw = await readFile(manifestPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw correlationError('DISPATCH_MANIFEST_NOT_FOUND', `Dispatch manifest ${manifestPath} does not exist`)
    }
    throw error
  }
  const manifest = parseJsonNamed(raw, manifestPath)
  return Array.isArray(manifest?.requests) ? manifest.requests : []
}

function outputPathFromManifest(manifestPath, requests, unitId, attempt, expectedAgent) {
  const identityMatches = requests.filter((candidate) => (
    requestUnitId(candidate) === unitId && candidate.generation === attempt
  ))
  const matches = identityMatches.filter((candidate) => dispatchOf(candidate).agentName === expectedAgent)
  if (typeof expectedAgent !== 'string' || expectedAgent.length === 0 || (matches.length === 0 && identityMatches.length > 0)) {
    const actualAgents = [...new Set(identityMatches.map((candidate) => dispatchOf(candidate).agentName))]
      .filter(Boolean).sort().join(', ') || '<missing>'
    throw correlationError(
      'DISPATCH_MANIFEST_AGENT_MISMATCH',
      `Dispatch subagent ${expectedAgent || '<missing>'} does not match manifest agent ${actualAgents}`,
    )
  }
  if (matches.length > 1) {
    throw new Error(
      `Dispatch manifest ${manifestPath} is ambiguous: ${matches.length} requests match ${unitId} at generation ${attempt}`,
    )
  }
  const [request] = matches
  if (!request) {
    throw new Error(
      `Dispatch manifest ${manifestPath} has no request for ${unitId} at generation ${attempt}`,
    )
  }
  const outputPath = dispatchOf(request).args?.output_file
  if (outputPath !== undefined && (typeof outputPath !== 'string' || outputPath.length === 0)) {
    throw new Error(
      `Dispatch manifest ${manifestPath} request for ${unitId} at generation ${attempt} lacks args.output_file`,
    )
  }
  return {
    outputPath,
    agentName: dispatchOf(request).agentName,
    screenshotWriteDir: dispatchOf(request).env?.QA_BROWSER_SCREENSHOT_DIR,
    checkpointPresentationSha256: request.checkpoint_presentation_sha256, checkpointSnapshotSha256: request.checkpoint_snapshot_sha256,
  }
}

function exactClassicScreenshotWriteDir({ runDir, kind, unitId, correlation }) {
  if (kind !== 'scenario' || !correlation?.screenshotWriteDir) return null
  const { screenshotWriteDir } = correlation
  const sessionOwnerDir = dirname(dirname(screenshotWriteDir))
  const expected = screenshotHopPaths({ sessionOwnerDir, runDir, kind, unitId }).writeDir
  if (screenshotWriteDir !== expected) {
    throw new Error(
      `Dispatch screenshot path for ${kind} ${unitId} is not owned by its exact session owner: ${screenshotWriteDir}`,
    )
  }
  return screenshotWriteDir
}

async function resolveDispatchCorrelation(input) {
  const { runDir, kind, unitId, attempt, subagent, manifestPath, outputPath } = input
  const requests = await readManifestRequests(manifestPath)
  const manifestCorrelation = outputPathFromManifest(manifestPath, requests, unitId, attempt, subagent)
  if (outputPath !== undefined && outputPath !== manifestCorrelation.outputPath) {
    throw correlationError('DISPATCH_MANIFEST_OUTPUT_MISMATCH',
      `Dispatch output path ${outputPath} does not match manifest output ${manifestCorrelation.outputPath}`)
  }
  const correlatedOutputPath = outputPath ?? manifestCorrelation?.outputPath
  assertOutputPathOwned({
    runDir, kind, unitId, attempt,
    subagent: manifestCorrelation?.agentName ?? subagent,
    outputPath: correlatedOutputPath,
    checkpointPresentationSha256: manifestCorrelation.checkpointPresentationSha256, checkpointSnapshotSha256: manifestCorrelation.checkpointSnapshotSha256,
  })
  return {
    outputPath: correlatedOutputPath,
    checkpointPresentationSha256: manifestCorrelation.checkpointPresentationSha256, checkpointSnapshotSha256: manifestCorrelation.checkpointSnapshotSha256,
    screenshotWriteDir: exactClassicScreenshotWriteDir({
      runDir, kind, unitId, correlation: manifestCorrelation,
    }),
  }
}

export async function assertMarkMayLaunch(input) {
  const aggregate = input.aggregateDispatchOutcome
  if ((aggregate.termination_required ?? []).length === 0) return
  const error = new Error('TERMINATION_REQUIRED: dispatch mark suppressed by global fence')
  error.code = 'TERMINATION_REQUIRED'
  error.termination_required = aggregate.termination_required
  throw error
}

export async function markUnitDispatchedClaimed({
  runDir, kind, unitId, subagent, manifestPath, attempt, session, outputPath,
  clearStagedScreenshots = defaultClearStagedScreenshots, commitClaim,
} = {}) {
  const protocolUnitKind = kind === 'object' && subagent === 'qa-standalone-file-creator'
    ? 'standalone_file' : kind
  const correlation = await resolveDispatchCorrelation({
    runDir, kind, unitId, subagent, manifestPath, attempt, outputPath,
  })
  const objectLike = kind === 'object' || kind === 'auxiliary'
  const alreadyBooked = (await readEvents(runDir)).some((event) => (
    event.kind === (objectLike ? 'object_start' : 'scenario_start') &&
    (!objectLike || (event.unit_kind ?? 'object') === protocolUnitKind) &&
    event.attempt === attempt && (event.id ?? event.scenario_id ?? event.object_name) === unitId
  ))
  if (!alreadyBooked && correlation.screenshotWriteDir) {
    await clearStagedScreenshots({ writeDir: correlation.screenshotWriteDir })
  }
  const containerDir = kind === 'object' ? objectContainerDir(runDir, unitId)
    : kind === 'auxiliary' ? auxiliaryContainerDir(runDir, unitId)
      : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })
  await mkdir(unitScreenshotsDir(containerDir), { recursive: true })
  const run = await readJson(join(runDir, 'run.json'), null)
  const stRunDir = run?.strategy_test_run_dir
  if (stRunDir) {
    const before = await countFindings(stRunDir)
    await writeFindingsBeforeCache(containerDir, before)
  }
  if (kind === 'scenario') await freezeCheckpointAttemptAuthority({ runDir, kind, unitId, attempt, generation: attempt, requireProposed: true, proposedPresentationSha256: correlation.checkpointPresentationSha256, proposedSnapshotSha256: correlation.checkpointSnapshotSha256 })
  const stage = kind === 'object' ? 'object_creation' : 'execution'
  const ts = nowIso()
  if (objectLike) {
    await appendObjectStartEvent(runDir, {
      stage, attempt, object_name: unitId, timestamp: ts, session,
      outputPath: correlation.outputPath,
      unitKind: protocolUnitKind,
    }, { commitClaim })
  } else {
    await appendScenarioStartEvent(runDir, {
      stage, attempt, scenario_id: unitId, timestamp: ts, outputPath: correlation.outputPath,
    }, { commitClaim })
  }
  await appendSpawnEvent(runDir, { stage, attempt, subagent, unit_id: unitId, manifest_path: manifestPath, timestamp: ts }, { commitClaim })
  if (kind !== 'auxiliary') await traceUnitDispatch(runDir, { kind, unitId, generation: attempt })
}

export function markUnitDispatched(input) {
  return runAfterLifecycleEffects(input, async (claim, aggregate) => {
    const claimed = { ...input, dispatchAdvanceClaim: claim,
      aggregateDispatchOutcome: aggregate }
    await assertMarkMayLaunch(claimed)
    return withCommitLock(input.runDir, async (commitClaim) => {
      await drainCheckpoints(input.runDir, { commitClaim })
      await assertUnitAdmission(input.runDir, input.unitId, input.kind)
      return markUnitDispatchedClaimed({ ...claimed, commitClaim })
    })
  })
}
