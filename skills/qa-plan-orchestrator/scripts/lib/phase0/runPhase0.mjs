// Batch-8 extraction from runPhase.mjs: phase 0 (runtime setup). Moved, then
// split into helpers purely to satisfy the 50-line function limit — no
// behavior change, no reordering. See scripts/test/phase0/runPhase0.test.mjs
// and scripts/test/runPhaseCli.smoke.test.mjs / cliMatrix.runPhase.test.mjs
// for the subprocess-level coverage this still needs to go through
// runPhase.mjs's CLI dispatcher.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { recordNonLlmUsage } from '../../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { stampStartProvenance } from '../../../../../lib/run-trace/stampProvenance.mjs'
import { classifyReportState } from '../workflowState/draftDiscovery.mjs'
import { isActiveStatus } from '../workflowState/phaseOrder.mjs'
import { applyRequestModel } from '../workflowState/requestModel.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import { applyFigmaUrlSeed } from '../workflowState/workflowStateDefaults.mjs'
import { updateRequestFulfillmentForPhase } from '../workflowState/requestFulfillmentTracking.mjs'
import { resolveRequestedSources } from '../runtimeSetup/runtimeEnv.mjs'
import { copyFixtures, loadManifest, validateManifest } from '../eval/evalFixtures.mjs'
import { buildEvidenceStateDocument } from '../risk/evidenceStateContract.mjs'
import { applySeedConfluenceUrl } from './confluenceUrlSeed.mjs'
import { captureOperatorRequest } from './operatorRequestCapture.mjs'
import { applyDesignSeedDecision } from './designSeedGate.mjs'
import { applyFeatureDecisionGate } from './featureDecisionGate.mjs'
import { assertSupportOnlyMode, writePhase0RequestArtifacts } from './phase0RequestArtifacts.mjs'
import {
  carryEvidenceForward,
  createPhase0Providers,
  replayFrozenWikiKnowledge,
} from './phase0BacktestProviders.mjs'

// reindexKnowledgeCatalog + refreshAndPromoteKnowledge live in
// ./knowledgeRefresh.mjs (module size ratchet) — import them from there.

export async function runPhase0(featureId, runDir, dependencies = {}) {
  const providers = createPhase0Providers(dependencies)
  const frozenRuntime = await providers.readFrozenRuntime({ runDir })
  const fixtureDir = process.env.EVAL_FIXTURES_DIR
  if (fixtureDir) {
    assertNoFrozenEvalCoexistence(frozenRuntime)
    await runPhase0EvalFixtureBypass(featureId, runDir, fixtureDir)
    return
  }

  const state = await loadAndPreparePhase0State(featureId, runDir)
  const { task, run } = state

  // Gate before knowledge work; a URL answer seeds the Confluence source family.
  await applyDesignSeedDecision({ featureId, runDir, task })

  // Ask-once feature decision (#959): halt here, before any later phase, when
  // the feature has no decided answer. Frozen replays carry their own decision.
  if (!frozenRuntime) await applyFeatureDecisionGate({ featureId, runDir, state })

  // Backtest carry-forward (--reuse-evidence-from). Runs before the source
  // families are resolved, so a family whose artifacts arrive here is simply
  // already satisfied when phase 1 builds its agent list.
  await carryEvidenceForward({ featureId, runDir, task, run })

  // Task 2 (GitHub default-on): resolveRequestedSources guarantees 'github' is present
  // alongside whatever else task.json names — GitHub change-impact evidence is now a
  // default source, not an opt-in family a caller had to request explicitly.
  const requestedSources = resolveRequestedSources({ requested: task.requested_source_families })

  // Catalog refresh + draft promotion BEFORE wiki retrieval, so this run reads a
  // freshly reindexed and promoted knowledge base. Replaces the former Phase 4.5
  // reindex preflight. May throw OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST)
  // when a draft needs an LLM merge — that propagates by design.
  await providers.refreshKnowledge(featureId, runDir)

  await providers.retrieveWiki({
    featureId, runDir, task, run,
    ...(frozenRuntime ? { frozenProvider: replayFrozenWikiKnowledge(frozenRuntime) } : {}),
    ...(dependencies.wikiLiveDependencies ? { liveDependencies: dependencies.wikiLiveDependencies } : {}),
  })

  const runtimeSetup = await finalizeRuntimeSetup({
    featureId, runDir, state, requestedSources, frozenRuntime,
    buildLiveRuntimeSetup: providers.buildLiveRuntimeSetup,
    buildFrozenRuntimeSetup: providers.buildFrozenRuntimeSetup,
  })
  if (!runtimeSetup.ok) {
    throw new Error(`PHASE_0_BLOCKED: ${runtimeSetup.failures.join('; ')}`)
  }
  await recordNonLlmUsage('phase0', 1, runDir)
  console.log('PHASE_0_COMPLETE')
}

function assertNoFrozenEvalCoexistence(frozenRuntime) {
  if (frozenRuntime) throw new Error('FROZEN_EVIDENCE_BINDING_INTEGRITY: frozen runtime cannot coexist with EVAL_FIXTURES_DIR')
}

async function loadAndPreparePhase0State(featureId, runDir) {
  const state = await loadState(featureId, runDir)
  const { task, run } = state
  applyRunProvenance(run)
  await captureOperatorRequest(task, run)
  prepareTaskForPhase0(task, featureId)
  await saveState(state)
  return state
}

// EVAL_FIXTURES_DIR bypass — split out of runPhase0 (batch-8) purely to
// bring it under the 50-line function limit.
async function runPhase0EvalFixtureBypass(featureId, runDir, fixtureDir) {
  const { ok, failures } = await validateManifest(fixtureDir)
  if (!ok) throw new Error(`EVAL_FIXTURES_INCOMPLETE: ${failures.join('; ')}`)
  const manifest = await loadManifest(fixtureDir)
  await copyFixtures(fixtureDir, runDir, manifest.files.map((f) => f.path))
  const state = await loadState(featureId, runDir)
  state.run.eval_mode = true
  state.run.eval_fixtures_dir = fixtureDir
  await saveState(state)
  await recordNonLlmUsage('phase0', 1, runDir)
  console.log('PHASE_0_COMPLETE')
}

// Stamps version_at_start / git_sha / flags. Phase7 stamps version_at_finalize
// and the version_drifted tag; both ends are needed because VERSION bumps
// several times a day and NON-MONOTONICALLY (2026-07-24 alone went
// 0.15.49 -> 0.15.51 -> 0.15.49 -> 0.15.52.0), so a single stamp names a
// version the run only partly ran under.
//
// Stamped once, at the run's real start: a --resume re-entry must not restamp
// the version the resume happens to see. Provenance never fails a run — the
// readers under it degrade to null rather than throwing.
export function applyRunProvenance(run) {
  if (run.version_at_start !== undefined) return run
  const flags = String(process.env.FQPO_RUN_FLAGS || '').trim().split(/\s+/).filter(Boolean)
  return stampStartProvenance(run, { mainRoot: resolveMainRepoRoot(), argv: flags })
}

// Seed-value application + guard checks. Split out of runPhase0 (batch-8)
// purely to bring it under the 50-line function limit.
function prepareTaskForPhase0(task, featureId) {
  applySeedConfluenceUrl(task, process.env.FQPO_SEED_CONFLUENCE_URL)
  const seededTask = applyFigmaUrlSeed(task, process.env.FQPO_SEED_FIGMA_URL)
  if (seededTask !== task) task.seed_figma_url = seededTask.seed_figma_url
  const localManifest = String(process.env.FQPO_FIGMA_FRAMES_MANIFEST || '').trim()
  if (localManifest) task.provided_figma_frames_manifest = localManifest
  applyRequestModel(task, featureId)
  assertSupportOnlyMode(task)
  const nextRunKey = String(process.env.FQPO_RUN_KEY || task.run_key || '').trim()
  if (nextRunKey && task.run_key && nextRunKey !== task.run_key && isActiveStatus(task.overall_status)) {
    throw new Error(`CONCURRENT_RUN_BLOCKED: active run ${task.run_key} detected; resolve it before starting a new run`)
  }
}

// Task 2 (change-impact evidence): emits the Phase 0 slice of evidence_state_<KEY>.json
// — a tool/auth-reachability classification per requested source family (real content
// classification, e.g. legitimately_empty vs pre_implementation vs unavailable from an
// actual GitHub search, happens later in Phase 1 / on --refine and is not this file's
// job). I/O edge: buildEvidenceStateDocument does the pure shaping.
async function writeEvidenceStateArtifact({ contextDir, featureId, generatedAt, setupEntries }) {
  const document = buildEvidenceStateDocument({ featureId, generatedAt, setupEntries })
  await writeFile(
    join(contextDir, `evidence_state_${featureId}.json`),
    `${JSON.stringify(document, null, 2)}\n`,
    'utf8'
  )
}

// Runtime setup + request-fulfillment bookkeeping + persistence. Split out
// of runPhase0 (batch-8) purely to bring it under the 50-line function
// limit. Returns the runtimeSetup result so the caller can gate on `.ok`.
async function finalizeRuntimeSetup({ featureId, runDir, state, requestedSources, frozenRuntime = null, buildLiveRuntimeSetup, buildFrozenRuntimeSetup: buildFrozenSetup }) {
  const { task, run } = state
  const contextDir = join(runDir, 'context')
  const buildSetup = frozenRuntime ? buildFrozenSetup : buildLiveRuntimeSetup
  const runtimeSetup = await buildSetup(featureId, requestedSources, contextDir, {
    supportingIssuePolicy: task.supporting_issue_policy,
    deepResearchPolicy: task.deep_research_policy,
    supportingIssueKeys: task.supporting_issue_keys,
    seedConfluenceUrl: task.seed_confluence_url,
    ...(frozenRuntime ? { runtime: frozenRuntime } : {}),
  })
  task.has_supporting_artifacts = Boolean(runtimeSetup.has_supporting_artifacts)
  run.has_supporting_artifacts = Boolean(runtimeSetup.has_supporting_artifacts)

  const hasSupportingIssues = normalizeIssueKeys(task.supporting_issue_keys).length > 0
  const hasDeepResearch = Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0
  if (!hasSupportingIssues && !hasDeepResearch) {
    console.log(
      'COVERAGE_WARNING: task.json has no supporting_issue_keys and no deep_research_topics. ' +
      'QA plan coverage will be based solely on primary source artifacts. ' +
      'Consider adding a supporting issue (prior release of same feature) and deep research topics to improve coverage depth.'
    )
  }

  task.report_state = await classifyReportState(runDir)
  task.current_phase = 'phase_0_runtime_setup'
  task.requested_source_families = requestedSources
  task.overall_status = runtimeSetup.ok ? 'in_progress' : 'blocked'
  run.runtime_setup_generated_at = new Date().toISOString()
  await writeEvidenceStateArtifact({
    contextDir, featureId, generatedAt: run.runtime_setup_generated_at, setupEntries: runtimeSetup.setup_entries,
  })
  await writePhase0RequestArtifacts(featureId, runDir, task, run)
  await updateRequestFulfillmentForPhase(state, 'phase0', [])

  await saveState(state)
  return runtimeSetup
}
