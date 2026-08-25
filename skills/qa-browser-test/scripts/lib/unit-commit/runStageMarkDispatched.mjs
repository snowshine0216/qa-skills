import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, nowIso, parseJsonNamed } from '../../../../../lib/json-io.mjs'
import { appendObjectStartEvent, appendScenarioStartEvent, appendSpawnEvent } from './eventsLogger.mjs'
import { countFindings, writeFindingsBeforeCache } from './findingsTracker.mjs'
import {
  attemptResultPath, objectContainerDir, scenarioContainerDir, unitResultPath, unitScreenshotsDir,
} from './unitContainer.mjs'
import { traceUnitDispatch } from '../trace/unitTrace.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

function requestUnitId(request) {
  return dispatchOf(request).env?.QA_BROWSER_UNIT_ID
}

function assertOutputPathOwned({ runDir, kind, unitId, attempt, subagent, outputPath }) {
  if (outputPath === undefined || (kind === 'object' && subagent === 'qa-standalone-file-creator')) return
  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  const ownedPaths = new Set([
    unitResultPath(containerDir), attemptResultPath(runDir, kind, unitId, attempt),
  ])
  if (ownedPaths.has(outputPath)) return
  throw new Error(
    `Dispatch output path for ${kind} ${unitId} generation ${attempt} is not canonical or attempt-owned: ${outputPath}`,
  )
}

async function outputPathFromManifest(manifestPath, unitId, attempt) {
  if (!manifestPath) throw new Error('Dispatch manifest path is required when outputPath is not supplied')
  let raw
  try {
    raw = await readFile(manifestPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  const manifest = parseJsonNamed(raw, manifestPath)
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  const matches = requests.filter((candidate) => (
    requestUnitId(candidate) === unitId && candidate.generation === attempt
  ))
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
  if (typeof outputPath !== 'string' || outputPath.length === 0) {
    throw new Error(
      `Dispatch manifest ${manifestPath} request for ${unitId} at generation ${attempt} lacks args.output_file`,
    )
  }
  return { outputPath, agentName: dispatchOf(request).agentName }
}

async function resolveCorrelatedOutputPath(input) {
  const { runDir, kind, unitId, attempt, subagent, manifestPath, outputPath } = input
  const manifestCorrelation = outputPath === undefined
    ? await outputPathFromManifest(manifestPath, unitId, attempt)
    : null
  if (manifestCorrelation && manifestCorrelation.agentName !== subagent) {
    throw new Error(
      `Dispatch subagent ${subagent} does not match manifest agent ${manifestCorrelation.agentName}`,
    )
  }
  const correlatedOutputPath = outputPath ?? manifestCorrelation?.outputPath
  assertOutputPathOwned({
    runDir, kind, unitId, attempt,
    subagent: manifestCorrelation?.agentName ?? subagent,
    outputPath: correlatedOutputPath,
  })
  return correlatedOutputPath
}

export async function markUnitDispatched({
  runDir, kind, unitId, subagent, manifestPath, attempt, session, outputPath,
}) {
  const correlatedOutputPath = await resolveCorrelatedOutputPath({
    runDir, kind, unitId, subagent, manifestPath, attempt, outputPath,
  })
  const containerDir = kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
  await mkdir(containerDir, { recursive: true })
  await mkdir(unitScreenshotsDir(containerDir), { recursive: true })

  const run = await readJson(join(runDir, 'run.json'), null)
  const stRunDir = run?.strategy_test_run_dir
  if (stRunDir) {
    const before = await countFindings(stRunDir)
    await writeFindingsBeforeCache(containerDir, before)
  }

  const stage = kind === 'object' ? 'object_creation' : 'execution'
  const ts = nowIso()
  if (kind === 'object') {
    await appendObjectStartEvent(runDir, {
      stage, attempt, object_name: unitId, timestamp: ts, session,
      outputPath: correlatedOutputPath,
    })
  } else {
    await appendScenarioStartEvent(runDir, {
      stage, attempt, scenario_id: unitId, timestamp: ts, outputPath: correlatedOutputPath,
    })
  }
  await appendSpawnEvent(runDir, { stage, attempt, subagent, unit_id: unitId, manifest_path: manifestPath, timestamp: ts })

  // B2's dispatch hook lives HERE and not in dispatchBatch's booking loop,
  // although the plan named that file: this is the one function BOTH dispatch
  // paths go through (batch/dispatchBatch.mjs and
  // unit-commit/runStageSubCommands.mjs), so hooking the caller would have left
  // every serially-dispatched unit untraced. `attempt` here is the unit's
  // GENERATION — the same number events.jsonl books above — which is why it is
  // passed as `generation` and the trace resolves the stage attempt itself.
  await traceUnitDispatch(runDir, { kind, unitId, generation: attempt })
}
