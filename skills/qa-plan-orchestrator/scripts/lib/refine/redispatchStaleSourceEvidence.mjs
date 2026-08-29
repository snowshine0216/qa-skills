// --refine evidence recapture: live simplified re-dispatches Jira then GitHub every
// operator invocation. Copy (not rename) previous artifacts; fail-closed restore on a
// failed look; frozen-bound recaptures neither. Handshake files live at run-dir root so
// leaving context/ in place cannot short-circuit runSingleAgent.
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../spawnAgents.mjs'
import { agentNameForSourceFamily } from '../spawn/agentNames.mjs'
import { buildPhase1Request } from '../promptDrafting/phase1RequestBuilders.mjs'
import { getNormalizedTaskText } from '../promptDrafting/phaseTaskPrompt.mjs'
import { normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { nowCompactTimestamp } from '../workflowState/workflowStateDefaults.mjs'
import { isFrozenBoundTask } from '../evidence/operatorExtraKeys.mjs'
import { readGeneratorStamp } from '../generator/generatorEnv.mjs'
import { readPhase1KeyInventory } from '../evidence/phase1KeyInventory.mjs'
import { selectEvidenceSourcesToRedispatch } from './evidenceRedispatchPolicy.mjs'
import { copyRefineSnapshots } from './refineEvidenceSnapshot.mjs'
import {
  clearRefineHandshakes,
  initialRecaptureRound,
  isRecaptureRoundComplete,
  readRefineRecaptureRound,
  refineHandshakePath,
  withFamilyOk,
  writeRefineRecaptureRound,
} from './refineRecaptureRound.mjs'
import { assertFrozenAllowsRecapture, evaluateGithubLook, haltFailedLook } from './refineFailedLook.mjs'
import {
  fetchRefinePhase1Tree,
  keySetFromInventory,
  needsInventoryRefresh,
  refreshRefineKeyInventory,
} from './refineInventoryRefresh.mjs'

function selectFamilies({ task, evidenceState, selectSourcesFn }) {
  const requestedSources = normalizeRequestedSourceFamilies(task.requested_source_families)
  const frozenBound = isFrozenBoundTask(task)
  const generator = readGeneratorStamp(task)
  const selected = selectSourcesFn(evidenceState, {}, { frozenBound, generator })
    .filter((family) => requestedSources.includes(family))
  assertFrozenAllowsRecapture(frozenBound, selected)
  return { frozenBound, generator, selected }
}

async function dispatchOneFamily({ sourceFamily, featureId, runDir, run, task, dispatchFn, keySet }) {
  const request = buildPhase1Request(sourceFamily, featureId, runDir, run, task, keySet)
  const outputFile = refineHandshakePath(runDir, featureId, sourceFamily)
  await dispatchFn(
    `refine-evidence-${sourceFamily}-${featureId}`,
    getNormalizedTaskText(request),
    outputFile,
    { phaseId: 'refine', agentName: agentNameForSourceFamily(sourceFamily) },
  )
}

async function afterFamilyDispatch({ sourceFamily, runDir, featureId, selected, ts }) {
  if (sourceFamily !== 'github') return
  const look = await evaluateGithubLook({ runDir, featureId })
  if (!look.ok) {
    await haltFailedLook({ runDir, featureId, families: selected, ts, sourceFamily })
  }
}

async function startNewRound({ runDir, featureId, selected, frozenBound, generator, task, fetchTree }) {
  const ts = nowCompactTimestamp()
  await copyRefineSnapshots(runDir, featureId, selected, ts)
  const round = initialRecaptureRound(ts, selected)
  await writeRefineRecaptureRound(runDir, featureId, round)
  await clearRefineHandshakes(runDir, featureId, selected)
  if (!needsInventoryRefresh(frozenBound, generator, selected)) return { round, keySet: {} }
  try {
    const inventory = await refreshRefineKeyInventory({ featureId, runDir, task, fetchTree })
    return { round, keySet: keySetFromInventory(inventory) }
  } catch (err) {
    if (err instanceof OrchestratorSpawnSignal) throw err
    await haltFailedLook({ runDir, featureId, families: selected, ts, sourceFamily: 'jira', cause: err })
  }
}

async function loadRound({ runDir, featureId, selected, frozenBound, generator, task, fetchTree }) {
  const existing = await readRefineRecaptureRound(runDir, featureId)
  if (isRecaptureRoundComplete(existing)) return { skip: true }
  if (existing) {
    const inventory = await readPhase1KeyInventory({ featureId, runDir })
    return { skip: false, round: existing, keySet: keySetFromInventory(inventory) }
  }
  const started = await startNewRound({ runDir, featureId, selected, frozenBound, generator, task, fetchTree })
  return { skip: false, ...started }
}

async function recaptureFamilies({ selected, round, keySet, featureId, runDir, run, task, dispatchFn }) {
  let current = round
  for (const sourceFamily of selected) {
    if (current.families?.[sourceFamily] === 'ok') continue
    try {
      await dispatchOneFamily({ sourceFamily, featureId, runDir, run, task, dispatchFn, keySet })
    } catch (err) {
      if (err instanceof OrchestratorSpawnSignal) throw err
      await haltFailedLook({ runDir, featureId, families: selected, ts: current.ts, sourceFamily, cause: err })
    }
    await afterFamilyDispatch({ sourceFamily, runDir, featureId, selected, ts: current.ts })
    current = withFamilyOk(current, sourceFamily, selected)
    await writeRefineRecaptureRound(runDir, featureId, current)
  }
}

export async function redispatchStaleSourceEvidence({ featureId, runDir, task, run }, deps = {}) {
  const {
    dispatchFn = runSingleAgent,
    fetchTree = fetchRefinePhase1Tree,
    selectSourcesFn = selectEvidenceSourcesToRedispatch,
  } = deps
  const evidenceState = await readJson(join(runDir, 'context', `evidence_state_${featureId}.json`), null)
  if (!evidenceState) return { redispatched: [] }
  const { frozenBound, generator, selected } = selectFamilies({ task, evidenceState, selectSourcesFn })
  if (selected.length === 0) return { redispatched: [] }
  const loaded = await loadRound({ runDir, featureId, selected, frozenBound, generator, task, fetchTree })
  if (loaded.skip) return { redispatched: [] }
  await recaptureFamilies({
    selected, round: loaded.round, keySet: loaded.keySet, featureId, runDir, run, task, dispatchFn,
  })
  return { redispatched: selected }
}
