// Batch-8 extraction from runPhase.mjs: phase 0 (runtime setup). Moved, then
// split into helpers purely to satisfy the 50-line function limit — no
// behavior change, no reordering. See scripts/test/phase0/runPhase0.test.mjs
// and scripts/test/runPhaseCli.smoke.test.mjs / cliMatrix.runPhase.test.mjs
// for the subprocess-level coverage this still needs to go through
// runPhase.mjs's CLI dispatcher.
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { recordNonLlmUsage } from '../../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { resolveBridge } from '../../../../../lib/spawn-bridge.mjs'
import { classifyReportState } from '../workflowState/draftDiscovery.mjs'
import { isActiveStatus } from '../workflowState/phaseOrder.mjs'
import { applyRequestModel } from '../workflowState/requestModel.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import { applyFigmaUrlSeed } from '../workflowState/workflowStateDefaults.mjs'
import { updateRequestFulfillmentForPhase } from '../workflowState/requestFulfillmentTracking.mjs'
import { buildRuntimeSetup, resolveRequestedSources } from '../runtimeSetup/runtimeEnv.mjs'
import { isKnowledgePromoteEnabled } from '../knowledge/knowledgePromoteEnv.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { copyFixtures, loadManifest, validateManifest } from '../eval/evalFixtures.mjs'
import { buildEvidenceStateDocument } from '../risk/evidenceStateContract.mjs'
import { applySeedConfluenceUrl } from './confluenceUrlSeed.mjs'
import { assertSupportOnlyMode, writePhase0RequestArtifacts } from './phase0RequestArtifacts.mjs'
import { retrieveWikiKnowledge } from './wikiKnowledgeRetrieval.mjs'

// In-process catalog rebuild (no subprocess). Returns the indexed article count.
export async function reindexKnowledgeCatalog(knowledgeDir) {
  const { buildCatalog } = await import('../../../../strategy-knowledge/scripts/lib/catalog/catalogBuilder.mjs')
  const { writeCatalogAndIndex } = await import('../../../../strategy-knowledge/scripts/lib/catalog/catalogWriter.mjs')
  const { catalog } = await buildCatalog(knowledgeDir)
  writeCatalogAndIndex(knowledgeDir, catalog)
  return catalog.entries.length
}

// Phase 0 (Fix 1): reindex the knowledge catalog and promote pending domain/
// operational drafts into the reviewed base BEFORE wiki retrieval, so this run
// reads a freshly curated KB. Replaces the former Phase 4.5 reindex preflight.
//
// Reindex is always best-effort and non-fatal. Promotion dispatches the
// qa-wiki-compiler subagent, so it runs only under SPAWN_BRIDGE=orchestrator
// (skipped in tests / inline bridges) and can be disabled via
// STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false. A mergeable draft makes runSingleAgent
// throw OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST; applied on --resume).
export async function refreshAndPromoteKnowledge(featureId, runDir) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
  const knowledgeDir = process.env.KNOWLEDGE_DIR || join(repoRoot, 'knowledge')
  if (!(await fileExists(knowledgeDir))) return

  try {
    const count = await reindexKnowledgeCatalog(knowledgeDir)
    console.log(`[wiki] Reindexed knowledge catalog (${count} articles)`)
  } catch (err) {
    console.log(`[wiki] Reindex skipped: ${err.message}`)
    return
  }

  if (!isKnowledgePromoteEnabled(process.env) || resolveBridge() !== 'orchestrator') return

  const { runPromotePass, buildPromoteManifest, applyPromotion } =
    await import('../../../../strategy-knowledge/scripts/lib/promote/promote.mjs')

  // One spawn/resume per mergeable draft; novel drafts are flipped in place each pass.
  for (;;) {
    const nowIso = new Date().toISOString()
    const pass = await runPromotePass({ knowledgeDir, nowIso })
    for (const slug of pass.flipped) console.log(`[wiki] Promoted novel draft to reviewed: ${slug}`)
    // Item 3.6: this is the exact auto-run trigger that fused the capability
    // article and flipped it to `reviewed`. The guard now excludes it — surface
    // the skip here too, or the exclusion is invisible at the very call site
    // where the incident happened.
    for (const line of pass.skippedCapabilityMatrix || []) console.log(`[wiki] ${line}`)
    for (const warn of pass.errors) console.log(`[wiki] Promote warning: ${warn}`)
    if (!pass.pending) break

    const { draft, target } = pass.pending
    const { prompt, outputFile } = buildPromoteManifest({ knowledgeDir, draft, target, nowIso })
    // Throws OrchestratorSpawnSignal under the orchestrator bridge when the merge
    // output is not yet present; returns the completed output once --resume re-enters.
    await runSingleAgent(`promote-${draft.slug}`, prompt, outputFile, {
      phaseId: 'phase0', agentName: 'qa-wiki-compiler', timeout: 90_000,
    })
    const llmOutput = await readFile(outputFile, 'utf8')
    const applied = await applyPromotion({ knowledgeDir, target, draft, llmOutput })
    if (applied.error) {
      console.log(`[wiki] Promote apply failed (${draft.slug}): ${applied.error}`)
      break
    }
    console.log(`[wiki] Promoted draft '${draft.slug}' into reviewed '${target.slug}'`)
    try { await reindexKnowledgeCatalog(knowledgeDir) } catch { break }
  }
}

export async function runPhase0(featureId, runDir) {
  const fixtureDir = process.env.EVAL_FIXTURES_DIR
  if (fixtureDir) {
    await runPhase0EvalFixtureBypass(featureId, runDir, fixtureDir)
    return
  }

  const state = await loadState(featureId, runDir)
  const { task, run } = state
  prepareTaskForPhase0(task, featureId)

  // Task 2 (GitHub default-on): resolveRequestedSources guarantees 'github' is present
  // alongside whatever else task.json names — GitHub change-impact evidence is now a
  // default source, not an opt-in family a caller had to request explicitly.
  const requestedSources = resolveRequestedSources({ requested: task.requested_source_families })

  // Catalog refresh + draft promotion BEFORE wiki retrieval, so this run reads a
  // freshly reindexed and promoted knowledge base. Replaces the former Phase 4.5
  // reindex preflight. May throw OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST)
  // when a draft needs an LLM merge — that propagates by design.
  await refreshAndPromoteKnowledge(featureId, runDir)

  await retrieveWikiKnowledge({ featureId, runDir, task, run })

  const runtimeSetup = await finalizeRuntimeSetup({ featureId, runDir, state, requestedSources })
  if (!runtimeSetup.ok) {
    throw new Error(`PHASE_0_BLOCKED: ${runtimeSetup.failures.join('; ')}`)
  }
  await recordNonLlmUsage('phase0', 1, runDir)
  console.log('PHASE_0_COMPLETE')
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

// Seed-value application + guard checks. Split out of runPhase0 (batch-8)
// purely to bring it under the 50-line function limit.
function prepareTaskForPhase0(task, featureId) {
  applySeedConfluenceUrl(task, process.env.FQPO_SEED_CONFLUENCE_URL)
  const seededTask = applyFigmaUrlSeed(task, process.env.FQPO_SEED_FIGMA_URL)
  if (seededTask !== task) task.seed_figma_url = seededTask.seed_figma_url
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
async function finalizeRuntimeSetup({ featureId, runDir, state, requestedSources }) {
  const { task, run } = state
  const contextDir = join(runDir, 'context')
  const runtimeSetup = await buildRuntimeSetup(featureId, requestedSources, contextDir, {
    supportingIssuePolicy: task.supporting_issue_policy,
    deepResearchPolicy: task.deep_research_policy,
    supportingIssueKeys: task.supporting_issue_keys,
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
