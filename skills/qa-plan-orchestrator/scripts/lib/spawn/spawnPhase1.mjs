// Phase-1 agent spawn dispatch — moved out of runPhase.mjs (batch-8,
// spawn/CLI domain seam). Sole caller is runSpawnPhase's phase1 branch.
// Split into buildPhase1SpawnHistory ("build agents + record spawn
// history") and finalizePhase1State ("reload state + sibling lane +
// artifact warning + save") to clear the 50-line function limit; pure
// structural split, no behavior change — spawnPhase1Agents itself performs
// the exact same sequence of awaits in the exact same order as before.
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { buildPhase1Agents } from '../promptDrafting/phase1RequestBuilders.mjs'
import { backtestStampContradictsEnv, nextBacktestStamp } from '../evidence/backtestCutoffEnv.mjs'
import { getSourceFamilyArtifactPaths, getApprovedSkillForFamily, getDisallowedToolsForFamily } from '../promptDrafting/sourceFamilyPolicy.mjs'
import { runSourceFamilyAgents } from '../spawnAgents.mjs'
import { rewritePhase1JiraRelatedIssuesArtifact } from './evalFixtureIssueFilter.mjs'
import { backfillAndRetrieveSiblings } from './siblingBackfill.mjs'
import { getJiraConfig } from '../../../../../lib/env.mjs'
import { fetchTreeMembers } from '../evidence/backtestCutoffIO.mjs'
import { preparePhase1KeyInventory } from '../evidence/phase1KeyInventory.mjs'
import { reconcileRuntimeSetupFromEvidence } from '../runtimeSetup/reconcileRuntimeSetupFromEvidence.mjs'

function jiraConfigOrNull() {
  try {
    return getJiraConfig()
  } catch {
    return null
  }
}

async function fetchPhase1Tree({ featureId, extraKeys }) {
  const config = jiraConfigOrNull()
  return config
    ? fetchTreeMembers({ featureId, extraKeys, config })
    : { members: [], failures: [{ scope: 'credentials', reason: 'jira credentials absent — cannot prepare phase-1 key inventory' }] }
}

// Builds the spawn_history entries for this round's requested source
// families (preserving unrelated history entries from prior families) —
// the bookkeeping half of spawnPhase1Agents.
async function buildPhase1SpawnHistory(featureId, state, results) {
  const requestedSources = normalizeRequestedSourceFamilies(state.task.requested_source_families)
  const existingHistory = Array.isArray(state.run.spawn_history) ? [...state.run.spawn_history] : []
  const keepHistory = existingHistory.filter((entry) => {
    const family = normalizeRequestedSourceFamilies([entry.source_family || entry.sourceFamily])
    return family.length === 0 || !requestedSources.includes(family[0])
  })
  const spawnHistory = [...keepHistory]

  for (const sourceFamily of requestedSources) {
    const result = results.find((r) => r.agentId === sourceFamily)
    spawnHistory.push({
      source_family: sourceFamily,
      approved_skill: getApprovedSkillForFamily(sourceFamily),
      artifact_paths: getSourceFamilyArtifactPaths(sourceFamily, featureId),
      status: result?.status ?? 'completed',
      disallowed_tools: getDisallowedToolsForFamily(sourceFamily),
    })
  }

  return { requestedSources, spawnHistory }
}

// Jira related-issues rewrite + sibling-plan lane + missing-artifact warning
// + save — the reload/finalize half of spawnPhase1Agents.
export async function finalizePhase1State(featureId, runDir, freshState, requestedSources, { retrieveSiblings = true } = {}) {
  await rewritePhase1JiraRelatedIssuesArtifact(featureId, runDir)

  // Sibling-plan lane (spec §3/§4) — metadata backfill + deterministic
  // sibling-plan retrieval into context/sibling_plans_<KEY>/. Best-effort:
  // any failure here must not fail phase 1 (runSiblingRetrieval itself never
  // throws, but the task.json backfill write is still wrapped defensively).
  // Skipped in eval.
  if (retrieveSiblings && !process.env.EVAL_FIXTURES_DIR) {
    try {
      const { updatedTask, manifest } = await backfillAndRetrieveSiblings(featureId, runDir, freshState, process.env)
      freshState.task = updatedTask
      console.log(`PHASE_1_SIBLING_PLANS: ${manifest.outcome} (count ${manifest.count})`)
    } catch (err) {
      console.warn(`[phase1] sibling-plan fetch skipped: ${err?.message || err}`)
    }
  }

  // Warn (non-blocking) when expected artifacts were not written by phase1 agents
  const missingArtifacts = []
  for (const sourceFamily of requestedSources) {
    const expectedPaths = getSourceFamilyArtifactPaths(sourceFamily, featureId).map((p) => join(runDir, p))
    for (const p of expectedPaths) {
      if (!(await fileExists(p))) missingArtifacts.push(p)
    }
  }
  if (missingArtifacts.length > 0) {
    console.log(
      `PHASE_1_ARTIFACT_WARNING: expected artifacts not found:\n${missingArtifacts.map((p) => `  - ${p}`).join('\n')}\nQA plan coverage will be reduced. Fix source authentication or check agent logs.`
    )
    freshState.run.missing_phase1_artifacts = missingArtifacts
  }

  await saveState(freshState)
  await reconcileRuntimeSetupFromEvidence({ featureId, runDir })
}

export async function finalizeFrozenPhase1(featureId, runDir, state, runtime) {
  const requestedSources = normalizeRequestedSourceFamilies(state.task.requested_source_families)
  for (const sourceFamily of requestedSources) {
    if (['jira', 'github', 'confluence', 'figma'].includes(sourceFamily)) {
      const files = runtime?.families?.[sourceFamily]?.files || []
      if (runtime?.families?.[sourceFamily]?.status !== 'frozen' || files.length === 0) {
        throw new Error(`FROZEN_EVIDENCE_GAP: ${sourceFamily} has no frozen selection`)
      }
    }
  }
  // Frozen bytes are the completed output of the source-family producer. Keep
  // the ordinary spawn-policy vocabulary here: postValidatePhase1 accepts only
  // terminal `completed` results, while provenance still identifies the
  // materialized frozen source through task/run.frozen_evidence.
  const { spawnHistory } = await buildPhase1SpawnHistory(featureId, state, requestedSources.map((agentId) => ({ agentId, status: 'completed' })))
  const freshState = await loadState(featureId, runDir)
  freshState.run.spawn_history = spawnHistory
  await finalizePhase1State(featureId, runDir, freshState, requestedSources, { retrieveSiblings: false })
}

// Stamp the backtest mode ONCE, and persist it BEFORE dispatch.
//
// The stamp has to land on disk here rather than on the state object the
// caller happens to hold: spawnPhase1Agents reloads state after the agents
// return, so an in-memory stamp would be dropped, and the resumed process
// would re-read live env. An operator whose shell lost FQPO_AS_OF between the
// dispatch and the resume would then finish a backtest as a normal run, with
// phase 1's key set already cut — the artifacts and the mode disagreeing, and
// nothing saying so.
async function stampBacktestMode(state) {
  if (backtestStampContradictsEnv(state.task, process.env)) {
    const stamp = state.task.backtest
    console.log(`[phase1] BACKTEST STAMP WINS: this run was dispatched with as-of ${stamp?.as_of ?? '(none)'} / exclude-defects ${stamp?.exclude_defects ? 'yes' : 'no'}; the current environment says otherwise and is being IGNORED. Start a new run to change the mode.`)
  }
  const stamped = { ...state, task: { ...state.task, backtest: nextBacktestStamp(state.task, process.env) } }
  await saveState(stamped)
  return stamped
}

export async function spawnPhase1Agents(featureId, runDir, state, { fetchTree = fetchPhase1Tree } = {}) {
  const stampedState = await stampBacktestMode(state)
  const keyInventory = await preparePhase1KeyInventory({ featureId, runDir, task: stampedState.task, fetchTree })
  const agents = await buildPhase1Agents(featureId, runDir, stampedState.run, stampedState.task, { keyInventory })
  const results = await runSourceFamilyAgents(agents, { runDir, phaseId: 'phase1' })

  const { requestedSources, spawnHistory } = await buildPhase1SpawnHistory(featureId, state, results)

  // Reload state (agents may have written task/run via other processes in future)
  const freshState = await loadState(featureId, runDir)
  freshState.run.spawn_history = spawnHistory

  await finalizePhase1State(featureId, runDir, freshState, requestedSources)
}
