#!/usr/bin/env node
import { appendFile, copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeJsonAtomic, fileExists, readJson, writeJson } from '../../../../lib/json-io.mjs'
import { buildPhase4aBreakdown } from './promptDrafting/phase4aBreakdown.mjs'
import { stripDeadFixtures } from './qaPlanGrammar/stripDeadFixtures.mjs'
import { recordNonLlmUsage } from '../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { classifyReportState, updateLatestDraftMetadata } from './workflowState/draftDiscovery.mjs'
import { isActiveStatus, isPhasePast, getNextPhaseRound } from './workflowState/phaseOrder.mjs'
import { applyRequestModel, buildRequestFulfillmentModel } from './workflowState/requestModel.mjs'
import { getSkillRoot, loadState, resolveDefaultRunDir, saveState } from './workflowState/runStateIO.mjs'
import { normalizeIssueKeys, parseExcludedIssueTypes, normalizeRequestedSourceFamilies } from './workflowState/runtimeInputNormalization.mjs'
import { appendAdvisory, appendBypassAuditLog, DEFAULT_DEEP_RESEARCH_TOPICS, nowCompactTimestamp, applyFigmaUrlSeed } from './workflowState/workflowStateDefaults.mjs'
import { buildRuntimeSetup } from './runtimeSetup/runtimeEnv.mjs'
import { buildCoverageLedgerArtifacts, collectRequiredAnalogRowIds, collectUnresolvedBlockingAnalogRowIds, collectUnresolvedPackRows, extractAnalogGateCandidates } from './coveragePreservation/coverageLedger.mjs'
import { buildWikiQueryTexts, formatWikiKnowledgeArtifact } from './knowledge/wikiHelpers.mjs'
import { convertMarkdownToXmindmark } from './xmind/xmindmarkConverter.mjs'
import { exportXMindFile } from './xmind/xmindExporter.mjs'
import { evaluateEvidenceCompleteness, evaluateSourceArtifactCompleteness } from './context/contextEvidenceCompletenessContract.mjs'
import { validateRequestFulfillmentStatus } from './context/contextRequestFulfillmentContract.mjs'
import { evaluateSpawnPolicy } from './context/contextSpawnPolicyContract.mjs'
import { writeArtifactLookup } from './artifact/artifactLookup.mjs'
import { validateAcceptanceCriteriaCoverageAudit } from './reviewContracts/acceptanceCriteriaAuditContract.mjs'
import { extractBypassEntries, getAdvisorySection } from './qaPlanGrammar/advisoryStatusGrammar.mjs'
import { validateCheckpointAudit } from './reviewContracts/checkpointAuditContract.mjs'
import { validateCheckpointDelta } from './reviewContracts/checkpointDeltaContract.mjs'
import { validateContextCoverageAudit, validateArtifactInventoryCoverage } from './context/contextCoverageAuditContract.mjs'
import { validateCoverageCompletenessLensAudit } from './coveragePreservation/coverageCompletenessLensAuditContract.mjs'
import { validateCoveragePreservationAudit, validateDraftCoveragePreservation } from './coveragePreservation/coveragePreservationContract.mjs'
import { validateExecutableSteps, validateXMindMarkHierarchy, validateNoDraftUsageSection, validateInternalStateInvariants } from './reviewContracts/executableStepsContract.mjs'
import { validateFinalLayering } from './layeringContracts/finalLayeringContract.mjs'
import { lintGestureShorthand } from './reviewContracts/gestureShorthandLint.mjs'
import { validateE2EMinimum, validateJourneySynthesisTablePresent, validateJourneySynthesisTablePreservation } from './reviewContracts/journeySynthesisContract.mjs'
import { validatePhase4aSubcategoryDraft } from './layeringContracts/phase4aLayeringContract.mjs'
import { validatePhase4bCategoryLayering, validateCanonicalLayerCompleteness } from './layeringContracts/phase4bLayeringContract.mjs'
import { validatePhase5aAcceptanceGate, validateRoundProgression, parseRoundFromDraftPath } from './reviewContracts/phase5aAcceptanceGateContract.mjs'
import { validatePriorKnowledgeApplied } from './reviewContracts/priorKnowledgeConsumptionContract.mjs'
import { validateQualityDelta } from './reviewContracts/qualityDeltaContract.mjs'
import { validateReviewDelta } from './reviewContracts/reviewDeltaContract.mjs'
import { validateSectionReviewChecklist } from './reviewContracts/sectionReviewChecklistContract.mjs'
import { validateCoverageLedger, validatePreRequisitesPlan } from './reviewContracts/sourceAccountingContract.mjs'
import { loadDesignVocabulary } from './promptDrafting/designVocabulary.mjs'
import { buildPhase1Agents } from './promptDrafting/phase1RequestBuilders.mjs'
import { buildSinglePhaseAgent, buildSinglePhaseReviewAgent } from './promptDrafting/phaseAgentBuilders.mjs'
import { getSourceFamilyArtifactPaths, getApprovedSkillForFamily, getDisallowedToolsForFamily } from './promptDrafting/sourceFamilyPolicy.mjs'
import { resolvePhaseSpawnOutputFiles } from './promptDrafting/phasePaths.mjs'
import { runSourceFamilyAgents, runSingleAgent, OrchestratorSpawnSignal, requireOrchestratorBridge } from './spawnAgents.mjs'
import { normalizeSiblingMetadata } from './sibling/metadataNormalize.mjs'
import { runSiblingRetrieval } from './sibling/retrieve.mjs'
import { resolveDefaultConfluenceDeps } from './sibling/confluenceDeps.mjs'
import { resolveBridge } from '../../../../lib/spawn-bridge.mjs'
import { isKnowledgePromoteEnabled } from './knowledge/knowledgePromoteEnv.mjs'
import { copyFixtures, loadManifest, validateManifest } from './eval/evalFixtures.mjs'
import { generateFinalPlanSummaryFromRunDir } from './final/finalPlanSummary.mjs'
import { notifyFeishu, notifyTeams } from './notify/notify.mjs'
import { applyCapabilityPendingReviewNotice } from './capability/capabilityPendingReviewNotice.mjs'
import { toSnakeCase } from './reviewContracts/validatorLabels.mjs'
import { runPhase5bReconciliation } from './runPhase5bReconciliation.mjs'
import { computePriorityBudget, validateBudgetBandForPhase6, isDraftOverPriorityBudget } from './promptDrafting/priorityBudget.mjs'
import { validateAuditSidecar } from './coveragePreservation/coveragePreservationAudit.mjs'
import { validateVocabulary, validateSpineCoverage, augmentSpineMappingFromDraft } from './spine/spineCoverageValidator.mjs'
import { parseQaPlan } from '../../../qa-browser-test/scripts/lib/parseQaPlan.mjs'
import { seedLedgerFromSpine, countSpineDimensionValues } from './spine/coverageSpine.mjs'
import { persistFeatureDecision, resolveParityMapDir } from './capability/parityMapStore.mjs'
import { buildEvidenceManifest } from './refine.mjs'
import {
  isExhaustiveMode,
  nextDraftingModeStamp,
  draftingModeContradictsEnv,
} from './promptDrafting/exhaustiveDraftEnv.mjs'
import { planPhase4aShards } from './promptDrafting/phase4aShardPlanning.mjs'
import { estimateShardCandidateCount, countShardCandidateRows, SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD } from './promptDrafting/phase4aShardEstimate.mjs'
import { assemblePhase4aCandidateDraft, validateShardResults } from './promptDrafting/phase4aAssembly.mjs'
import { groupDuplicateCandidates, applyCompressGroups, validateCompressDispositionShape, validateCompressDispositionMembership, parseCompressDispositionResult, buildPriorityBudgetDiagnostic, COMPRESS_GROUP_THRESHOLD } from './promptDrafting/compressEngine.mjs'
import { findDuplicateCandidates } from './scenarioOps/duplicateGate.mjs'
import { parseLintBaseline } from './refine.mjs'
import { parseDraftScenarioEntries } from './promptDrafting/draftScenarioEntries.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

export class OrchestratorMaxAttemptsError extends Error {
  constructor(phaseId, ceiling, featureId) {
    super(
      `Phase ${phaseId} exceeded max attempts (${ceiling}). ` +
      'This usually means the resume loop has diverged. ' +
      `See output/qa-plan-orchestrator/${featureId ?? '<featureId>'}/problems_log.md and ` +
      'task.json round counters before retrying.'
    )
    this.name = 'OrchestratorMaxAttemptsError'
    this.phaseId = phaseId
    this.ceiling = ceiling
    this.featureId = featureId
  }
}

/**
 * Write the XMindMark companion artifact and its binary .xmind file alongside
 * qa_plan_final.md. Archives any prior .xmindmark / .xmind files using
 * archiveTimestamp, writes the new ones, and appends a trailer to the
 * finalization record.
 * Warn-and-continue: returns false only when .xmindmark write or finalization
 * record I/O fails. .xmind export failures are non-fatal (logged as
 * XMIND_EXPORT_FAILED) and still result in true being returned.
 *
 * @param {string} xmindmarkPath     - Absolute path to qa_plan_final.xmindmark
 * @param {string} finalPath         - Absolute path to qa_plan_final.md (source)
 * @param {string} finalizationRecordPath - Absolute path to finalization_record_*.md
 * @param {string} archiveTimestamp  - Compact timestamp string for archive name
 * @param {string} runDir            - Run output directory (for archive target)
 * @returns {Promise<boolean>}       - true on success, false on failure
 */
export async function writeXmindmarkCompanion(
  xmindmarkPath,
  finalPath,
  finalizationRecordPath,
  archiveTimestamp,
  runDir
) {
  try {
    const xmindPath = xmindmarkPath.replace(/\.xmindmark$/, '.xmind')

    if (await fileExists(xmindmarkPath)) {
      const xmindmarkArchive = `qa_plan_final_${archiveTimestamp}.xmindmark`
      await rename(xmindmarkPath, join(runDir, xmindmarkArchive))
    }
    if (await fileExists(xmindPath)) {
      const xmindArchive = `qa_plan_final_${archiveTimestamp}.xmind`
      await rename(xmindPath, join(runDir, xmindArchive))
    }

    const finalMd = await readFile(finalPath, 'utf8')
    const xmindmarkText = convertMarkdownToXmindmark(finalMd)
    await writeFile(xmindmarkPath, xmindmarkText, 'utf8')

    const xmindWritten = await exportXMindFile(xmindmarkText, xmindPath)
    if (!xmindWritten) {
      console.log('XMIND_EXPORT_FAILED: xmind export did not complete')
    }

    await appendFile(
      finalizationRecordPath,
      `\n## XMindMark companion\n\n- File: \`qa_plan_final.xmindmark\`\n` +
        (xmindWritten
          ? `- File: \`qa_plan_final.xmind\`\n- To open directly in XMind: use \`qa_plan_final.xmind\`.\n`
          : '') +
        `- To render online: paste \`qa_plan_final.xmindmark\` contents into <https://markxmind.js.org/> and export.\n`,
      'utf8'
    )
    return true
  } catch (error) {
    console.log(`XMINDMARK_CONVERT_FAILED: ${error.message}`)
    return false
  }
}

export async function seedOutputDraftCopy({ inputDraftPath, outputDraftPath }) {
  if (!inputDraftPath || !outputDraftPath) return
  if (await fileExists(outputDraftPath)) return
  if (!(await fileExists(inputDraftPath))) return
  await mkdir(dirname(outputDraftPath), { recursive: true })
  await copyFile(inputDraftPath, outputDraftPath)
}

const PHASE_TO_GATE = {
  phase1: 'phase_1_evidence_gathering',
  phase3: 'phase_3_coverage_mapping',
  phase4a: 'phase_4a_subcategory_draft',
  phase4c: 'phase_4c_compress',
  phase4b: 'phase_4b_top_category_draft',
  phase4_5: 'phase_4_5_xf_audit',
  phase5a: 'phase_5a_review_refactor',
  phase5b: 'phase_5b_checkpoint_refactor',
  phase6: 'phase_6_quality_refactor',
}

const DEFECT_SECTION_RE = /\bopen defects?\b|\bdefects?\b|\bbugs?\b/i
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

/**
 * Handle the result of injectKnowledge. Encapsulates all four branches:
 * compiled, no-files-collected, pending (orchestrator-bridge), and error.
 *
 * When result.pending is true: emits SPAWN_MANIFEST: <path> to stdout and exits 0.
 * The outer orchestrator loop detects SPAWN_MANIFEST, dispatches qa-wiki-compiler,
 * then re-runs with --resume so injectKnowledge is called again with opts.llmOutputFile.
 */
export async function handleWikiInjectionResult(result, { state, featureId, runDir } = {}) {
  if (result?.compiled) {
    console.log(`[wiki] Knowledge compiled for ${featureId ?? ''}`)
    if (state) {
      state.run.wiki_pending_llm_output_file = null
      state.run.wiki_compiled_article_path = result.articlePath || null
      await saveState(state)
    }
    return
  }

  if (result?.pending && result.manifestPath) {
    if (state) {
      state.run.wiki_pending_llm_output_file = result.llmOutputFile || null
      state.run.wiki_pending_manifest_path = result.manifestPath
      await saveState(state)
    }
    process.stdout.write(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
    process.exit(0)
    return
  }

  if (result?.reason === 'no-files-collected') {
    console.log(`[wiki] No output files to ingest for ${featureId ?? ''}`)
    return
  }

  if (result?.error) {
    console.log(`[wiki] Injection failed (non-fatal): ${result.error}`)
    if (result.retryCommand) console.log(`[wiki] Retry: ${result.retryCommand}`)
    try {
      const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
      console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId ?? ''))
    } catch { /* advisory module unavailable */ }
    return
  }

  console.log(`[wiki] Unrecognized injection result for ${featureId ?? ''}: ${JSON.stringify(result)}`)
}

export async function runPhaseCli(argv = process.argv.slice(2)) {
  const [phaseId, featureId, maybeRunDir, maybeFlag] = argv
  const dryRun = maybeFlag === '--dry-run' || maybeRunDir === '--dry-run'
  const runDir = (!maybeRunDir || maybeRunDir === '--dry-run')
    ? (featureId ? resolveDefaultRunDir(featureId) : '')
    : maybeRunDir

  if (!phaseId || !featureId) {
    console.error('Usage: runPhase.mjs <phase-id> <feature-id> [run-dir] [--dry-run]')
    process.exit(1)
  }

  if (process.env.EVAL_FIXTURES_DIR) {
    process.stderr.write(`[EVAL MODE] Running ${phaseId} against fixtures from ${process.env.EVAL_FIXTURES_DIR}\n`)
  }

  try {
    if (phaseId === 'phase0') {
      await runPhase0(featureId, runDir)
    } else if (phaseId === 'phase0_5') {
      const { runPhase0_5 } = await import('./runPhase0_5.mjs')
      await runPhase0_5(featureId, runDir)
    } else if (phaseId === 'phase1') {
      await runSpawnPhase(featureId, runDir, 'phase1')
    } else if (phaseId === 'phase2') {
      await runPhase2(featureId, runDir)
    } else if (phaseId === 'phase2_5') {
      const { runPhase2_5 } = await import('./runPhase2_5.mjs')
      await runPhase2_5(featureId, runDir)
    } else if (phaseId === 'phase3') {
      await runSpawnPhase(featureId, runDir, 'phase3')
    } else if (phaseId === 'phase4a') {
      await runSpawnPhase(featureId, runDir, 'phase4a')
    } else if (phaseId === 'phase4c') {
      await runSpawnPhase(featureId, runDir, 'phase4c')
    } else if (phaseId === 'phase4b') {
      await runSpawnPhase(featureId, runDir, 'phase4b')
    } else if (phaseId === 'phase4_5') {
      const { runPhase4_5 } = await import('./runPhase4_5.mjs')
      await runPhase4_5(featureId, runDir)
    } else if (phaseId === 'phase5a') {
      await runSpawnPhase(featureId, runDir, 'phase5a')
    } else if (phaseId === 'phase5b') {
      await runSpawnPhase(featureId, runDir, 'phase5b')
    } else if (phaseId === 'phase6') {
      await runSpawnPhase(featureId, runDir, 'phase6')
    } else if (phaseId === 'phase7') {
      await runPhase7(featureId, runDir, dryRun)
      // Reload state so wiki injection can read fields written by runPhase7
      const state = await loadState(featureId, runDir)
      // Inject knowledge into wiki (non-fatal; skipped in eval mode)
      if (process.env.EVAL_FIXTURES_DIR) {
        console.log('[wiki] Skipping knowledge injection in eval mode')
      } else try {
        const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
        const opts = state?.run?.wiki_pending_llm_output_file
          ? { llmOutputFile: state.run.wiki_pending_llm_output_file }
          : {}
        const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir, opts)
        await handleWikiInjectionResult(result, { state, featureId, runDir })
      } catch (importErr) {
        // Module import failure → fall back to advisory
        try {
          const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
          console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId))
        } catch { /* advisory module unavailable — skip silently */ }
      }
    } else {
      throw new Error(`Unsupported phase: ${phaseId}`)
    }
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) {
      process.stdout.write(`SPAWN_MANIFEST: ${error.manifestPath}\n`)
      process.exit(0)
    }
    console.error(error.message)
    process.exit(Number.isFinite(error.code) ? error.code : 1)
  }
}

// Returns scheme://host, or a truncated raw value when structural parsing fails.
// Prevents credential/token leakage from URLs like https://host?token=secret.
function safeUrlDisplay(raw) {
  try {
    const u = new URL(raw)
    return `${u.protocol}//${u.host}`
  } catch {
    return raw.length > 50 ? `${raw.slice(0, 50)}…` : raw
  }
}

function buildExcludedIssueTypeSet(env = process.env) {
  const configured = parseExcludedIssueTypes(env.EVAL_EXCLUDE_ISSUE_TYPES)
  const excluded = configured.length > 0
    ? configured
    : (String(env.EVAL_FIXTURE_MODE || '').trim() === '1' ? ['Defect'] : [])
  return new Set(excluded.map((issueType) => issueType.toLowerCase()))
}

function isExcludedIssueBullet(line, excludedIssueTypes) {
  const match = line.match(/\bissuetype\s*:\s*([^|\n]+)/i)
  if (!match) return false
  return excludedIssueTypes.has(match[1].trim().toLowerCase())
}

function isExcludedIssueTableRow(line, excludedIssueTypes) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return false
  const cells = trimmed.split('|').slice(1, -1).map((cell) => cell.trim())
  const lowerCells = cells.map((cell) => cell.toLowerCase())
  const hasIssueKey = cells.some((cell) => ISSUE_KEY_RE.test(cell))
  return hasIssueKey && lowerCells.some((cell) => excludedIssueTypes.has(cell))
}

export function applyEvalFixtureIssueFilter(content, env = process.env) {
  const excludedIssueTypes = buildExcludedIssueTypeSet(env)
  if (String(env.EVAL_FIXTURE_MODE || '').trim() !== '1' || !excludedIssueTypes.has('defect')) {
    return content
  }

  let skipSection = false
  return content
    .split('\n')
    .filter((line) => {
      const sectionMatch = line.match(/^##\s+(.+)$/)
      if (sectionMatch) {
        skipSection = DEFECT_SECTION_RE.test(sectionMatch[1].trim())
        return !skipSection
      }
      if (skipSection) return false
      if (isExcludedIssueBullet(line, excludedIssueTypes)) return false
      if (isExcludedIssueTableRow(line, excludedIssueTypes)) return false
      return true
    })
    .join('\n')
}

async function rewritePhase1JiraRelatedIssuesArtifact(featureId, runDir, env = process.env) {
  const jiraRelatedPath = join(runDir, 'context', `jira_related_issues_${featureId}.md`)
  if (!(await fileExists(jiraRelatedPath))) return
  const originalContent = await readFile(jiraRelatedPath, 'utf8')
  const filteredContent = applyEvalFixtureIssueFilter(originalContent, env)
  if (filteredContent === originalContent) return
  await writeFile(jiraRelatedPath, filteredContent, 'utf8')
}

// Exported so tests can exercise the real validation logic directly.
export function applySeedConfluenceUrl(task, rawEnvValue) {
  const envConfluenceUrl = String(rawEnvValue || '').trim()
  if (!envConfluenceUrl) return
  if (!/^https?:\/\//.test(envConfluenceUrl)) {
    throw new Error(`FQPO_SEED_CONFLUENCE_URL must be an http/https URL, got: "${safeUrlDisplay(envConfluenceUrl)}"`)
  }
  try { new URL(envConfluenceUrl) } catch {
    throw new Error(`FQPO_SEED_CONFLUENCE_URL is not a valid URL: "${safeUrlDisplay(envConfluenceUrl)}"`)
  }
  if (!task.seed_confluence_url) task.seed_confluence_url = envConfluenceUrl
}

// In-process catalog rebuild (no subprocess). Returns the indexed article count.
export async function reindexKnowledgeCatalog(knowledgeDir) {
  const { buildCatalog } = await import('../../../strategy-knowledge/scripts/lib/catalogBuilder.mjs')
  const { writeCatalogAndIndex } = await import('../../../strategy-knowledge/scripts/lib/catalogWriter.mjs')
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
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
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
    await import('../../../strategy-knowledge/scripts/lib/promote.mjs')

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

async function runPhase0(featureId, runDir) {
  const fixtureDir = process.env.EVAL_FIXTURES_DIR
  if (fixtureDir) {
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
    return
  }

  const state = await loadState(featureId, runDir)
  const { task, run } = state
  applySeedConfluenceUrl(task, process.env.FQPO_SEED_CONFLUENCE_URL)
  const seededTask = applyFigmaUrlSeed(task, process.env.FQPO_SEED_FIGMA_URL)
  if (seededTask !== task) task.seed_figma_url = seededTask.seed_figma_url
  applyRequestModel(task, featureId)
  assertSupportOnlyMode(task)
  const nextRunKey = String(process.env.FQPO_RUN_KEY || task.run_key || '').trim()
  if (nextRunKey && task.run_key && nextRunKey !== task.run_key && isActiveStatus(task.overall_status)) {
    throw new Error(`CONCURRENT_RUN_BLOCKED: active run ${task.run_key} detected; resolve it before starting a new run`)
  }

  const requestedSources = normalizeRequestedSourceFamilies(task.requested_source_families).length > 0
    ? normalizeRequestedSourceFamilies(task.requested_source_families)
    : ['jira']

  // Catalog refresh + draft promotion BEFORE wiki retrieval, so this run reads a
  // freshly reindexed and promoted knowledge base. Replaces the former Phase 4.5
  // reindex preflight. May throw OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST)
  // when a draft needs an LLM merge — that propagates by design.
  await refreshAndPromoteKnowledge(featureId, runDir)

  // Wiki knowledge retrieval (non-fatal)
  try {
    // Enrich query texts with human-readable topic strings (non-fatal)
    if (!task.feature_summary) {
      try {
        const { fetchIssueSummary } = await import('../../../../lib/jira/issueSummaryFetcher.mjs')
        const jiraEnv = {
          baseUrl: process.env.JIRA_BASE_URL,
          email: process.env.JIRA_EMAIL || process.env.JIRA_API_EMAIL,
          apiToken: process.env.JIRA_API_TOKEN,
        }
        const summary = await fetchIssueSummary(featureId, jiraEnv)
        if (summary) {
          task.feature_summary = summary
          console.log(`[wiki] Enriched query: jira summary loaded (${summary.length} chars)`)
        }
      } catch { /* non-fatal */ }
    }
    if (!task.confluence_page_title && task.seed_confluence_url) {
      try {
        const { fetchConfluencePageTitle } = await import('./artifact/confluenceTitleFetcher.mjs')
        const confEnv = {
          baseUrl: process.env.CONFLUENCE_BASE_URL,
          email: process.env.CONFLUENCE_EMAIL || process.env.CONFLUENCE_API_EMAIL,
          apiToken: process.env.CONFLUENCE_API_TOKEN,
        }
        const title = await fetchConfluencePageTitle(task.seed_confluence_url, confEnv)
        if (title) {
          task.confluence_page_title = title
          console.log(`[wiki] Enriched query: confluence title loaded ("${title}")`)
        }
      } catch { /* non-fatal */ }
    }
    const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
    const wikiQueryTexts = buildWikiQueryTexts(task, featureId)
    run.wiki_query_texts = wikiQueryTexts
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: wikiQueryTexts,
      limit: 5,
      excludeType: 'cross_functional',
    })
    if (wikiKnowledge.articles.length > 0) {
      const contextDir = join(runDir, 'context')
      await mkdir(contextDir, { recursive: true })
      await writeFile(
        join(contextDir, `wiki_knowledge_${featureId}.md`),
        formatWikiKnowledgeArtifact(featureId, wikiKnowledge),
        'utf8',
      )
      run.wiki_knowledge_loaded_at = new Date().toISOString()
      run.wiki_knowledge_article_count = wikiKnowledge.articles.length
      run.wiki_knowledge_slugs = wikiKnowledge.articles.map((a) => a.slug).filter(Boolean)
      console.log(`[wiki] Loaded ${wikiKnowledge.articles.length} articles for ${featureId}`)
    } else {
      console.log(`[wiki] No relevant knowledge found for ${featureId}`)
    }
  } catch (err) {
    console.log(`[wiki] Retrieval skipped: ${err.message}`)
  }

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
  await writePhase0RequestArtifacts(featureId, runDir, task, run)
  await updateRequestFulfillmentForPhase(state, 'phase0', [])

  await saveState(state)
  if (!runtimeSetup.ok) {
    throw new Error(`PHASE_0_BLOCKED: ${runtimeSetup.failures.join('; ')}`)
  }
  await recordNonLlmUsage('phase0', 1, runDir)
  console.log('PHASE_0_COMPLETE')
}

async function runPhase2(featureId, runDir) {
  if (process.env.EVAL_FIXTURES_DIR) {
    // artifact_lookup already copied by phase0 bypass
    await recordNonLlmUsage('phase2', 1, runDir)
    console.log(`PHASE_2_COMPLETE: ${join(runDir, 'context', `artifact_lookup_${featureId}.md`)} (eval mode)`)
    return
  }

  const state = await loadState(featureId, runDir)
  await writeArtifactLookup(featureId, runDir)
  state.task.current_phase = 'phase_2_artifact_index'
  state.task.overall_status = 'in_progress'
  state.run.artifact_index_generated_at = new Date().toISOString()
  await updateRequestFulfillmentForPhase(state, 'phase2', [])
  await saveState(state)
  await recordNonLlmUsage('phase2', 1, runDir)
  console.log(`PHASE_2_COMPLETE: ${join(runDir, 'context', `artifact_lookup_${featureId}.md`)}`)
}

// Pure: gate for parity-map accretion (spec §2 back-test corpus). Under ADR 0025
// phase 2.5 already persisted every decided answer BEFORE dispatch, so this
// phase-7 write is a compatibility backstop, not the primary path. It requires a
// complete two-field answer — there is no guess left to accidentally promote
// (type_unconfirmed no longer exists; a run either decided or halted).
export function isFeatureTypeResolutionPersistable(task) {
  return Boolean(task && task.feature_type && task.capability_applicability && !task.type_unconfirmed)
}

// I/O: accrete this run's decision into its parity-map SHARD, through the single
// fail-closed store boundary (ADR 0025 §6). Delegating to persistFeatureDecision
// is what fixes the two properties this function used to get wrong: it no longer
// clobbers a corrupt map to a fresh base (which could erase every persisted
// answer and silently break "ask once"), and it no longer owns its own
// read-modify-write. Idempotent: re-persisting the same answer is a no-op write,
// and the additive merge preserves the capability association.
export async function persistFeatureTypeResolution(mapDir, featureId, resolution) {
  await persistFeatureDecision(mapDir, featureId, resolution)
}

// I/O: refine-evidence-manifest (spec §5 step 6) — hashes of every context/
// file plus coverage_spine.json, delegated to Task 5.2's pure
// buildEvidenceManifest for the actual hashing so both callers (this phase-7
// write and the future --refine comparison) share one hash primitive.
// qa_plan_final.md is deliberately excluded — the hand-edited baseline is
// never evidence (spec §5).
//
// Hardening (Task 5.2, fixing a Task 4.6 reviewer finding — progress.md):
// reads RAW BYTES (no 'utf8' decode) since figma capture outputs and other
// evidence may be binary — a utf8 round-trip would silently corrupt the hash
// for non-utf8 content. Also guards non-file entries: readdir's
// { withFileTypes: true } + an isFile() check skips subdirectories instead
// of crashing on EISDIR from a bare readFile.
//
// Hardening (Task 5.2 review, round 1): Dirent.isFile() is also false for
// symlinks even when they resolve to a regular file, so a symlinked
// evidence file would previously be dropped from the manifest with the same
// silent skip as a directory — a change to only that file would then yield
// a FALSE REFINE_NOOP. Directories remain the guard's intended silent case;
// any other non-file entry (symlinks) now logs a console.warn instead.
//
// Hardening (P1c pre-landing finding): the readdir catch used to blanket-swallow
// EVERY error (`.catch(() => [])`), treating an unreadable context/ dir (EACCES)
// identically to an absent one (ENOENT) — both silently produced an empty evidence
// set, and an unreadable-but-populated context/ would false-REFINE_NOOP (--refine
// believes nothing changed and leaves the baseline untouched). ENOENT (context/
// genuinely does not exist yet) still resolves to [] silently; any other error is
// loud (console.warn) AND rethrown — runRefine's main guard already surfaces a
// thrown error visibly with a non-zero exit, so propagating here trades a silent
// false-negative for a visible, actionable failure.
// `extraHashes` (revision 25) carries non-file evidence into the SAME hash set
// the refine no-op compares — today the capability lifecycle fingerprint
// (decision + association + article bytes/status). Without it, a draft
// promotion or demotion changes nothing under context/ and --refine would
// silently REFINE_NOOP straight past a real trust-state change.
export async function buildRefineEvidenceManifest(runDir, extraHashes = {}) {
  const contextDir = join(runDir, 'context')
  const contextEntries = await readdir(contextDir, { withFileTypes: true }).catch((err) => {
    if (err && err.code === 'ENOENT') return []
    console.warn(`evidence manifest: failed to read context/ (${err?.code || 'unknown error'}): ${err?.message || err}`)
    throw err
  })
  const fileHashPairs = []
  for (const entry of [...contextEntries].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) {
      // Directories are the guard's intended, silent skip case. Anything
      // else (symlinks — Dirent.isFile() is false even when the symlink
      // resolves to a regular file) is surfaced instead of silently
      // dropped, since a change to only that entry would otherwise yield a
      // false REFINE_NOOP.
      if (!entry.isDirectory()) {
        console.warn(`evidence manifest: skipping non-regular entry context/${entry.name} (symlinks are not hashed)`)
      }
      continue
    }
    const content = await readFile(join(contextDir, entry.name))
    fileHashPairs.push({ path: join('context', entry.name), content })
  }
  const spinePath = join(runDir, 'coverage_spine.json')
  if (await fileExists(spinePath)) {
    fileHashPairs.push({ path: 'coverage_spine.json', content: await readFile(spinePath) })
  }
  const manifest = buildEvidenceManifest(fileHashPairs)
  return { ...manifest, hashes: { ...manifest.hashes, ...extraHashes } }
}

// I/O edge: the capability-lifecycle hash entry for the refine baseline. Phase 7
// runs after phase 2.5 decided, so the context resolves; if it somehow does not
// (a pre-0025 plan), the key is omitted and the next refine simply treats the
// lifecycle as changed — a false "do work", never a false no-op.
async function capabilityLifecycleHashes(featureId, task) {
  const { resolveDecisionContext, buildCapabilityLifecycleFingerprint } = await import('./featureRouting/decisionContext.mjs')
  const decisionContext = await resolveDecisionContext({ featureId, task, env: process.env, allowTaskSelfHeal: true })
  if (!decisionContext.ok) return {}
  return { 'capability:lifecycle': await buildCapabilityLifecycleFingerprint({ decisionContext }) }
}

async function runPhase7(featureId, runDir, dryRun = false) {
  const state = await loadState(featureId, runDir)
  // Item 5.5: read ONCE, pass explicitly through every finalization surface
  // below (the committed plan text, the final summary, and both notification
  // cards) — never re-derived per surface.
  const pendingReview = state.task.capability_draft_pending_review ?? null
  await assertRequestFulfillmentReady(featureId, runDir, state.run)
  const sourcePath = await selectPromotionSource(runDir, state.task)
  const finalPath = join(runDir, 'qa_plan_final.md')
  const archiveTimestamp = nowCompactTimestamp()
  if (await fileExists(finalPath)) {
    const archiveName = `qa_plan_final_${archiveTimestamp}.md`
    await rename(finalPath, join(runDir, archiveName))
  }

  await copyFile(sourcePath, finalPath)

  // Set finalized_at before building the header so it renders correctly
  state.run.finalized_at = new Date().toISOString()

  // Prepend deterministic metadata header
  const { buildFinalPlanHeader } = await import('./final/finalPlanHeader.mjs')
  const jiraIssueArtifactPath = join(runDir, 'context', `jira_issue_${featureId}.md`)
  const jiraIssueArtifactBody = (await fileExists(jiraIssueArtifactPath))
    ? await readFile(jiraIssueArtifactPath, 'utf8')
    : ''
  const header = buildFinalPlanHeader({
    featureId,
    task: state.task,
    run: state.run,
    jiraBaseUrl: process.env.JIRA_BASE_URL,
    jiraIssueArtifactBody,
  })
  const existingBody = await readFile(finalPath, 'utf8')
  // Strip the LLM-generated leading H1 if present so the deterministic header is canonical.
  const bodyWithoutLeadingH1 = existingBody.replace(/^#\s+[^\n]*\n+/, '')
  // Item 5.5: finalization is a persisted-plan write boundary like every
  // phase post-validator — re-derive the notice deterministically rather
  // than trusting it survived every prior phase untouched.
  const finalBody = applyCapabilityPendingReviewNotice(bodyWithoutLeadingH1, pendingReview, featureId)
  await writeFile(finalPath, header + finalBody, 'utf8')

  const lineage = await buildFinalizationLineage(featureId, runDir)
  const finalizationRecordPath = join(runDir, 'context', `finalization_record_${featureId}.md`)
  await writeFile(
    finalizationRecordPath,
    `# Finalization Record\n\n- Source: ${sourcePath}\n- Promoted at: ${new Date().toISOString()}\n\n## Supporting Context Lineage\n${lineage.supporting}\n\n## Deep Research Lineage\n${lineage.research}\n`,
    'utf8'
  )

  await generateFinalPlanSummaryFromRunDir(featureId, runDir, pendingReview)

  // Emit objects_to_create.json companion manifest
  const { emitObjectsManifest } = await import('./objectsManifestEmitter.mjs')
  const objectsPath = join(runDir, 'objects_to_create.json')
  const objResult = await emitObjectsManifest({ planPath: finalPath, outputPath: objectsPath, featureId })
  if (objResult.written) {
    console.log(`PHASE_7_COMPLETE_OBJECTS: ${objectsPath}`)
  } else {
    console.log(`[objects] skipped: ${objResult.reason}`)
  }

  // XMindMark companion artifact — see
  // docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md.
  const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
  const xmindmarkWritten = await writeXmindmarkCompanion(
    xmindmarkPath,
    finalPath,
    finalizationRecordPath,
    archiveTimestamp,
    runDir
  )

  state.task.current_phase = 'phase_7_finalization'
  state.task.overall_status = 'completed'

  // Compatibility backstop (ADR 0025): phase 2.5 persists every decided answer
  // before dispatch, so by here the shard normally already carries it and this
  // is an idempotent no-op write. It stays for plans whose phase 2.5 predates
  // that change. The path is injectable so benchmarks never touch the committed
  // shards.
  if (isFeatureTypeResolutionPersistable(state.task)) {
    const parityMapDir = resolveParityMapDir(process.env)
    await persistFeatureTypeResolution(parityMapDir, featureId, {
      feature_type: state.task.feature_type,
      legacy_reference: state.task.legacy_reference ?? null,
      capability_applicability: state.task.capability_applicability,
    })
    console.log(`PHASE_7_PARITY_MAP_PERSISTED: ${join(parityMapDir, `${featureId}.json`)}`)
  }

  // Step 6 (plan 2026-07-18): the final-stage promote gate. If this run
  // CONSUMED a draft capability article (pendingReview), surface it + the
  // receipts it was grounded on for operator review, and promote draft->reviewed
  // ONLY on explicit confirmation (FQPO_PROMOTE_CONSUMED_DRAFTS). Never
  // auto-promotes; a no-op when no draft was consumed. Guarded so a promote
  // failure can never fail finalization.
  if (pendingReview) {
    try {
      const { finalizeConsumedDraftReview } = await import('./capability/capabilityDraftReview.mjs')
      const knowledgeDir = process.env.KNOWLEDGE_DIR || join(getSkillRoot(), '..', '..', 'knowledge')
      await finalizeConsumedDraftReview({
        pendingReview, featureId, runDir, knowledgeDir,
        mapDir: resolveParityMapDir(process.env), env: process.env,
      })
    } catch (error) {
      console.log(`CAPABILITY_DRAFT_REVIEW_HOOK_FAILED: ${error.message}`)
    }
  }

  // refine-evidence-manifest (spec §5 step 6) — hashes of context/ +
  // coverage_spine.json; --refine's own no-op comparison (isRefineNoop) is
  // wired at the --refine call site, not here (phase 7 only records this
  // run's manifest as the baseline for the next refine). The capability
  // lifecycle fingerprint must be stamped HERE too: the next --refine compares
  // its hash SET against this baseline, and a missing key would make every
  // first refine after finalization look like an evidence change.
  await writeJson(
    join(runDir, 'refine_evidence_manifest.json'),
    await buildRefineEvidenceManifest(runDir, await capabilityLifecycleHashes(featureId, state.task)),
  )

  let notifyWarning = ''
  try {
    await notifyFeishu(featureId, runDir, dryRun, pendingReview)
    state.run.notification_pending = false
  } catch (error) {
    notifyWarning = `FEISHU_NOTIFY_FAILED: ${error.message}`
    state.run.notification_pending = {
      feature_id: featureId,
      channel: 'feishu',
      error: error.message,
      queued_at: new Date().toISOString(),
    }
    console.log(notifyWarning)
  }

  if (process.env.NOTIFY_TEAMS === 'true') {
    const summaryFile = join(runDir, 'context', `final_plan_summary_${featureId}.md`)
    try {
      await notifyTeams(featureId, summaryFile, '', dryRun, pendingReview)
    } catch (error) {
      console.log(`TEAMS_NOTIFY_FAILED: ${error.message}`)
    }
  }

  await saveState(state)
  await recordNonLlmUsage('phase7', 1, runDir)
  console.log(`PHASE_7_COMPLETE: ${finalPath}`)
  if (xmindmarkWritten) {
    console.log(`PHASE_7_COMPLETE_XMINDMARK: ${xmindmarkPath}`)
    const xmindPath = xmindmarkPath.replace(/\.xmindmark$/, '.xmind')
    if (await fileExists(xmindPath)) {
      console.log(`PHASE_7_COMPLETE_XMIND: ${xmindPath}`)
    }
  }
  console.log('[wiki] Ingest advisory: run the following to feed lessons back into the wiki:')
  console.log(`[wiki]   bash skills/strategy-knowledge/scripts/run.sh collect --source qa-plan-orchestrator --run ${featureId}`)
  console.log(`[wiki]   bash skills/strategy-knowledge/scripts/run.sh compile --source qa-plan-orchestrator --run ${featureId}`)
}

// Replaces the spawn manifest protocol: builds prompts, calls agents inline, then validates
export async function runSpawnPhase(featureId, runDir, phaseId) {
  const state = await loadState(featureId, runDir)
  const gate = PHASE_TO_GATE[phaseId]
  const rerunRequested = String(state.task.return_to_phase || '').trim().toLowerCase() === phaseId
  const attemptsKey = `${phaseId}_attempts`

  // Item 003 fix round 1 (finding 1): task.drafting_mode is stamped ONCE (postValidatePhase3)
  // and read everywhere mode matters — never live env. A resume whose live env contradicts an
  // already-stamped mode is a loud, non-fatal warning; the stamp always wins.
  if (draftingModeContradictsEnv(state.task, process.env)) {
    console.warn(`[${phaseId}] drafting_mode stamp ("${state.task.drafting_mode}") contradicts the current FQPO_EXHAUSTIVE_DRAFT env value — honoring the stamp for the remainder of this run.`)
  }

  if (isPhasePast(state.task.current_phase, gate) && !rerunRequested) {
    if (Number(state.task[attemptsKey] || 0) > 0) {
      state.task[attemptsKey] = 0
      await saveState(state)
    }
    console.log(`PHASE_ALREADY_COMPLETE: ${phaseId}`)
    return
  }

  if (phaseId === 'phase3' && !(await isPhase3ResumeAfterDispatch(runDir))) {
    await preparePhase3Artifacts(featureId, runDir, state)
    await saveState(state)
  }

  if (phaseId === 'phase1') {
    if (process.env.EVAL_FIXTURES_DIR) {
      // Fixtures already copied by phase0 bypass; skip agent spawning entirely
      // (before OrchestratorSpawnSignal can fire). Does not count as an attempt
      // so the guardrail is not triggered by intentional no-ops.
      console.log('PHASE_ALREADY_COMPLETE: phase1 (eval mode)')
      return
    }
  }

  // Per-phase max-attempts guardrail. Counts a *fresh attempt* to run the phase
  // across --resume cycles. A cached-output resume — the post-validation re-entry
  // that runs only to re-validate an already-produced agent output, or a
  // validation-only re-run of identical content — does NOT consume an attempt.
  // Otherwise every completed review round would cost 2 attempts (spawn entry +
  // validation entry) and a 3-round loop would be unreachable under the default
  // ceiling of 5 (Defect A). A diverging loop that keeps producing fresh output
  // still increments without bound and is stopped after `ceiling` attempts.
  // Reset to 0 on phase advance (above). Default ceiling 5; override via
  // FQPO_PHASE_MAX_ATTEMPTS=N (0 to disable, empty/invalid → default).
  const ceiling = resolveMaxAttemptsCeiling(process.env)
  const cachedResume = await isCachedOutputResume(phaseId, featureId, runDir, state.task)
  if (!cachedResume) {
    state.task[attemptsKey] = Number(state.task[attemptsKey] || 0) + 1
    await saveState(state)
    if (ceiling > 0 && state.task[attemptsKey] > ceiling) {
      throw new OrchestratorMaxAttemptsError(phaseId, ceiling, featureId)
    }
  }

  let phaseDurationMs = 0
  if (phaseId === 'phase1') {
    await spawnPhase1Agents(featureId, runDir, state)
  } else if (phaseId === 'phase4a' && isExhaustiveMode(state.task)) {
    await repairPoisonedCacheOnError(() => spawnPhase4aShards(featureId, runDir, state), { phaseId, featureId, runDir, state, attemptsKey, ceiling, cachedResume })
  } else if (phaseId === 'phase4c') {
    await repairPoisonedCacheOnError(() => spawnPhase4cAgents(featureId, runDir, state), { phaseId, featureId, runDir, state, attemptsKey, ceiling, cachedResume })
  } else if (phaseId === 'phase5a' || phaseId === 'phase5b') {
    requireOrchestratorBridge(phaseId)
    if (phaseId === 'phase5a') {
      const phase5aDraftPath = await resolvePreviousDraftPath(state.task, runDir, 'phase5a')
      if (phase5aDraftPath) {
        try { await emitGestureLintArtifact(featureId, runDir, phase5aDraftPath) }
        catch (err) { console.warn(`[phase5a] gesture lint skipped: ${err.message}`) }
      }
    }
    const agent = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, state.task)
    await seedOutputDraftCopy({
      inputDraftPath: agent.inputDraftPath,
      outputDraftPath: agent.outputDraftPath,
    })
    await runSingleAgent(agent.agentId, agent.prompt, agent.outputFile, { phaseId, agentName: agent.agentName, outputDraftPath: agent.outputDraftPath })
  } else {
    const agent = await buildSinglePhaseAgent(phaseId, featureId, runDir, state.task, { exhaustiveDraft: isExhaustiveMode(state.task) })
    await seedOutputDraftCopy({
      inputDraftPath: agent.inputDraftPath,
      outputDraftPath: agent.outputDraftPath,
    })
    const _spawnStart = Date.now()
    await runSingleAgent(agent.agentId, agent.prompt, agent.outputFile, { phaseId })
    phaseDurationMs = Date.now() - _spawnStart
  }

  // Post-validation (replaces --post callback in source)
  await runPostValidation(featureId, runDir, phaseId, phaseDurationMs)
}

// Item 003 fix round 2 (finding 1 — poison-cache wedge): every hard error thrown from
// spawnPhase4aShards/spawnPhase4cAgents over CACHED spawn results (PHASE_4C_AGENT_FAILED,
// PHASE_4C_INVALID_DISPOSITION, membership errors, HALT_PHASE4A_SHARD_COLLISION,
// HALT_PHASE4C_SURVIVOR_NOT_FOUND, PHASE_4A_SHARD_FAILED, ...) previously bypassed the repair
// protocol: isCachedOutputResume was true so no attempt was consumed, and the throw happened
// BEFORE runValidations so archiveFailedRoundOutputs never ran and no round feedback was
// written — every --resume re-read the same poison file and threw identically, forever. This
// wrapper applies the same repair runValidations does: archive the offending cached output
// file(s) (so the next resume re-dispatches), consume an attempt (bounded by
// FQPO_PHASE_MAX_ATTEMPTS), and write round feedback for the re-dispatched agent. Scoped to
// cachedResume entries only — a fresh dispatch has nothing cached to poison, and its
// OrchestratorSpawnSignal must pass through untouched.
async function repairPoisonedCacheOnError(spawnFn, { phaseId, featureId, runDir, state, attemptsKey, ceiling, cachedResume }) {
  try {
    return await spawnFn()
  } catch (err) {
    if (err instanceof OrchestratorSpawnSignal || err instanceof OrchestratorMaxAttemptsError || !cachedResume) throw err
    const outputFiles = resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, state.task)
    const archived = await archiveFailedRoundOutputs(outputFiles, nowCompactTimestamp())
    state.task[attemptsKey] = Number(state.task[attemptsKey] || 0) + 1
    await saveState(state)
    await writeRoundFeedbackArtifact({ runDir, phaseId, failures: [err.message] })
    console.warn(`[${phaseId}] poisoned cached spawn output: ${err.message} — archived ${archived.length} file(s); --resume will re-dispatch.`)
    if (ceiling > 0 && state.task[attemptsKey] > ceiling) {
      throw new OrchestratorMaxAttemptsError(phaseId, ceiling, featureId)
    }
    throw err
  }
}

// Pure: parse the max-attempts ceiling from env. Default 5; 0 disables the guard;
// empty/invalid falls back to the default.
export function resolveMaxAttemptsCeiling(env = process.env) {
  const raw = env.FQPO_PHASE_MAX_ATTEMPTS
  const parsed = raw !== undefined && String(raw).trim() !== ''
    ? parseInt(String(raw).trim(), 10)
    : NaN
  return Number.isFinite(parsed) ? parsed : 5
}

// I/O: true when this entry is a resume that will short-circuit on already-cached
// agent output (runSingleAgent/runSourceFamilyAgents return the cached content
// without re-spawning). Such entries re-run only for post-validation and must not
// consume a guardrail attempt. Only meaningful under the orchestrator bridge —
// other bridges run agents inline every time, so every entry is a fresh attempt.
export async function isCachedOutputResume(phaseId, featureId, runDir, task = {}) {
  if (resolveBridge() !== 'orchestrator') return false
  const outputFiles = resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task)
  if (outputFiles.length === 0) return false
  for (const outputFile of outputFiles) {
    let content
    try {
      content = await readFile(outputFile, 'utf8')
    } catch {
      return false
    }
    if (content.trim().length === 0) return false
  }
  return true
}

// I/O: reads a Phase-1 Jira context artifact, degrading a missing/unreadable
// file to '' rather than throwing (spec §4 — normalizeSiblingMetadata treats
// an absent artifact as "source unavailable", not a hard failure).
async function readArtifactTextOrEmpty(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return ''
  }
}

// Backfills task.json's feature_summary/jira_labels/jira_components +
// sibling_retrieval_metadata from the on-disk Jira artifacts (spec §4) and
// persists the merge via the atomic writer BEFORE retrieval runs, so the
// backfill survives even if retrieval itself fails. Read-modify-write:
// `freshState.task` is never mutated, only spread into a new object.
async function backfillSiblingTaskPatch(featureId, runDir, freshState) {
  const jiraIssueText = await readArtifactTextOrEmpty(join(runDir, 'context', `jira_issue_${featureId}.md`))
  const relatedIssuesText = await readArtifactTextOrEmpty(join(runDir, 'context', `jira_related_issues_${featureId}.md`))
  const normalized = normalizeSiblingMetadata({ task: freshState.task, jiraIssueText, relatedIssuesText })
  const updatedTask = { ...freshState.task, ...normalized.taskPatch }
  await writeJsonAtomic(freshState.taskPath, updatedTask)
  return { updatedTask, jiraIssueText, relatedIssuesText }
}

// Phase-1 sibling lane (spec §3/§4, plan Task 15): metadata backfill +
// deterministic sibling-plan retrieval, replacing the legacy
// deriveSiblingMatchTerms + fetchSiblingPlans block. `deps` is an internal
// test seam beyond the production `(featureId, runDir, freshState, env)`
// signature — production call sites always resolve it from `env`.
export async function backfillAndRetrieveSiblings(featureId, runDir, freshState, env, deps = resolveDefaultConfluenceDeps(env)) {
  const { updatedTask, jiraIssueText, relatedIssuesText } = await backfillSiblingTaskPatch(featureId, runDir, freshState)
  const { manifest } = await runSiblingRetrieval({
    featureId,
    runDir,
    task: updatedTask,
    jiraIssueText,
    relatedIssuesText,
    indexPageId: '4895441192',
    env,
    deps,
  })
  return { updatedTask, manifest }
}

async function spawnPhase1Agents(featureId, runDir, state) {
  const agents = await buildPhase1Agents(featureId, runDir, state.run, state.task)
  const results = await runSourceFamilyAgents(agents)

  // Record spawn history for post-validation checks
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

  // Reload state (agents may have written task/run via other processes in future)
  const freshState = await loadState(featureId, runDir)
  freshState.run.spawn_history = spawnHistory
  await rewritePhase1JiraRelatedIssuesArtifact(featureId, runDir)

  // Sibling-plan lane (spec §3/§4) — metadata backfill + deterministic
  // sibling-plan retrieval into context/sibling_plans_<KEY>/. Best-effort:
  // any failure here must not fail phase 1 (runSiblingRetrieval itself never
  // throws, but the task.json backfill write is still wrapped defensively).
  // Skipped in eval.
  if (!process.env.EVAL_FIXTURES_DIR) {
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
}

// Item 003 (E-lane): exhaustive-4a sharded dispatch + mechanical assembly. Mirrors
// spawnPhase1Agents' fan-out: one drafting agent per ledger section (phase4a_shards persisted
// in postValidatePhase3), each writing its own non-empty fragment output_file. runSourceFamilyAgents
// emits ONE manifest for all shards (single phase-level attempt) and throws OrchestratorSpawnSignal
// on first dispatch; on --resume all fragments exist -> precomputed -> assemble mechanically.
async function spawnPhase4aShards(featureId, runDir, state) {
  const { buildPhase4aShardDescription } = await import('./phaseDescriptions/phase4aExhaustive.mjs')
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
  const ledgerContent = await readRequiredText(ledgerPath)
  const shards = planPhase4aShards(ledgerContent)
  if (shards.length === 0) throw new Error('HALT_PHASE4A_NO_SHARDS: coverage ledger has no ## sections to shard')
  const round = getNextPhaseRound(state.task, 'phase4a')
  // Item 003 fix round 1 (finding 9): defensive per-shard candidate-count ceiling. Per-axis
  // expansion (e.g. 10 values x 2 axes per row) can explode a single shard's drafting workload;
  // this is a loud warning + telemetry note ONLY — never a truncation ("nothing may be dropped").
  // Computed here (before dispatch, where the plan is fully known) but LOGGED once at the end
  // alongside the assembler's cross-shard renames, so the two warning sources share one
  // assembly-log write rather than one clobbering the other.
  const spineForEstimate = await loadCoverageSpine(runDir, featureId)
  // Item 005 fix: the estimate is now a per-shard SHARE of the whole drafting floor's row count
  // (recalibrated additive formula — see estimateShardCandidateCount), not a per-shard cross
  // product, so every shard's estimate needs the TOTAL row count across all shards to compute
  // its proportional share.
  const totalShardRowCount = shards.reduce((sum, shard) => sum + countShardCandidateRows(shard.sectionContent), 0)
  const shardCeilingWarnings = shards
    .map((shard) => ({ shard, estimate: estimateShardCandidateCount(shard.sectionContent, spineForEstimate?.dimensions, totalShardRowCount) }))
    .filter(({ estimate }) => estimate > SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD)
    .map(({ shard, estimate }) => `shard "${shard.slug}" estimates ~${estimate} candidate scenarios (threshold ${SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD})`)
  for (const w of shardCeilingWarnings) {
    console.warn(`[phase4a-shard-ceiling] ${w} — no truncation, drafting proceeds; consider a finer ledger split if this shard becomes unwieldy.`)
  }
  // Item 003 fix round 3 (finding 2): thread the round-feedback artifact (written by
  // repairPoisonedCacheOnError / runValidations) into every shard prompt, mirroring the legacy
  // prependRoundFeedback pattern — a re-dispatched agent must see WHY the prior round failed,
  // not retry blind toward the attempts ceiling.
  const shardRoundFeedback = await loadSpawnRoundFeedback(runDir, 'phase4a')
  const agents = shards.map((shard) => {
    const outputFragmentPath = join(runDir, 'drafts', `qa_plan_phase4a_shard_${shard.slug}_r${round}.md`)
    return {
      agentId: `phase4a-shard-${shard.slug}`,
      agentName: 'qa-plan-orchestrator',
      prompt: prependSpawnRoundFeedback(buildPhase4aShardDescription({ featureId, runDir, shard, outputFragmentPath }), shardRoundFeedback),
      outputFile: outputFragmentPath,
    }
  })
  const results = await runSourceFamilyAgents(agents)   // throws on first dispatch; precomputed on resume
  // Item 003 fix round 1 (finding 3): a failed/missing/empty shard must never fold into the
  // assembled draft as a silent empty section — validate BEFORE building fragments.
  const shardCheck = validateShardResults(results, shards)
  if (!shardCheck.ok) throw new Error(shardCheck.error)
  const fragments = results.map((r, i) => ({ slug: shards[i].slug, content: r.output }))
  const header = buildPhase4aAssemblyHeader(featureId, state.task)
  // Item 003 fix round 1 (finding 4): assemblePhase4aCandidateDraft now also returns every
  // cross-shard title rename it performed — recorded to the assembly log alongside a console
  // warning so a silent, deterministic rename is never truly silent. Item 003 fix round 1
  // (finding 11): it also returns fixture header-consistency warnings (mergeFixtureGroup),
  // combined below with the pre-dispatch shard-ceiling warnings into ONE log write.
  const { markdown: assembled, renames, warnings: fixtureHeaderWarnings } = assemblePhase4aCandidateDraft(fragments, header)
  for (const r of renames) {
    console.warn(`[phase4a-assembly] renamed cross-shard duplicate title "${r.from}" -> "${r.to}" (shard ${r.shard})`)
  }
  for (const w of fixtureHeaderWarnings) console.warn(`[phase4a-assembly] ${w}`)
  await writePhase4aAssemblyLog(featureId, runDir, round, { renames, warnings: [...shardCeilingWarnings, ...fixtureHeaderWarnings] })
  const assembledPath = join(runDir, 'drafts', `qa_plan_phase4a_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(assembledPath, assembled, 'utf8')
}

// I/O: read the round-feedback artifact runValidations / repairPoisonedCacheOnError write
// (context/<phaseId>_round_feedback.md); '' when absent. Item 003 fix round 3 (finding 2):
// the exhaustive-4a shard and 4c compress-group dispatches consume this the same way legacy
// phases consume round feedback (prependRoundFeedback in promptBuilders.mjs) — gated on file
// PRESENCE rather than the legacy round counter, because these re-dispatches happen within
// the SAME round after the poisoned/rejected output was archived.
async function loadSpawnRoundFeedback(runDir, phaseId) {
  try {
    return await readFile(join(runDir, 'context', `${phaseId}_round_feedback.md`), 'utf8')
  } catch {
    return ''
  }
}

// Pure: mirrors prependRoundFeedback's preamble format exactly (promptBuilders.mjs) so the
// re-dispatched agent sees the prior failures first. No-op when there is no feedback.
function prependSpawnRoundFeedback(prompt, feedback) {
  if (!feedback || !feedback.trim()) return prompt
  return `PRIOR ROUND FEEDBACK — FIX THESE FIRST\n\n${feedback}\n\n---\n\n${prompt}`
}

// I/O: the phase4a assembly log — records cross-shard title renames (finding 4) and fixture
// header-consistency warnings (finding 11) that the mechanical assembler performed/detected.
// Additive audit trail only; never consulted by any validator (it does not gate anything).
// Item 003 fix round 2 (finding 6): written atomically (temp-file + rename) so a crash
// mid-write can never leave a truncated/half-written JSON artifact behind.
async function writePhase4aAssemblyLog(featureId, runDir, round, { renames = [], warnings = [] }) {
  if (renames.length === 0 && warnings.length === 0) return
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeJsonAtomic(join(runDir, 'context', `phase4a_assembly_log_${featureId}_r${round}.json`), { renames, warnings })
}

// Pure: the central H1 + metadata table the shards do not author.
function buildPhase4aAssemblyHeader(featureId, task = {}) {
  const title = String(task.feature_summary || featureId).trim()
  const release = String(task.target_release || task.fix_version || 'TBD').trim()
  return {
    h1: `# Feature QA Plan (${featureId})`,
    metadataTable: ['| Field | Value |', '| --- | --- |', `| Feature | ${title} |`, `| Target Release | ${release} |`].join('\n'),
  }
}

// Item 003 (C-lane): phase-4c compress. Forms same-behavior candidate groups mechanically,
// persists their ids into task (RD-Q3), dispatches one qa-compress agent per multi-member group
// (single-member groups inert), and on --resume applies the dispositions with applyCompressGroups.
// Routes through runSpawnPhase so the attempt/cached-resume guard is exactly phase-1's.
async function spawnPhase4cAgents(featureId, runDir, state) {
  const candidatePath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const candidateDraft = await readRequiredText(candidatePath)
  const round = getNextPhaseRound(state.task, 'phase4c')

  // Form groups once and persist their ids (idempotent across resume — the candidate draft
  // is stable within a round).
  const scenarios = parseDraftScenarioEntries(candidateDraft)
  const groups = groupDuplicateCandidates(findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD))
  const compressGroups = groups.map((members, i) => ({ gid: `g${i}`, members }))
  state.task.compress_groups = compressGroups.map((g) => ({ gid: g.gid, members: g.members }))
  await saveState(state)

  if (compressGroups.length === 0) {
    // No multi-member groups: nothing to compress. The 4c draft is the candidate draft verbatim.
    await writeCompress4cDraft(runDir, round, candidateDraft)
    await writeCompress4cAudit(runDir, featureId, round, { round: 'phase4c', removed: [] })
    return
  }

  // Item 003 fix round 3 (finding 2): thread the round-feedback artifact into every
  // compress-group prompt (see loadSpawnRoundFeedback) — a re-dispatched qa-compress agent
  // must see the prior round's failure, not retry blind toward the attempts ceiling.
  const compressRoundFeedback = await loadSpawnRoundFeedback(runDir, 'phase4c')
  const agents = compressGroups.map((g) => ({
    agentId: `phase4c-${g.gid}`,
    agentName: 'qa-compress',
    prompt: prependSpawnRoundFeedback(buildCompressGroupPrompt({ featureId, runDir, group: g, round, candidateDraft }), compressRoundFeedback),
    outputFile: join(runDir, `compress_group_${g.gid}_r${round}.json`),
  }))
  const results = await runSourceFamilyAgents(agents)   // throws on first dispatch; precomputed on resume

  const dispositions = results.map((r, i) => {
    // Item 003 fix round 1 (finding 3): parse via parseCompressDispositionResult so an
    // agent failure or a malformed-JSON output always surfaces r.agentId/r.error, never a
    // bare JSON.parse SyntaxError with no way to tell which qa-compress agent produced it.
    const parsed = parseCompressDispositionResult(r)
    if (!parsed.ok) throw new Error(parsed.error)
    const shape = validateCompressDispositionShape(parsed.json)
    if (!shape.ok) throw new Error(`PHASE_4C_INVALID_DISPOSITION (${r.agentId}): ${shape.errors.join('; ')}`)
    // Item 003 fix round 1 (finding 8): survivor_title/merged_titles must be actual members of
    // THIS group — an agent naming a title from a different group must fail loud here, not
    // silently target the wrong scenario block (or throw an unrelated ambiguous-title error
    // deep inside applyCompressGroups).
    const membership = validateCompressDispositionMembership(parsed.json, compressGroups[i])
    if (!membership.ok) throw new Error(`PHASE_4C_INVALID_DISPOSITION (${r.agentId}): ${membership.errors.join('; ')}`)
    return parsed.json
  })

  const { plan, auditSidecar } = applyCompressGroups(candidateDraft, dispositions)
  await writeCompress4cDraft(runDir, round, plan)
  await writeCompress4cAudit(runDir, featureId, round, auditSidecar)
}

async function writeCompress4cDraft(runDir, round, plan) {
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`), plan, 'utf8')
}

async function writeCompress4cAudit(runDir, featureId, round, auditSidecar) {
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeJson(join(runDir, 'context', `coverage_preservation_audit_phase4c_r${round}.json`), auditSidecar)
}

// Pure-ish: the qa-compress task prompt for ONE group. Names a non-empty per-group output_file
// and forbids sub-spawning (the two spawn-bridge invariants).
function buildCompressGroupPrompt({ featureId, runDir, group, round, candidateDraft }) {
  const blocks = group.members.map((title) => findAndRenderBlock(candidateDraft, title)).join('\n\n')
  const outputFile = join(runDir, `compress_group_${group.gid}_r${round}.json`)
  return `Compress ONE candidate group for ${featureId}. Group id: ${group.gid}.

Candidate scenario blocks in this group (verbatim from ${runDir}/drafts/qa_plan_phase4a_r${round}.md):

${blocks}

Read ${runDir}/coverage_spine.json \`dimensions[]\` for the iterated dimension context.

Decide per the steps-identical merge licence (steps + expected results identical modulo the iterated value → \`merge\`; divergent expected results → \`keep-separate\`). Write ONE JSON group disposition (the schema is in your role definition) to: ${outputFile}

Do NOT spawn or dispatch any subagents.`
}

// Pure: render a scenario block (title + its indented body) by exact title, for the group prompt.
function findAndRenderBlock(draft, title) {
  const entries = parseDraftScenarioEntries(draft)
  const hit = entries.find((e) => e.title === title.replace(/^<P\d+>\s*/i, '').trim() || e.block.includes(title))
  return hit ? hit.block : `(block for "${title}" not found)`
}

async function runPostValidation(featureId, runDir, phaseId, phaseDurationMs = 0) {
  const state = await loadState(featureId, runDir)
  if (phaseId === 'phase1') {
    await postValidatePhase1(state)
  } else if (phaseId === 'phase3') {
    await postValidatePhase3(featureId, runDir, state)
  } else if (phaseId === 'phase4a') {
    await postValidatePhase4a(featureId, runDir, state, phaseDurationMs)
  } else if (phaseId === 'phase4c') {
    await postValidatePhase4c(featureId, runDir, state)
  } else if (phaseId === 'phase4b') {
    await postValidatePhase4b(runDir, state)
  } else if (phaseId === 'phase5a') {
    await postValidatePhase5a(featureId, runDir, state)
  } else if (phaseId === 'phase5b') {
    await postValidatePhase5b(featureId, runDir, state)
  } else if (phaseId === 'phase6') {
    await postValidatePhase6(runDir, state)
  } else {
    throw new Error(`Unsupported post phase: ${phaseId}`)
  }
}

async function postValidatePhase1(state) {
  const requestedSourceFamilies = normalizeRequestedSourceFamilies(state.task.requested_source_families)
  const spawnHistory = Array.isArray(state.run.spawn_history) ? state.run.spawn_history : []
  const runDir = dirname(state.taskPath)
  const contextArtifactPaths = (await readdir(join(runDir, 'context')).catch(() => []))
    .map((name) => `context/${name}`)
  const spawnPolicy = evaluateSpawnPolicy({ requestedSourceFamilies, spawnHistory })
  const completeness = evaluateEvidenceCompleteness({
    requestedSourceFamilies,
    spawnHistory,
    hasSupportingArtifacts: Boolean(state.run.has_supporting_artifacts),
    contextArtifactPaths,
  })
  const supportingContext = await validateSupportingContextArtifacts(state.task, runDir)

  const failures = [...spawnPolicy.failures, ...completeness.failures, ...supportingContext.failures]
  if (failures.length > 0) {
    const families = new Set()
    requestedSourceFamilies.forEach((sourceFamily) => {
      const entries = spawnHistory.filter((entry) => normalizeRequestedSourceFamilies([entry.source_family || entry.sourceFamily]).includes(sourceFamily))
      if (entries.length !== 1) {
        families.add(sourceFamily)
        return
      }
      const artifactCheck = evaluateSourceArtifactCompleteness({
        sourceFamily,
        artifactPaths: entries[0].artifact_paths || entries[0].artifactPaths || [],
      })
      if (!artifactCheck.ok) {
        families.add(sourceFamily)
      }
    })

    families.forEach((family) => console.error(`REMEDIATION_REQUIRED: ${family}`))
    const error = new Error(failures.join('; '))
    error.code = 2
    throw error
  }

  state.task.current_phase = 'phase_1_evidence_gathering'
  state.task.overall_status = 'in_progress'
  state.run.data_fetched_at = new Date().toISOString()
  state.run.supporting_context_generated_at = supportingContext.generated ? new Date().toISOString() : state.run.supporting_context_generated_at
  await updateRequestFulfillmentForPhase(state, 'phase1', supportingContext.executionLog)
  await saveState(state)
  console.log('PHASE_1_COMPLETE')
}

// Pure: rough per-run evidence-size signal feeding the priority budget (Task
// 2.3, spec §3). Counts populated rows under `## Scenario Mapping Table` —
// the same section validateCoverageLedger inspects — mirroring the FULL
// extractScenarioRows rule from qaPlanValidators.mjs: header/separator skip
// PLUS the >= 5 cells (minCells) filter that drops stray short lines (e.g. a
// bare `- note` bullet or a truncated 2-cell `| a | b |` row) so they are not
// miscounted as scenario rows (not exported from there, so reimplemented
// locally rather than widening that module's surface for this placeholder
// metric).
export function countLedgerRows(content) {
  const MIN_CELLS = 5
  const heading = '## Scenario Mapping Table'
  const text = String(content || '')
  const start = text.indexOf(`${heading}\n`)
  if (start === -1) return 0
  const rest = text.slice(start + heading.length + 1)
  const nextHeadingOffset = rest.search(/\n##\s+/)
  const section = (nextHeadingOffset === -1 ? rest : rest.slice(0, nextHeadingOffset)).trim()
  if (!section || /^-?\s*none\s*$/i.test(section)) return 0
  const lines = section.split('\n').map((line) => line.trim())
  const skipIndices = new Set()
  lines.forEach((line, index) => {
    if (!/^\|[\s\-:|]+\|$/.test(line)) return
    skipIndices.add(index)
    if (index > 0) skipIndices.add(index - 1)
  })
  return lines
    .filter((line, index) => !skipIndices.has(index) && (line.startsWith('- ') || line.startsWith('|')))
    .map((line) => (line.startsWith('- ')
      ? line.slice(2).split('|').map((cell) => cell.trim())
      : line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())))
    .filter((cells) => cells.length >= MIN_CELLS).length
}

// I/O: load coverage_spine.json — used by the phase-6
// vocabulary/spine-coverage validators (Task 3.5, spec §3-§4). Run-dir root,
// not context/ — matches the phase 2.5 writer's contract
// (docs/2026-07-11-qa-plan-structural-coverage/items/001-plan.md:2340, Task
// 4.5: `const spinePath = join(runDir, 'coverage_spine.json')`). Absent file
// -> {} (pre-Milestone-④ runs have no spine at all, and postValidatePhase6
// skips its validators entirely when `{}.platform_matrix` is undefined;
// countSpineDimensionValues({}) is 0). Malformed JSON -> {} too, same
// degrade-not-crash policy as loadAuditSidecar. NOTE: phase-3 call sites
// (postValidatePhase3, preparePhase3Artifacts) do NOT use this — they use
// the strict loadCoverageSpineOrThrow below (Task 4.6 review fix, spec §2).
// By the time phase 6 runs, a malformed spine would already have hard-failed
// phase 3, so this permissive loader never actually masks a corrupted spine
// in practice; it stays permissive here to keep pre-Milestone-④ (no phase
// 2.5 at all) runs green.
export async function loadCoverageSpine(runDir, featureId) {
  const spinePath = join(runDir, 'coverage_spine.json')
  if (!(await fileExists(spinePath))) return {}
  try {
    return await readJson(spinePath, {})
  } catch (err) {
    console.warn(`coverage_spine.json at ${spinePath} is not valid JSON (${err.message}); treating as absent.`)
    return {}
  }
}

// I/O: strict variant of loadCoverageSpine for the two phase-3 call sites
// (Task 4.6 review fix, controller decision, spec §2). Absent file -> {}
// (same back-compat degrade as loadCoverageSpine — pre-Milestone-④ runs have
// no spine at all). MALFORMED-but-present file -> throws
// PHASE_3_MALFORMED_SPINE rather than degrading: a malformed spine is a
// corrupted run artifact, not an unreachable source, so silently seeding
// zero rows would be the exact silent-drop failure mode spec §2 exists to
// prevent. Mirrors runPhase2_5.mjs's loadExistingSpineOrThrow contract
// (same distinguish-ENOENT-from-parse-error shape, same "regenerate or fix"
// remediation), keyed to a phase-3-specific marker so the two phases' failure
// modes are independently greppable.
export async function loadCoverageSpineOrThrow(runDir, featureId) {
  const spinePath = join(runDir, 'coverage_spine.json')
  if (!(await fileExists(spinePath))) return {}
  try {
    return await readJson(spinePath, {})
  } catch (err) {
    throw new Error(
      `PHASE_3_MALFORMED_SPINE: ${spinePath} (feature ${featureId}) is not valid JSON: ${err.message}. ` +
      'Regenerate via phase2_5 or fix the file, then re-run with --resume.'
    )
  }
}

// Pure: normalize one seedLedgerFromSpine row into the ledger-candidate shape
// coverageLedger.mjs's normalizeCandidate expects. The id-chain contract
// (expandSpineToLedgerRows -> validateSpineCoverage -> buildLedgerMappingTable)
// requires knowledge_pack_row_id to be set to EXACTLY the spine row's `id`
// string (`${dimensionId}:${value}` or the interaction id) — no renaming, no
// similarity matching. `title` seeds a human-readable placeholder (the id
// itself); the phase-3 agent that rewrites the ledger is expected to replace
// it with a real scenario title where one exists. Non-spine rows (analog-gate
// candidates already ledger-shaped) pass through unchanged.
function toLedgerCandidate(row) {
  if (row.origin !== 'spine') return row
  return {
    knowledge_pack_row_id: row.id,
    row_type: row.kind,
    title: row.id,
    status: row.status,
    match_method: 'spine',
    query_source: row.source,
  }
}

// Pure: ledger candidates -> {row_id: title}, the "resolves to a live
// scenario title" mapping validateSpineCoverage checks a spine row id
// against (spec §4). knowledge_pack_row_id is the id column of the ledger's
// Scenario Mapping Table; Milestone ④'s spine resolver (phase 2.5) is
// expected to populate it with the same dimensionId:value / interaction-id
// strings the spine uses, so a spine row and a ledger row line up by exact
// id — no similarity matching.
export function buildLedgerMappingTable(coverageLedgerDocument) {
  const candidates = Array.isArray(coverageLedgerDocument?.candidates) ? coverageLedgerDocument.candidates : []
  return Object.fromEntries(
    candidates
      .filter((candidate) => candidate.knowledge_pack_row_id && candidate.title)
      .map((candidate) => [candidate.knowledge_pack_row_id, candidate.title]),
  )
}

// Item 005 (fourth live defect): the spine-coverage mapping table the 4c/6 validation
// call sites hand to validateSpineCoverage. Legacy mode: byte-identical to
// buildLedgerMappingTable (no augmentation) — the ledger's Scenario Mapping Table is
// the sole authority, exactly as before. EXHAUSTIVE mode (task.drafting_mode stamp,
// never live env): per-value scenarios are born in phase 4a AFTER phase 3 authored the
// ledger, so `<dim>:<value>` rows carry dangling phase-3 placeholder titles — the
// mapping is mechanically augmented from the draft's own scenarios before validation
// (augmentSpineMappingFromDraft; ledger entries resolving to a live scenario keep
// precedence, derivation fills only absent/dangling ids). Phase 4b has no
// spine-coverage call site — only 4c and 6 consult this.
// Augments in BOTH drafting modes. This was exhaustive-only, with legacy pinned
// as "byte-identical, no derived entries" — but `seedLedgerFromSpine` seeds
// placeholder candidates (title === knowledge_pack_row_id) UNCONDITIONALLY, so
// any legacy run carrying a coverage spine built a mapping whose every entry
// named a title no live scenario has. Phase 6's spine-coverage gate then failed
// every dimension-value row, and its `return_to_phase: phase5b` bounce could not
// clear it: no draft edit can fix a mapping defect. Legacy + spine was
// structurally unpassable (observed on the BCIN-8194 live run, 40/40 rows).
//
// Safe because augmentSpineMappingFromDraft yields to reality — a ledger entry
// that resolves to a LIVE scenario always wins, so this only fills entries that
// were already dead, and a spine value no scenario proves stays underived and
// still fails the gate.
export function resolveSpineMappingTable(task, coverageLedger, scenarios, spine) {
  const base = buildLedgerMappingTable(coverageLedger)
  return augmentSpineMappingFromDraft(spine, scenarios, base)
}

async function postValidatePhase3(featureId, runDir, state) {
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
  const content = await readRequiredText(ledgerPath)
  assertValidation(validateCoverageLedger(content), 'coverage ledger')
  // Fix 2 gate: every wiki article retrieved in Phase 0 must be dispositioned
  // in the ledger's `## Prior Knowledge Applied` section. Inert when none were
  // retrieved (empty slug list).
  const wikiSlugs = Array.isArray(state.run?.wiki_knowledge_slugs) ? state.run.wiki_knowledge_slugs : []
  assertValidation(validatePriorKnowledgeApplied(content, wikiSlugs), 'prior knowledge applied')
  const researchValidation = await validateDeepResearchArtifacts(featureId, runDir, state.task)
  if (!researchValidation.ok) {
    throw new Error(researchValidation.failures.join('; '))
  }
  await writeArtifactLookup(featureId, runDir)

  // Priority budget (spec §3): computed deterministically once the ledger is
  // finished, written to task.json, and injected into the 4a/4b prompts.
  // Enforcement is tolerance-banded at phase 6 (Task 2.3).
  const ledgerRows = countLedgerRows(content)
  const spineDimensionValues = countSpineDimensionValues(await loadCoverageSpineOrThrow(runDir, featureId))
  const priorityBudget = computePriorityBudget({ ledgerRows, spineDimensionValues })
  state.task.priority_budget = { ...priorityBudget, count_at_phase3: ledgerRows }

  // Item 003 fix round 1 (finding 1): stamp task.drafting_mode ONCE — this is "phase-4a start"
  // (phase 3 is the last thing to complete before phase 4a dispatches). An existing stamp wins
  // unconditionally; env is consulted only to seed the very first stamp. Every other
  // mode-sensitive site downstream reads this stamp, never process.env again.
  if (draftingModeContradictsEnv(state.task, process.env)) {
    console.warn(`[phase3] drafting_mode stamp ("${state.task.drafting_mode}") contradicts the current FQPO_EXHAUSTIVE_DRAFT env value — honoring the stamp for this run.`)
  }
  state.task.drafting_mode = nextDraftingModeStamp(state.task, process.env)

  // Item 003 (RD-Q3): persist the exhaustive-4a shard slugs into task so
  // resolvePhaseSpawnOutputFiles (a pure fn of task) can enumerate the per-shard
  // output files — mirroring requested_source_families. Flag-gated: flag-off leaves
  // task.json byte-identical (no phase4a_shards key).
  if (isExhaustiveMode(state.task)) {
    state.task.phase4a_shards = planPhase4aShards(content).map((s) => s.slug)
  }

  state.task.current_phase = 'phase_3_coverage_mapping'
  state.run.coverage_ledger_generated_at = new Date().toISOString()
  state.run.deep_research_generated_at = new Date().toISOString()
  state.run.deep_research_fallback_used = researchValidation.fallbackUsed
  await updateRequestFulfillmentForPhase(state, 'phase3', researchValidation.executionLog)
  await saveState(state)
  console.log('PHASE_3_COMPLETE')
}

async function postValidatePhase4a(featureId, runDir, state, phaseDurationMs = 0) {
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const content = await readRequiredText(draftPath)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  // Item 003 (criterion 6, RD-Q1): exhaustive-mode pre-compress titles are transient, so
  // the JST-present check is deferred to phase4b (authored from the now-final compressed
  // draft), not dropped. Legacy path is unchanged.
  // Item 003 fix round 1 (finding 1): reads the STICKY task.drafting_mode stamp, never live env.
  const exhaustive = isExhaustiveMode(state.task)
  const jstCheck = exhaustive
    ? []
    : [{ label: 'phase4a journey synthesis table', result: validateJourneySynthesisTablePresent(content, { featureClassification: resolveFeatureClassification(state.task) }) }]
  await runValidations('phase4a', runDir, [
    { label: 'phase4a round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase4a', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase4a subcategory draft', result: validatePhase4aSubcategoryDraft(content, buildDesignValidationContext(state.task)) },
    { label: 'phase4a draft', result: validateExecutableSteps(content, { designVocab }) },
    { label: 'phase4a internal state invariants', result: validateInternalStateInvariants(content, { designVocab }) },
    ...jstCheck,
    { label: 'phase4a draft usage section', result: validateNoDraftUsageSection(content) },
  ])
  state.task.current_phase = 'phase_4a_subcategory_draft'
  updateLatestDraftMetadata(state.task, draftPath, 'phase4a')
  state.run.draft_generated_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  await writePhase4aBreakdown(featureId, runDir, phaseDurationMs)
  console.log('PHASE_4A_COMPLETE')
}

// Item 003 (criteria 11, 12, 13, 14): 4c post-conditions. Re-prove coverage over the 4a→4c
// boundary with the EXISTING validators (additive-only), then record the post-compress budget
// diagnostic. Nothing may disappear from 4a→4c without a sidecar row.
async function postValidatePhase4c(featureId, runDir, state) {
  const round = getNextPhaseRound(state.task, 'phase4c')
  // Item 003 fix round 1 (finding 2): the phase4a "before" is resolved via resolveDraftPath —
  // the SAME resolver spawnPhase4cAgents used to build the candidate this round — never by
  // reconstructing `qa_plan_phase4a_r<phase4c's own round>.md`. Phase4a's round counter and
  // phase4c's round counter are independent (a multi-round 4a paired with a single-round 4c is
  // the ordinary case, not an edge case); using phase4c's round to guess phase4a's path
  // silently picks a stale/nonexistent candidate draft as soon as the two diverge.
  const candidatePath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const compressedPath = join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`)
  const candidateDraft = await readRequiredText(candidatePath)
  const compressedDraft = await applyPendingReviewNoticeAtBoundary(compressedPath, await readRequiredText(compressedPath), state.task, featureId)
  const auditSidecar = (await readJson(join(runDir, 'context', `coverage_preservation_audit_phase4c_r${round}.json`), {})) || {}

  const spine = await loadCoverageSpine(runDir, featureId)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const compressedScenarios = spine?.platform_matrix ? parseQaPlan(compressedDraft).scenarios : []
  // Item 005: BOTH modes augment the ledger mapping from the compressed draft's own
  // scenarios (see resolveSpineMappingTable). Legacy was excluded until the BCIN-8194
  // live run proved legacy+spine structurally unpassable without it.
  const spineMappingTable = resolveSpineMappingTable(state.task, coverageLedger, compressedScenarios, spine)
  const dupOnCompressed = findDuplicateCandidates(parseDraftScenarioEntries(compressedDraft), COMPRESS_GROUP_THRESHOLD)

  const spineChecks = spine?.platform_matrix
    ? [{ label: 'phase4c spine coverage per-value', result: validateSpineCoverage(spine, compressedScenarios, spineMappingTable) }]
    : []

  await runValidations('phase4c', runDir, [
    { label: 'phase4c coverage preservation', result: validateDraftCoveragePreservation(candidateDraft, compressedDraft, { auditSidecar, allowTopLayerChange: false }) },
    { label: 'phase4c audit sidecar shape', result: validateAuditSidecar(auditSidecar) },
    { label: 'phase4c journey synthesis preservation', result: validateJourneySynthesisTablePreservation(candidateDraft, compressedDraft, { auditSidecar }) },
    { label: 'phase4c parse-lint baseline', result: toParseLintValidation(parseLintBaseline(compressedDraft)) },
    ...spineChecks,
  ])

  if (dupOnCompressed.length > 0) {
    console.log(`PHASE_4C_DUPLICATE_CANDIDATES: ${dupOnCompressed.length} pair(s) still above threshold ${COMPRESS_GROUP_THRESHOLD} — reported (hints only)`)
  }

  // Budget-as-diagnostic (criterion 13): recompute AFTER 4c; feed NO prompt.
  const ledgerContent = await readRequiredText(join(runDir, 'context', `coverage_ledger_${featureId}.md`))
  const ledgerRows = countLedgerRows(ledgerContent)
  const spineDimensionValues = countSpineDimensionValues(spine)
  const { budget, formula } = computePriorityBudget({ ledgerRows, spineDimensionValues })
  const diagnostic = buildPriorityBudgetDiagnostic({ candidateDraft, compressedDraft, budget, formula, now: new Date() })
  state.task.priority_budget_diagnostic = diagnostic
  state.run.priority_budget_diagnostic = diagnostic   // run telemetry

  state.task.current_phase = 'phase_4c_compress'
  updateLatestDraftMetadata(state.task, compressedPath, 'phase4c')
  state.task.latest_draft_path = compressedPath
  state.task.latest_draft_phase = 'phase4c'
  state.task.phase4c_round = round
  state.run.draft_generated_at = new Date().toISOString()
  await saveState(state)
  console.log('PHASE_4C_COMPLETE')
}

// Pure: adapt parseLintBaseline's { ok, regions } to the runValidations { ok, failures } shape.
function toParseLintValidation(lint) {
  return { ok: lint.ok, failures: lint.ok ? [] : lint.regions.map((r) => `parse-lint: line ${r.line} expected ${r.expectedIndent}, got ${r.got}`), warnings: [] }
}

// Auto-strip dead-fixture rows before validation so the dead-fixture advisory
// can no longer recur across phase4b → phase6 review loops (BCIN-7624 regression).
// Rewrites the draft on disk and logs which fixtures were removed.
async function autoStripDeadFixtures(draftPath, content, phaseId) {
  const { markdown, stripped } = stripDeadFixtures(content)
  if (stripped.length === 0) return content
  await writeFile(draftPath, markdown, 'utf8')
  console.log(`[${phaseId}] stripped ${stripped.length} dead fixture row(s): ${stripped.join(', ')}`)
  return markdown
}

// Item 5.5: apply the deterministic pending-review notice at a persisted-plan
// write boundary (phase 4b, 4c, 5a, 5b, 6 — finalization and refine apply the
// same renderer at their own write points). `task` is the phase's own
// state.task, already carrying the `capability_draft_pending_review` marker
// runPhase2_5.mjs/refine.mjs stamp — this reads it, never re-derives it. Only
// writes back to disk when injection actually changed the bytes, mirroring
// autoStripDeadFixtures' own write-only-if-changed shape. Exported so the
// write-only-if-changed contract stays directly testable without driving the
// full phase harness (this repo's established pattern for phase-internal I/O
// helpers — see stripDeadFixtures.mjs, unit-tested standalone, wired here
// via the thin unexported autoStripDeadFixtures).
export async function applyPendingReviewNoticeAtBoundary(draftPath, content, task, featureId) {
  const pendingReview = task?.capability_draft_pending_review ?? null
  const updated = applyCapabilityPendingReviewNotice(content, pendingReview, featureId)
  if (updated !== content) await writeFile(draftPath, updated, 'utf8')
  return updated
}

async function postValidatePhase4b(runDir, state) {
  const featureId = state.task.feature_id
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase4b')
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase4b')
  const [beforeContent, rawContent] = await Promise.all([
    readRequiredText(beforePath),
    readRequiredText(draftPath),
  ])
  const content = await applyPendingReviewNoticeAtBoundary(
    draftPath,
    await autoStripDeadFixtures(draftPath, rawContent, 'phase4b'),
    state.task,
    featureId,
  )
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  // Item 003 (RD-Q1): exhaustive mode defers the JST-present check from 4a to 4b — the
  // compressed draft's titles are now final, so 4b is where a NEW JST must actually exist.
  // Legacy path is unchanged (no presence check at 4b; 4a's check already ran).
  // Item 003 fix round 1 (finding 1): reads the STICKY task.drafting_mode stamp, never live env.
  const exhaustive = isExhaustiveMode(state.task)
  const jstPresentCheck = exhaustive
    ? [{ label: 'phase4b journey synthesis table', result: validateJourneySynthesisTablePresent(content, { featureClassification: resolveFeatureClassification(state.task) }) }]
    : []
  await runValidations('phase4b', runDir, [
    { label: 'phase4b round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase4b', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase4b coverage preservation', result: validateDraftCoveragePreservation(beforeContent, content, { allowTopLayerChange: true }) },
    { label: 'phase4b journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, content) },
    ...jstPresentCheck,
    { label: 'phase4b category layering', result: validatePhase4bCategoryLayering(content, buildDesignValidationContext(state.task)) },
    { label: 'phase4b canonical layer completeness', result: validateCanonicalLayerCompleteness(content, buildCanonicalCompletenessContext(state.task)) },
    { label: 'phase4b hierarchy', result: validateXMindMarkHierarchy(content) },
    { label: 'phase4b executable steps', result: validateExecutableSteps(content, { designVocab }) },
    { label: 'phase4b internal state invariants', result: validateInternalStateInvariants(content, { designVocab }) },
    { label: 'phase4b e2e minimum', result: validateE2EMinimum(content, { featureClassification: resolveFeatureClassification(state.task) }) },
    { label: 'phase4b draft usage section', result: validateNoDraftUsageSection(content) },
    { label: 'phase4b pre-requisites', result: validatePreRequisitesPlan(content) },
  ])
  state.task.current_phase = 'phase_4b_top_category_draft'
  updateLatestDraftMetadata(state.task, draftPath, 'phase4b')
  state.run.draft_generated_at = new Date().toISOString()
  await saveState(state)
  console.log('PHASE_4B_COMPLETE')
}

export function logBypassEntries(run, phaseId, reviewDeltaContent) {
  if (!run || typeof run !== 'object') return
  const bypassEntries = extractBypassEntries(getAdvisorySection(reviewDeltaContent))
  for (const entry of bypassEntries) {
    appendBypassAuditLog(run, phaseId, entry.findingId, entry.reviewerId, entry.reason)
  }
}

export async function emitGestureLintArtifact(featureId, runDir, draftPath) {
  const figmaPath = join(runDir, 'context', `figma_metadata_${featureId}.md`)
  const outPath = join(runDir, 'context', `gesture_lint_${featureId}.md`)

  let figmaBody = ''
  try { figmaBody = await readFile(figmaPath, 'utf8') } catch { figmaBody = '' }

  let draftBody = ''
  let draftReadError = null
  try { draftBody = await readFile(draftPath, 'utf8') } catch (err) { draftReadError = err }

  if (!figmaBody) {
    await writeFile(outPath, '# Gesture Shorthand Lint\n\n_no figma_metadata available — gesture lint skipped._\n', 'utf8')
    return
  }

  if (draftReadError) {
    const reason = draftReadError.code === 'ENOENT' ? 'draft missing' : `draft unavailable (${draftReadError.code || draftReadError.message})`
    await writeFile(
      outPath,
      `# Gesture Shorthand Lint\n\n_${reason} at ${draftPath} — gesture lint skipped._\n`,
      'utf8',
    )
    return
  }

  const { warnings } = lintGestureShorthand(draftBody, figmaBody)
  if (warnings.length === 0) {
    await writeFile(outPath, '# Gesture Shorthand Lint\n\n0 warnings (no warnings).\n', 'utf8')
    return
  }

  const rows = warnings.map((w) =>
    `| line ${w.line_number} | ${w.ui_element} | ${w.leaked_token} | ${w.leaf_text.replace(/\|/g, '\\|')} |`
  )
  const body = [
    '# Gesture Shorthand Lint',
    '',
    `${warnings.length} warning(s):`,
    '',
    '| location | ui_element | leaked_token | leaf_text |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n')
  await writeFile(outPath, body, 'utf8')
}

// Pure: build zero or one runValidations check entry that schema-validates
// the round's audit sidecar via validateAuditSidecar (Task 3.1). Task 3.2
// only wired auditedRemovals() into the preservation validators — that
// helper accepts any row with a truthy removed_title, so a malformed
// disposition/reason/target_title silently suppressed a real regression
// (Task 3.3 mandated obligation #2). Skips the check when the sidecar is
// absent ({} from loadAuditSidecar) so runs with no removals stay silent.
function buildAuditSidecarShapeCheck(label, sidecar, advisoryContext) {
  if (!sidecar || Object.keys(sidecar).length === 0) return []
  return [{ label, result: validateAuditSidecar(sidecar), advisoryContext }]
}

async function postValidatePhase5a(featureId, runDir, state) {
  const reviewNotesPath = join(runDir, 'context', `review_notes_${featureId}.md`)
  const reviewDeltaPath = join(runDir, 'context', `review_delta_${featureId}.md`)
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5a')
  const afterPath = await resolveDraftPath(state.task, runDir, 'phase5a')

  const reviewNotesContent = await readRequiredText(reviewNotesPath)
  const reviewDeltaContent = await readRequiredText(reviewDeltaPath)
  const beforeContent = await readRequiredText(beforePath)
  // Item 5.5: injected BEFORE the no-diff check below — a review round whose
  // ONLY effect was dropping the pending-review row (nothing else revised)
  // must still read as "no real change", not be masked by re-injecting the
  // row first and only then comparing.
  const afterContent = await applyPendingReviewNoticeAtBoundary(afterPath, await readRequiredText(afterPath), state.task, featureId)
  // On 'accept' verdict (e.g. "- accept" in Final Disposition) the orchestrator may pass through the draft unchanged
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(reviewDeltaContent)) {
    throw new Error(formatStructuredHalt({
      phaseId: 'phase5a',
      reason: 'phase5a-no-diff',
      expectedInput: beforePath,
      expectedOutput: `${afterPath} (must differ from EXPECTED_INPUT when the disposition is not 'accept')`,
      nextAction: `Either edit ${afterPath} to address findings in context/review_notes_${featureId}.md, or set the Final Disposition in context/review_delta_${featureId}.md to '- accept', then run with --resume.`,
    }))
  }

  const auditReqs = await listContextAuditRequirements(runDir, featureId)
  const roundProgression = validateRoundProgression({ task: state.task, phaseId: 'phase5a', producedDraftPath: afterPath, expectedDraftPath: '' })
  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const acAudit = validateAcceptanceCriteriaCoverageAudit(reviewNotesContent)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  // spec §3 (Task 2.5b): once the priority budget is reached, the coverage
  // completeness lens audit's pairing requirement (status=fail lens rows
  // MUST be paired with a BF-LENS-<id> Blocking Finding) demotes to advisory
  // — a lens gap past budget is advice, not a forced add-scenario finding.
  // No priority_budget on task.json (older runs / no ledger) -> false, so
  // the gate stays blocking — byte-identical back-compat.
  // Item 003 (RD-Q5): in the exhaustive path the 9-lens audit is ALWAYS blocking — never
  // compute/pass overBudget. The legacy path keeps the isDraftOverPriorityBudget-keyed
  // demotion for byte-equivalence (criterion 2d). The now-dead legacy demotion is a bound
  // follow-up removed when item 005 flips the default (ADR 0021).
  // Item 003 fix round 1 (finding 1): reads the STICKY task.drafting_mode stamp, never live env.
  const overLensBudget = isExhaustiveMode(state.task)
    ? false
    : isDraftOverPriorityBudget(afterContent, state.task?.priority_budget)
  const phase5aAuditSidecar = await loadAuditSidecar(runDir, 'phase5a', parseRoundFromDraftPath(afterPath))
  await runValidations('phase5a', runDir, [
    { label: 'phase5a context coverage audit', result: validateContextCoverageAudit(reviewNotesContent, auditReqs, {
      requireSupportingAuditSection: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
      requireDeepResearchAuditSection: Array.isArray(state.task.deep_research_topics) && state.task.deep_research_topics.length > 0,
    }) },
    { label: 'phase5a coverage preservation audit', result: validateCoveragePreservationAudit(reviewNotesContent, beforeContent, afterContent) },
    { label: 'phase5a section review checklist', result: validateSectionReviewChecklist(reviewNotesContent) },
    { label: 'phase5a artifact inventory coverage', result: validateArtifactInventoryCoverage(reviewNotesContent) },
    { label: 'phase5a journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar: phase5aAuditSidecar }) },
    { label: 'phase5a review delta', result: validateReviewDelta(reviewDeltaContent) },
    { label: 'phase5a executable steps', result: validateExecutableSteps(afterContent, { designVocab }) },
    { label: 'phase5a internal state invariants', result: validateInternalStateInvariants(afterContent, { designVocab }) },
    { label: 'phase5a round progression', result: roundProgression },
    { label: 'phase5a acceptance gate', result: validatePhase5aAcceptanceGate(reviewNotesContent, reviewDeltaContent, roundProgression.failures, {
      unsatisfiedBlockingRequirements: collectUnsatisfiedBlockingRequirements(requestFulfillment),
      unresolvedPackRows: collectUnresolvedPackRows(coverageLedger?.candidates || []),
      unmappedAcIds: acAudit.unmappedAcIds,
    }) },
    { label: 'phase5a AC coverage audit', result: acAudit },
    { label: 'phase5a coverage completeness lens audit', result: validateCoverageCompletenessLensAudit(reviewNotesContent, { overBudget: overLensBudget }), advisoryContext: { run: state.run, phaseId: 'phase5a' } },
    { label: 'phase5a draft usage section', result: validateNoDraftUsageSection(afterContent) },
    ...buildAuditSidecarShapeCheck('phase5a audit sidecar shape', phase5aAuditSidecar),
  ])

  logBypassEntries(state.run, 'phase5a', reviewDeltaContent)

  state.task.current_phase = 'phase_5a_review_refactor'
  state.task.return_to_phase = extractReturnToPhase(reviewDeltaContent, ['## Verdict After Refactor', '## Final Disposition'])
  updateLatestDraftMetadata(state.task, afterPath, 'phase5a')
  state.run.review_completed_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_5A_COMPLETE')
}

async function postValidatePhase5b(featureId, runDir, state) {
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase5b')
  const checkpointAuditPath = join(runDir, 'context', `checkpoint_audit_${featureId}.md`)
  const checkpointDeltaPath = join(runDir, 'context', `checkpoint_delta_${featureId}.md`)
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase5b')
  const [checkpointAuditContent, checkpointDeltaContent, beforeContent, rawAfterContent] = await Promise.all([
    readRequiredText(checkpointAuditPath),
    readRequiredText(checkpointDeltaPath),
    readRequiredText(beforePath),
    readRequiredText(draftPath),
  ])
  // Item 5.5: injected BEFORE the no-diff check below (same reasoning as
  // phase5a — a round that only dropped the pending-review row must still
  // read as "no real change").
  const afterContent = await applyPendingReviewNoticeAtBoundary(draftPath, rawAfterContent, state.task, featureId)
  // On 'accept' verdict (e.g. "- accept" in Final Disposition) the orchestrator may pass through the draft unchanged
  if (beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(checkpointDeltaContent)) {
    throw new Error(formatStructuredHalt({
      phaseId: 'phase5b',
      reason: 'phase5b-no-diff',
      expectedInput: beforePath,
      expectedOutput: `${draftPath} (must differ from EXPECTED_INPUT when the disposition is not 'accept')`,
      nextAction: `Either edit ${draftPath} to address findings in context/checkpoint_audit_${featureId}.md, or set the Final Disposition in context/checkpoint_delta_${featureId}.md to '- accept', then run with --resume.`,
    }))
  }

  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const phase5bAuditSidecar = await loadAuditSidecar(runDir, 'phase5b', parseRoundFromDraftPath(draftPath))
  await runValidations('phase5b', runDir, [
    { label: 'phase5b round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase5b', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase5b executable steps', result: validateExecutableSteps(afterContent, { designVocab }) },
    { label: 'phase5b reviewed coverage preservation', result: validateDraftCoveragePreservation(beforeContent, afterContent, { auditSidecar: phase5bAuditSidecar }) },
    { label: 'phase5b journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, afterContent, { auditSidecar: phase5bAuditSidecar }) },
    { label: 'phase5b checkpoint audit', result: validateCheckpointAudit(checkpointAuditContent, {
      requiredAnalogRowIds: collectRequiredAnalogRowIds(coverageLedger?.candidates || []),
      unresolvedBlockingAnalogRowIds: collectUnresolvedBlockingAnalogRowIds(coverageLedger?.candidates || []),
    }) },
    { label: 'phase5b checkpoint delta', result: validateCheckpointDelta(checkpointDeltaContent) },
    { label: 'phase5b draft usage section', result: validateNoDraftUsageSection(afterContent) },
    ...buildAuditSidecarShapeCheck('phase5b audit sidecar shape', phase5bAuditSidecar),
  ])
  const requestFulfillment = await loadRequestFulfillment(featureId, runDir)
  const unsatisfiedBlockingRequirements = collectUnsatisfiedBlockingRequirements(requestFulfillment)
  if (unsatisfiedBlockingRequirements.length > 0) {
    throw new Error(`phase5b cannot recommend shipment while blocking request requirements remain unsatisfied: ${unsatisfiedBlockingRequirements.join(', ')}`)
  }

  // Task 3.4b: "phase 5b reconciliation surfaces the round's merges to the
  // operator" (spec §4). The merges are the phase5a round's own
  // coverage-preservation audit sidecar — the review/refactor loop that just
  // ran, immediately upstream of this checkpoint.
  //
  // Task 3.4b fix-round-1 (Critical review finding): this round is resolved
  // INDEPENDENTLY of `beforePath`, not from it. `beforePath` comes from
  // resolvePreviousDraftPath, which special-cases task.return_to_phase ===
  // 'phase5b' (the state set after every "return phase5b" checkpoint
  // verdict — references/review-rubric-phase5b.md:46, gated by the
  // `rerunRequested` check above) to return task.latest_draft_path — the
  // PREVIOUS phase5b draft (e.g. qa_plan_phase5b_r1.md, or a
  // _r1_reconciled.md sibling), not a phase5a draft at all. Parsing "the
  // phase5a round" out of that path on a phase5b self-loop (round 2+)
  // silently extracted a phase5b round number instead (or 0 for the
  // _reconciled.md case, which parseRoundFromDraftPath's `_r(\d+)\.md$`
  // pattern does not match), surfacing a stale/wrong phase5a sidecar.
  // findLatestPhaseDraftPath(runDir, 'phase5a') is the same loop-independent
  // primitive resolvePreviousDraftPath itself falls back to on a first
  // phase5b round (previousMap.phase5b === 'phase5a') — reusing it directly
  // here removes the self-loop special case from the picture entirely, so
  // "the phase5a round that fed this phase5b sequence" is correct whether
  // this is the first phase5b round or a self-loop round N.
  // Precomputed into named variables (not inlined) so this read stays
  // distinct, by inspection, from this phase's own
  // loadAuditSidecar(runDir, 'phase5b', ...) call above, and so it does not
  // collide with runPhase.auditSidecar.test.mjs's source-pin test asserting
  // exactly 3 inline loadAuditSidecar(runDir, '<phase>', parseRoundFromDraftPath(...))
  // call sites.
  const phase5aDraftPath = await findLatestPhaseDraftPath(runDir, 'phase5a')
  const phase5aMergesRound = parseRoundFromDraftPath(phase5aDraftPath)
  const phase5aMergesSidecar = await loadAuditSidecar(runDir, 'phase5a', phase5aMergesRound)

  // Item 005 (AC-WIRE-4): non-fatal reconciliation pass. Failure logs but proceeds.
  try {
    await runPhase5bReconciliation(featureId, runDir, { draftPath, state, phase5aMergesSidecar })
  } catch (err) {
    console.warn(`[phase5b-reconcile] non-fatal error: ${err && err.message ? err.message : err}; proceeding with un-reconciled draft.`)
  }

  state.task.current_phase = 'phase_5b_checkpoint_refactor'
  state.task.return_to_phase = extractReturnToPhase(checkpointDeltaContent, ['## Final Disposition'])
  // If reconciliation rewrote latest_draft_path, prefer that; otherwise use draftPath.
  updateLatestDraftMetadata(state.task, state.task.latest_draft_path || draftPath, 'phase5b')
  state.run.review_completed_at = new Date().toISOString()
  await writeArtifactLookup(featureId, runDir)
  await saveState(state)
  console.log('PHASE_5B_COMPLETE')
}

// Pure: build zero or two runValidations check entries for the phase6
// spine-coverage/vocabulary validators (Task 3.5, spec §3-§4, ADR 0012/0015).
// Mirrors buildAuditSidecarShapeCheck's zero-or-N pattern: skipped entirely
// (no entries) when spine.platform_matrix is absent — pre-Milestone-④ runs
// have no coverage_spine.json (loadCoverageSpine returns {}), keeping the
// pipeline green. Extracted (rather than left as an inline ternary spread)
// so "spine absent -> contributes nothing" is directly testable without a
// heavy phase6 fixture.
export function buildSpineValidationChecks(spine, parsedScenarios, spineMappingTable, advisoryContext) {
  if (!spine?.platform_matrix) return []
  return [
    { label: 'phase6 vocabulary tuple membership', result: validateVocabulary(parsedScenarios, spine.platform_matrix, spine.dimensions), advisoryContext },
    { label: 'phase6 spine coverage', result: validateSpineCoverage(spine, parsedScenarios, spineMappingTable), advisoryContext },
  ]
}

async function postValidatePhase6(runDir, state) {
  const featureId = state.task.feature_id
  const draftPath = await resolveDraftPath(state.task, runDir, 'phase6')
  const qualityDeltaPath = join(runDir, 'context', `quality_delta_${featureId}.md`)
  const beforePath = await resolvePreviousDraftPath(state.task, runDir, 'phase6')
  const beforeContent = await readRequiredText(beforePath)
  const rawDraftContent = await readRequiredText(draftPath)
  const draftContent = await applyPendingReviewNoticeAtBoundary(
    draftPath,
    await autoStripDeadFixtures(draftPath, rawDraftContent, 'phase6'),
    state.task,
    featureId,
  )
  const qualityDeltaContent = await readRequiredText(qualityDeltaPath)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const phase6AuditSidecar = await loadAuditSidecar(runDir, 'phase6', parseRoundFromDraftPath(draftPath))
  // Task 3.5 (spec §3-§4): spine-coverage + off-menu vocabulary validators.
  // coverage_spine.json is written by phase 2.5 (Milestone ④, not yet built),
  // so `spine` is routinely `{}` pre-Milestone-④ — the validators below are
  // only appended to runValidations when `spine.platform_matrix` exists.
  const spine = await loadCoverageSpine(runDir, featureId)
  const { scenarios: parsedScenarios } = parseQaPlan(draftContent)
  // Item 005: BOTH modes augment the ledger mapping from the final draft's own
  // scenarios (see resolveSpineMappingTable). Legacy was excluded until the BCIN-8194
  // live run proved legacy+spine structurally unpassable without it.
  const spineMappingTable = resolveSpineMappingTable(state.task, coverageLedger, parsedScenarios, spine)

  const advisoryCtx6 = { run: state.run, phaseId: 'phase6' }
  await runValidations('phase6', runDir, [
    { label: 'phase6 round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase6', producedDraftPath: draftPath, expectedDraftPath: '' }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 reviewed coverage preservation', result: validateDraftCoveragePreservation(beforeContent, draftContent, { auditSidecar: phase6AuditSidecar }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 journey synthesis preservation', result: validateJourneySynthesisTablePreservation(beforeContent, draftContent, { auditSidecar: phase6AuditSidecar }), advisoryContext: advisoryCtx6 },
    // spec §3 (Task 2.4): minScenariosPerCanonical drops to 1-with-justification —
    // the priority budget, not a fixed per-layer floor, is what bounds volume now.
    { label: 'phase6 final layering', result: validateFinalLayering(draftContent, { minScenariosPerCanonical: 1, coverageLedger }), advisoryContext: advisoryCtx6 },
    // spec §3 tolerance band: <= budget passes; <= 1.25x budget is a visible
    // non-blocking warning; > 1.25x hard-fails into the standard rerun loop.
    // No priority_budget on task.json (older runs / no ledger) -> silent
    // no-op pass. budget === 0 IS reachable (explicit-"none" ledger ->
    // ledgerRows 0; spine resolver unbuilt -> spineDimensionValues 0) and is
    // handled distinctly from "absent" by validateBudgetBandForPhase6: band
    // enforcement is waived (placeholder §8.1 formula) but that waiver is a
    // visible, non-blocking warning rather than a silent Infinity fallback.
    { label: 'phase6 priority budget band', result: validateBudgetBandForPhase6(draftContent, state.task?.priority_budget), advisoryContext: advisoryCtx6 },
    { label: 'phase6 executable steps', result: validateExecutableSteps(draftContent, { designVocab }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 internal state invariants', result: validateInternalStateInvariants(draftContent, { designVocab }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 hierarchy', result: validateXMindMarkHierarchy(draftContent), advisoryContext: advisoryCtx6 },
    { label: 'phase6 e2e minimum', result: validateE2EMinimum(draftContent, {
      featureClassification: resolveFeatureClassification(state.task),
      requireJourneySynthesisTable: resolveFeatureClassification(state.task) === 'user_facing',
    }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 quality delta', result: validateQualityDelta(qualityDeltaContent, {
      deep_research_topics: Array.isArray(state.task.deep_research_topics) ? state.task.deep_research_topics : [],
      hasSupportingContext: normalizeIssueKeys(state.task.supporting_issue_keys).length > 0,
      requirePackBackedPreservation: Array.isArray(coverageLedger?.candidates) && coverageLedger.candidates.length > 0,
      beforeContent,
      afterContent: draftContent,
    }), advisoryContext: advisoryCtx6 },
    { label: 'phase6 draft usage section', result: validateNoDraftUsageSection(draftContent), advisoryContext: advisoryCtx6 },
    { label: 'phase6 pre-requisites', result: validatePreRequisitesPlan(draftContent), advisoryContext: advisoryCtx6 },
    ...buildAuditSidecarShapeCheck('phase6 audit sidecar shape', phase6AuditSidecar, advisoryCtx6),
    // Task 3.5 (spec §3-§4, ADR 0012/0015): deterministic, never-by-similarity.
    // Skipped entirely (no entries) when spine.platform_matrix is absent —
    // pre-Milestone-④ runs have no coverage_spine.json, keeping the pipeline
    // green. Case A/B off-menu escalation is reviewer guidance
    // (references/review-rubric-phase6.md); this validator only reports the
    // offending pair/row.
    ...buildSpineValidationChecks(spine, parsedScenarios, spineMappingTable, advisoryCtx6),
  ])

  state.task.current_phase = 'phase_6_quality_refactor'
  state.task.return_to_phase = extractReturnToPhase(qualityDeltaContent, ['## Verdict'])
  updateLatestDraftMetadata(state.task, draftPath, 'phase6')
  state.run.refactor_completed_at = new Date().toISOString()
  await saveState(state)
  console.log('PHASE_6_COMPLETE')
}

async function writePostValidationRecord(runDir, phaseId, validators) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  await writeFile(
    join(evalDir, `${phaseId}_post_validation.json`),
    JSON.stringify({ ok: validators.every((v) => v.ok), validators }, null, 2) + '\n',
    'utf8',
  )
}

/**
 * Pure: build a standardized halt block (QPO-14). The block format is
 *
 *   HALT_REASON: <reason>
 *   PHASE: <phaseId>
 *   EXPECTED_INPUT: <path>           (optional)
 *   EXPECTED_OUTPUT: <path + note>   (optional)
 *   NEXT_ACTION: <verb-led sentence>  (optional)
 *
 *   VALIDATOR_FAILURES:               (when failures.length > 0)
 *     - first failure
 *     - second failure
 *
 * Use this to throw structured halt errors and to write the on-disk halt
 * artifact (`halt_<phase>.md`). The format is stable for tooling to parse.
 */
export function formatStructuredHalt({ phaseId, reason, expectedInput, expectedOutput, nextAction, failures = [] } = {}) {
  const lines = [`HALT_REASON: ${reason || 'unknown'}`, `PHASE: ${phaseId || 'unknown'}`]
  if (expectedInput) lines.push(`EXPECTED_INPUT: ${expectedInput}`)
  if (expectedOutput) lines.push(`EXPECTED_OUTPUT: ${expectedOutput}`)
  if (nextAction) lines.push(`NEXT_ACTION: ${nextAction}`)
  const failureList = Array.isArray(failures) ? failures.filter((line) => String(line || '').trim().length > 0) : []
  if (failureList.length > 0) {
    lines.push('', 'VALIDATOR_FAILURES:')
    for (const failure of failureList) lines.push(`  - ${failure}`)
  }
  return lines.join('\n')
}

async function safeReadTask(runDir) {
  try {
    return JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
  } catch {
    return null
  }
}

async function safeReadFeatureId(runDir) {
  const task = await safeReadTask(runDir)
  return String(task?.feature_id || '').trim()
}

// I/O: archive each failed round output file to a `.rejected-<timestamp>` sibling.
// Removing the round-numbered agent output is what forces the next --resume to
// re-spawn (readExistingOutputIfReady no longer finds cached content) instead of
// re-validating the identical rejected content (Defect B). Best-effort per file.
async function archiveFailedRoundOutputs(outputFiles, timestamp) {
  const archived = []
  for (const outputFile of outputFiles) {
    if (!outputFile || !(await fileExists(outputFile))) continue
    const target = `${outputFile}.rejected-${timestamp}`
    try {
      await rename(outputFile, target)
      archived.push(target)
    } catch { /* archiving is best-effort — never mask the underlying halt */ }
  }
  return archived
}

// I/O: write the round-feedback artifact that prependRoundFeedback consumes on
// the re-spawn (context/<phaseId>_round_feedback.md). Pairs with the output
// archival above so the re-spawned agent sees the prior failures instead of
// silently reproducing them (Defect B). This activates the previously-dead
// in-prompt "read validator feedback on the next attempt" path.
async function writeRoundFeedbackArtifact({ runDir, phaseId, failures }) {
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  const path = join(contextDir, `${phaseId}_round_feedback.md`)
  const body = [
    `# Round feedback — ${phaseId}`,
    '',
    `The previous ${phaseId} round failed post-validation at \`${new Date().toISOString()}\`. Its output was archived (\`.rejected-*\`). Fix every item below on this round before writing your output.`,
    '',
    '## Failures',
    '',
    ...failures.map((failure) => `- ${failure}`),
    '',
  ].join('\n')
  await writeFile(path, body, 'utf8')
  return path
}

async function writeValidatorFeedbackArtifact({ runDir, phaseId, featureId, failures }) {
  // The agent reads this on the next --resume attempt; the path is referenced
  // from phase 4a / phase 4b prompts.
  const safeFeatureId = featureId || 'unknown'
  const contextDir = join(runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  const path = join(contextDir, `validator_feedback_${phaseId}_${safeFeatureId}.md`)
  const body = [
    `# Validator feedback — ${phaseId} (${safeFeatureId})`,
    '',
    `Last attempt failed the post-validation pass at \`${new Date().toISOString()}\`. Read each failure below and fix it before the next attempt.`,
    '',
    '## Failures',
    '',
    ...failures.map((failure) => `- ${failure}`),
    '',
  ].join('\n')
  await writeFile(path, body, 'utf8')
  return path
}

async function writeHaltArtifact({ runDir, phaseId, structuredHalt }) {
  const path = join(runDir, `halt_${phaseId}.md`)
  await writeFile(path, `# Halt — ${phaseId}\n\n\`\`\`\n${structuredHalt}\n\`\`\`\n`, 'utf8')
  return path
}

// Accumulating validator runner. Mirrors assertValidation semantics (prints
// warnings, throws first failure) but also writes a structured post-validation
// record under <runDir>/eval/<phaseId>_post_validation.json so the eval harness
// can seed round feedback.
export async function runValidations(phaseId, runDir, checks, options = {}) {
  const validators = checks.map(({ label, result }) => ({
    name: toSnakeCase(label),
    ok: Boolean(result.ok),
    failures: Array.isArray(result.failures) ? result.failures : [],
  }))
  // Surface any warnings identically to assertValidation
  for (const { label, result, advisoryContext } of checks) {
    for (const warning of result.warnings || []) {
      console.log(`${label} advisory: ${warning}`)
      if (advisoryContext) {
        appendAdvisory(advisoryContext.run, advisoryContext.phaseId, label, warning)
      }
    }
  }
  await writePostValidationRecord(runDir, phaseId, validators)
  const failedChecks = checks.filter(({ result }) => !result.ok)
  if (failedChecks.length === 0) return

  // QPO-13 / QPO-14: write structured feedback artifacts the agent can read on
  // the next --resume attempt, and throw a halt error formatted for operator
  // readability (HALT_REASON / PHASE / NEXT_ACTION + the full failure list).
  const labelledFailures = failedChecks.flatMap(({ label, result }) =>
    (result.failures || []).map((failure) => `${label}: ${failure}`),
  )
  const task = await safeReadTask(runDir)
  const featureId = String(task?.feature_id || '').trim()

  // Defect B — validation-failure repair protocol. The just-failed round's agent
  // output is cached and would short-circuit the next --resume, re-validating the
  // identical rejected content and burning attempts to the cap. Archive it (so the
  // resume re-spawns) and write <phaseId>_round_feedback.md (so the re-spawn prompt
  // carries the failures). Explicit failedOutputFile(s) override the resolved set
  // (used by tests / callers that already know the path).
  const explicitOutputs = [options.failedOutputFile, ...(options.failedOutputFiles || [])].filter(Boolean)
  const outputFiles = explicitOutputs.length > 0
    ? explicitOutputs
    : (featureId ? resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task || {}) : [])
  const archived = await archiveFailedRoundOutputs(outputFiles, nowCompactTimestamp())
  const roundFeedbackPath = await writeRoundFeedbackArtifact({ runDir, phaseId, failures: labelledFailures })

  const feedbackPath = await writeValidatorFeedbackArtifact({ runDir, phaseId, featureId, failures: labelledFailures })
  const nextAction = archived.length > 0
    ? `Read ${feedbackPath} (and ${roundFeedbackPath}) for the per-check failure list. The failed round output was archived (${archived.join(', ')}), so --resume will re-spawn — address every item on the next round.`
    : `Read ${feedbackPath} (and ${roundFeedbackPath}) for the per-check failure list, address every item, then re-run with --resume.`
  const structuredHalt = formatStructuredHalt({
    phaseId,
    reason: 'validation-failed',
    nextAction,
    failures: labelledFailures,
  })
  await writeHaltArtifact({ runDir, phaseId, structuredHalt })
  throw new Error(structuredHalt)
}

function assertValidation(result, label, advisoryContext = null) {
  for (const warning of result.warnings || []) {
    console.log(`${label} advisory: ${warning}`)
    if (advisoryContext) {
      appendAdvisory(advisoryContext.run, advisoryContext.phaseId, label, warning)
    }
  }
  if (!result.ok) {
    throw new Error(`${label} validation failed: ${result.failures.join('; ')}`)
  }
}

// preparePhase3Artifacts seeds the ledger with analog-gate candidates as a
// starting scaffold. In orchestrator mode (SPAWN_BRIDGE=orchestrator) runPhase
// is invoked twice per phase: once before agent dispatch (throws SPAWN_MANIFEST
// and exits) and once after the subagent wrote its output (to trigger
// post-validation). On the second invocation the subagent has already
// rewritten the ledger with the full 13-heading format — re-seeding would
// overwrite that work. The subagent's phase3_output.md harness signal is the
// reliable marker that the dispatch already happened in this run-dir.
export async function isPhase3ResumeAfterDispatch(runDir) {
  return fileExists(join(runDir, 'phase3_output.md'))
}

async function preparePhase3Artifacts(featureId, runDir, state) {
  const contextDir = join(runDir, 'context')
  const coverageLedgerPath = join(contextDir, `coverage_ledger_${featureId}.md`)
  const coverageLedgerJsonPath = join(contextDir, `coverage_ledger_${featureId}.json`)
  applyRequestModel(state.task, featureId)

  // Gap #1: populate analog_gate candidates from jira_related_issues_*.md if present
  let candidates = []
  const jiraRelatedPath = join(contextDir, `jira_related_issues_${featureId}.md`)
  if (await fileExists(jiraRelatedPath)) {
    const jiraRelatedContent = await readFile(jiraRelatedPath, 'utf8')
    candidates = extractAnalogGateCandidates(jiraRelatedContent)
  }

  // Task 4.6 (spec §2): coverage_spine.json rows (phase 2.5) become ledger
  // candidate rows here, so missing dimensions are visible, auditable rows
  // rather than silently absent. Absent spine (pre-Milestone-④ runs, or a
  // run with no routing evidence) -> loadCoverageSpineOrThrow returns {} ->
  // seedLedgerFromSpine adds zero rows (inert, not a failure). MALFORMED
  // spine -> throws PHASE_3_MALFORMED_SPINE (review fix) rather than
  // silently seeding zero rows, agreeing with postValidatePhase3's budget
  // read on the same failure mode — no half-seeded state.
  const spine = await loadCoverageSpineOrThrow(runDir, featureId)
  candidates = seedLedgerFromSpine(spine, candidates).map(toLedgerCandidate)

  const ledger = buildCoverageLedgerArtifacts({ featureId, candidates })
  await writeFile(coverageLedgerPath, ledger.markdown, 'utf8')
  await writeJson(coverageLedgerJsonPath, ledger.json)
}

async function loadCoverageLedgerDocument(featureId, runDir) {
  const jsonPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  if (!(await fileExists(jsonPath))) return null
  return JSON.parse(await readFile(jsonPath, 'utf8'))
}

// Coverage-preservation audit sidecar (spec §4, CONTEXT.md term): the
// per-round JSON qa-refactor (phase5a/5b) or the phase6 draft agent emits
// when a round removes scenarios
// (`{round, removed: [{removed_title, disposition, target_title, reason}]}`).
// Absent file -> {} (back-compat with runs that predate Task 3.1/3.3, and
// with rounds that removed nothing). Unparseable file -> {} rather than a
// thrown SyntaxError: auditedRemovals({}) resolves to an empty audited set,
// so any real removal still surfaces as a "silent coverage regression"
// validation failure instead of crashing post-validation.
//
// Filename is phase-qualified (coverage_preservation_audit_<phaseId>_r<N>.json),
// deliberately DIVERGING from the bare coverage_preservation_audit_r<N>.json
// pinned in spec/CONTEXT.md: round counters are per-phase (task[phaseId +
// '_round'], workflowState.mjs getNextPhaseRound), so a single run dir can
// hold a round-1 draft for phase5a AND phase6 (and phase5b) at once — the
// bare filename would let a later phase's round-N write silently clobber an
// earlier phase's round-N sidecar. See Task 3.3 report for the writeup.
export async function loadAuditSidecar(runDir, phaseId, round) {
  const sidecarPath = join(runDir, `coverage_preservation_audit_${phaseId}_r${round}.json`)
  if (!(await fileExists(sidecarPath))) return {}
  try {
    return JSON.parse(await readFile(sidecarPath, 'utf8'))
  } catch (err) {
    console.warn(`[${phaseId}] coverage-preservation audit sidecar at ${sidecarPath} is not valid JSON (${err.message}); treating as absent.`)
    return {}
  }
}

async function readRequiredText(path) {
  if (!(await fileExists(path))) throw new Error(`Missing required file: ${path}`)
  return readFile(path, 'utf8')
}

export async function selectPromotionSource(runDir, task = null) {
  const taskDraftPath = normalizeDraftPath(runDir, task?.latest_draft_path)
  if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath

  // Newest-phase-first scan. phase4_5 (XF audit) sits between phase5a and phase4b
  // in the pipeline, so it is scanned ahead of phase4b — otherwise a lost task.json
  // would silently promote the pre-XF phase4b draft (Defect C).
  const phases = ['phase6', 'phase5b', 'phase5a', 'phase4_5', 'phase4b', 'phase4a']
  for (const phaseId of phases) {
    const latestPhaseDraft = await findLatestPhaseDraftPath(runDir, phaseId)
    if (latestPhaseDraft) return latestPhaseDraft
  }

  const legacyCandidates = ['qa_plan_v3.md', 'qa_plan_v2.md', 'qa_plan_v1.md']
    .map((name) => join(runDir, 'drafts', name))
  for (const candidate of legacyCandidates) {
    if (await fileExists(candidate)) return candidate
  }
  throw new Error('No draft artifact available for promotion.')
}

export async function resolveDraftPath(task, runDir, phaseId) {
  const latestPhaseDraft = await findLatestPhaseDraftPath(runDir, phaseId)
  if (latestPhaseDraft) return latestPhaseDraft

  const taskDraftPath = task?.latest_draft_phase === phaseId
    ? normalizeDraftPath(runDir, task.latest_draft_path)
    : ''
  if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath

  const round = getNextPhaseRound(task, phaseId) > 1 ? getNextPhaseRound(task, phaseId) - 1 : 1
  return join(runDir, 'drafts', `qa_plan_${phaseId}_r${round}.md`)
}

export async function resolvePreviousDraftPath(task, runDir, phaseId) {
  if (String(task?.return_to_phase || '').trim().toLowerCase() === phaseId) {
    const taskDraftPath = normalizeDraftPath(runDir, task.latest_draft_path)
    if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath
  }

  const previousMap = {
    phase4c: 'phase4a',
    phase4b: 'phase4a',
    phase4_5: 'phase4b',
    phase5a: 'phase4b',
    phase5b: 'phase5a',
    phase6: 'phase5b',
  }
  // Item 003 fix round 1 (finding 1): when phase4c ran, phase4b's coverage-preservation
  // "before" is the COMPRESSED draft, not the pre-compress 4a candidate draft — resolved via
  // the ACTUAL artifact on disk (an empty-groups 4c still writes qa_plan_phase4c_r<round>.md),
  // never via task.compress_groups field presence. A sticky/stale field (e.g. left over from a
  // transient flag-ON round, or a corrupted resume) must never override reality.
  const phase4cDraftOnDisk = phaseId === 'phase4b' ? await findLatestPhaseDraftPath(runDir, 'phase4c') : ''
  const previousPhase = phase4cDraftOnDisk ? 'phase4c' : previousMap[phaseId]
  if (!previousPhase) throw new Error(`No previous draft mapping configured for ${phaseId}`)

  const latestPhaseDraft = await findLatestPhaseDraftPath(runDir, previousPhase)
  if (latestPhaseDraft) return latestPhaseDraft

  if (task?.latest_draft_phase === previousPhase) {
    const taskDraftPath = normalizeDraftPath(runDir, task.latest_draft_path)
    if (taskDraftPath && await fileExists(taskDraftPath)) return taskDraftPath
  }

  const round = Number(task?.[`${previousPhase}_round`] || 1)
  return join(runDir, 'drafts', `qa_plan_${previousPhase}_r${round}.md`)
}

function normalizeDraftPath(runDir, draftPath) {
  const normalized = String(draftPath || '').trim()
  if (!normalized) return ''
  return normalized.startsWith(runDir) ? normalized : join(runDir, normalized)
}

export async function findLatestPhaseDraftPath(runDir, phaseId) {
  const draftsDir = join(runDir, 'drafts')
  const entries = await readdir(draftsDir).catch(() => [])
  const prefix = `qa_plan_${phaseId}_r`
  const rounds = entries
    .map((name) => {
      const match = name.match(new RegExp(`^${prefix}(\\d+)\\.md$`))
      return match ? { round: Number(match[1]), path: join(draftsDir, name) } : null
    })
    .filter(Boolean)
    .sort((left, right) => right.round - left.round)
  return rounds[0]?.path || ''
}

const PHASE5A_AUDIT_EXCLUDED_PREFIXES = [
  'runtime_setup_',
  'review_notes_',
  'review_delta_',
  'checkpoint_audit_',
  'checkpoint_delta_',
  'quality_delta_',
  'finalization_record_',
]

async function listContextAuditRequirements(runDir, featureId) {
  const contextDir = join(runDir, 'context')
  const entries = await readdir(contextDir).catch(() => [])
  const required = []
  for (const name of entries) {
    if (!name.endsWith('.md')) continue
    if (PHASE5A_AUDIT_EXCLUDED_PREFIXES.some((p) => name.startsWith(p))) continue
    const filePath = join(contextDir, name)
    const content = await readFile(filePath, 'utf8').catch(() => '')
    const sections = content.match(/^##\s+.+$/gm) || []
    const relPath = `context/${name}`
    if (sections.length === 0) {
      required.push(`${relPath}::(document)`)
    } else {
      for (const h of sections) {
        required.push(`${relPath}::${h.trim()}`)
      }
    }
  }
  return required
}

function extractReturnToPhase(content, headings = []) {
  const disposition = extractDisposition(content, headings)
  const match = disposition.match(/^return\s+(phase5a|phase5b)$/i)
  return match ? match[1].toLowerCase() : null
}

function extractDisposition(content, headings = []) {
  for (const heading of headings) {
    const section = extractSection(content, heading)
    if (!section) continue
    const match = section.match(/^- (accept|return phase5a|return phase5b)\s*$/im)
    if (match) return match[1].toLowerCase()
  }
  return ''
}

function extractSection(content, heading) {
  const text = String(content || '').replace(/\r\n/g, '\n')
  const start = text.indexOf(`${heading}\n`)
  if (start === -1) return ''
  const rest = text.slice(start + heading.length + 1)
  const nextHeadingOffset = rest.search(/\n##\s+/)
  if (nextHeadingOffset === -1) return rest.trim()
  return rest.slice(0, nextHeadingOffset).trim()
}

async function writePhase0RequestArtifacts(featureId, runDir, task, run) {
  const contextDir = join(runDir, 'context')
  const requestPath = join(contextDir, `supporting_issue_request_${featureId}.md`)
  const fulfillmentJsonPath = join(contextDir, `request_fulfillment_${featureId}.json`)
  const fulfillmentMdPath = join(contextDir, `request_fulfillment_${featureId}.md`)
  const existingFulfillment = (await fileExists(fulfillmentJsonPath))
    ? JSON.parse(await readFile(fulfillmentJsonPath, 'utf8'))
    : null
  const fulfillment = mergeRequestFulfillment(
    buildRequestFulfillmentModel(task, featureId),
    existingFulfillment,
  )
  run.request_fulfillment_generated_at = new Date().toISOString()
  run.unsatisfied_request_requirements = fulfillment.requirements
    .filter((requirement) => requirement.blocking_on_missing)
    .filter((requirement) => !isResolvedRequestStatus(requirement.status))
    .map((requirement) => requirement.requirement_id)
  await writeFile(requestPath, renderSupportingIssueRequest(task, featureId), 'utf8')
  await writeJson(fulfillmentJsonPath, fulfillment)
  await writeFile(fulfillmentMdPath, renderRequestFulfillmentMarkdown(fulfillment), 'utf8')
}

function assertSupportOnlyMode(task) {
  const hasSupportIssues = normalizeIssueKeys(task.supporting_issue_keys).length > 0
  if (!hasSupportIssues) return
  if (String(task.supporting_issue_policy || '').trim() !== 'context_only_no_defect_analysis' || task.defect_analysis_mode === true) {
    throw new Error('support-only issue context cannot be combined with defect-analysis mode')
  }
}

function renderSupportingIssueRequest(task, featureId) {
  const supportKeys = normalizeIssueKeys(task.supporting_issue_keys)
  return `# Supporting Issue Request — ${featureId}

- primary_feature_id: ${task.primary_feature_id || featureId}
- seed_confluence_url: ${task.seed_confluence_url || 'none'}
- supporting_issue_keys: ${supportKeys.join(', ') || 'none'}
- support issue policy: ${task.supporting_issue_policy}
- deep research policy: ${task.deep_research_policy}
- deep research topics: ${(task.deep_research_topics || []).join(', ') || 'none'}
`
}

function renderRequestFulfillmentMarkdown(document) {
  const rows = document.requirements.map((requirement) => {
    return `| ${requirement.requirement_id} | ${requirement.required_phase} | ${requirement.status} | \`${(requirement.required_artifacts || []).join(', ')}\` | \`${(requirement.evidence_artifacts || []).join(', ')}\` | ${requirement.blocker_or_waiver_reason || '—'} |`
  }).join('\n')
  return `# Request Fulfillment — ${document.feature_id}

| Requirement ID | Phase | Status | Required Artifacts | Evidence Artifacts | Blocker / Waiver |
|---|---|---|---|---|---|
${rows}
`
}

async function validateSupportingContextArtifacts(task, runDir) {
  const failures = []
  const executionLog = []
  const featureId = task.feature_id
  const supportKeys = normalizeIssueKeys(task.supporting_issue_keys)
  if (supportKeys.length === 0) return { failures, executionLog, generated: false }

  const requiredArtifacts = [
    join(runDir, 'context', `supporting_issue_relation_map_${featureId}.md`),
    join(runDir, 'context', `supporting_issue_summary_${featureId}.md`),
    ...supportKeys.map((issueKey) => join(runDir, 'context', `supporting_issue_summary_${issueKey}_${featureId}.md`)),
  ]
  for (const artifactPath of requiredArtifacts) {
    if (!(await fileExists(artifactPath))) {
      failures.push(`Missing required supporting context artifact: ${artifactPath}`)
    }
  }
  const contextFiles = await readdir(join(runDir, 'context')).catch(() => [])
  const defectArtifacts = contextFiles.filter((name) => name.toLowerCase().includes('defect_analysis'))
  if (defectArtifacts.length > 0) {
    failures.push(`Supporting issues must not produce defect-analysis artifacts: ${defectArtifacts.join(', ')}`)
  }
  if (failures.length === 0) {
    executionLog.push({
      phase: 'phase1',
      requirement_family: 'supporting_context',
      status: 'satisfied',
      artifacts: requiredArtifacts.map((artifactPath) => artifactPath.replace(`${runDir}/`, '')),
    })
  }
  return { failures, executionLog, generated: failures.length === 0 }
}

export async function validateDeepResearchArtifacts(featureId, runDir, task) {
  const failures = []
  const executionLog = []
  let fallbackUsed = false
  const topics = Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0
    ? task.deep_research_topics
    : []
  if (topics.length === 0) return { ok: true, failures, executionLog, fallbackUsed }

  const planPath = join(runDir, 'context', `deep_research_plan_${featureId}.md`)
  if (!(await fileExists(planPath))) failures.push(`Deep research plan is missing: ${planPath}`)

  const executionPath = join(runDir, 'context', `deep_research_execution_${featureId}.json`)
  if (!(await fileExists(executionPath))) {
    failures.push(`Deep research execution log is missing: ${executionPath}`)
    return { ok: failures.length === 0, failures, executionLog, fallbackUsed }
  }
  const executionDocument = JSON.parse(await readFile(executionPath, 'utf8'))
  const steps = Array.isArray(executionDocument.steps) ? executionDocument.steps : []
  for (const topic of topics) {
    const tavilyPath = join(runDir, 'context', researchArtifactFilename('tavily', topic, featureId))
    const confluencePath = join(runDir, 'context', researchArtifactFilename('confluence', topic, featureId))
    const topicSteps = steps
      .filter((step) => String(step.topic_slug || '').trim() === topic)
      .sort((left, right) => Number(left.step || 0) - Number(right.step || 0))
    const tavilyStep = topicSteps.find((step) => String(step.tool || '').trim().toLowerCase() === 'tavily-search')
    const confluenceStep = topicSteps.find((step) => String(step.tool || '').trim().toLowerCase() === 'confluence')
    if (!(await fileExists(tavilyPath))) {
      failures.push(`Tavily-first artifact is missing for ${topic}: ${tavilyPath}`)
      continue
    }
    // The per-topic Tavily artifact is the deliverable; its presence proves the
    // Tavily step ran. The steps[] log is bookkeeping the research subagent
    // sometimes writes with a drifted/missing topic_slug — which previously
    // raised a spurious "missing Tavily step" hard failure even though run.json
    // recorded the topic as satisfied (BCVE-8234 #8). Recover the step from a
    // looser match (slug-normalized topic or artifact reference), then synthesize
    // a satisfied entry as a last resort so the artifact is still credited.
    const tavilyRel = tavilyPath.replace(`${runDir}/`, '')
    const effectiveTavilyStep = tavilyStep
      || recoverResearchStep(steps, 'tavily-search', topic, tavilyRel)
      || { step: topicSteps.length + 1, status: 'satisfied' }
    executionLog.push({
      phase: 'phase3',
      topic_slug: topic,
      tool: 'tavily-search',
      status: effectiveTavilyStep.status || 'satisfied',
      artifacts: Array.isArray(effectiveTavilyStep.artifacts) ? effectiveTavilyStep.artifacts : [tavilyRel],
      step: effectiveTavilyStep.step,
    })
    if (await fileExists(confluencePath)) {
      fallbackUsed = true
      const tavilyContent = await readRequiredText(tavilyPath)
      const hasInsufficiencyMarker = /INSUFFICIENT_TAVILY_EVIDENCE/i.test(tavilyContent)
      const lowReferenceCount = /credible_reference_count:\s*([0-2])\b/i.test(tavilyContent)
      const missingCheckpointEvidence = /missing_checkpoints:\s*(?!none\b).+/i.test(tavilyContent)
      if (!confluenceStep) {
        failures.push(`Deep research execution log is missing Confluence fallback step for ${topic}.`)
      } else if (tavilyStep && Number(confluenceStep.step || 0) <= Number(tavilyStep.step || 0)) {
        // Only flag invalid ordering when a real Tavily step exists to compare
        // against. When the Tavily step was recovered/synthesized from the
        // artifact, ordering can't be verified — the insufficiency-marker checks
        // below remain the gate for whether the Confluence fallback was legitimate.
        failures.push(`Deep research execution order is invalid for ${topic}: Tavily must be recorded before Confluence fallback.`)
      }
      if (!hasInsufficiencyMarker) {
        failures.push(`Confluence fallback for ${topic} requires insufficiency to be recorded in the Tavily artifact first.`)
      }
      if (!lowReferenceCount && !missingCheckpointEvidence) {
        failures.push(`Confluence fallback for ${topic} requires machine-checkable Tavily insufficiency evidence.`)
      }
      executionLog.push({
        phase: 'phase3',
        topic_slug: topic,
        tool: 'confluence',
        status: confluenceStep?.status || 'satisfied',
        artifacts: Array.isArray(confluenceStep?.artifacts) ? confluenceStep.artifacts : [confluencePath.replace(`${runDir}/`, '')],
        step: confluenceStep?.step,
      })
    }
  }
  const synthesisPath = join(runDir, 'context', `deep_research_synthesis_report_editor_${featureId}.md`)
  if (!(await fileExists(synthesisPath))) {
    failures.push(`Deep research synthesis is missing: ${synthesisPath}`)
  }
  return { ok: failures.length === 0, failures, executionLog, fallbackUsed }
}

function buildDesignValidationContext(task) {
  return {
    requireSupportTrace: normalizeIssueKeys(task.supporting_issue_keys).length > 0,
    requireResearchTrace: Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0,
    requireTraceability: normalizeIssueKeys(task.supporting_issue_keys).length > 0
      || Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0,
    requiredTopics: Array.isArray(task.deep_research_topics) ? task.deep_research_topics : [],
  }
}

function resolveFeatureClassification(task) {
  const classification = String(task.feature_classification || '').trim().toLowerCase()
  return classification === 'non_user_facing' ? 'non_user_facing' : 'user_facing'
}

function buildCanonicalCompletenessContext(task) {
  // Must match validateE2EMinimum's non_user_facing policy: EndToEnd can be omitted
  // if justified in "Out of Scope / Assumptions". Also skip i18n/Accessibility for
  // backend-only features that have no UI surface.
  const skipLayers = resolveFeatureClassification(task) === 'non_user_facing'
    ? ['EndToEnd', 'i18n', 'Accessibility']
    : []
  return { skipLayers }
}

async function loadRequestFulfillment(featureId, runDir) {
  const jsonPath = join(runDir, 'context', `request_fulfillment_${featureId}.json`)
  if (!(await fileExists(jsonPath))) return null
  return JSON.parse(await readFile(jsonPath, 'utf8'))
}

function collectUnsatisfiedBlockingRequirements(document) {
  const requirements = Array.isArray(document?.requirements) ? document.requirements : []
  return requirements
    .filter((requirement) => requirement.blocking_on_missing)
    .filter((requirement) => !isResolvedRequestStatus(requirement.status))
    .map((requirement) => requirement.requirement_id)
}

async function updateRequestFulfillmentForPhase(state, phaseId, executionLog = []) {
  const featureId = state.task.feature_id
  const runDir = dirname(state.taskPath)
  const jsonPath = join(runDir, 'context', `request_fulfillment_${featureId}.json`)
  const markdownPath = join(runDir, 'context', `request_fulfillment_${featureId}.md`)
  const document = (await fileExists(jsonPath))
    ? JSON.parse(await readFile(jsonPath, 'utf8'))
    : buildRequestFulfillmentModel(state.task, featureId)
  const requirements = Array.isArray(document.requirements) ? document.requirements : []
  for (const requirement of requirements) {
    if (String(requirement.required_phase || '').trim().toLowerCase() !== phaseId) continue
    const requiredArtifacts = Array.isArray(requirement.required_artifacts) ? requirement.required_artifacts : []
    const evidenceArtifacts = []
    for (const artifactPath of requiredArtifacts) {
      if (await fileExists(join(runDir, artifactPath))) evidenceArtifacts.push(artifactPath)
    }
    if (evidenceArtifacts.length === requiredArtifacts.length) {
      requirement.status = 'satisfied'
      requirement.evidence_artifacts = evidenceArtifacts
      requirement.blocker_or_waiver_reason = ''
    }
  }
  document.generated_at = new Date().toISOString()
  state.run.request_execution_log = mergeExecutionLog(state.run.request_execution_log, executionLog)
  state.run.request_fulfillment_generated_at = document.generated_at
  state.run.unsatisfied_request_requirements = requirements
    .filter((requirement) => requirement.blocking_on_missing)
    .filter((requirement) => !isResolvedRequestStatus(requirement.status))
    .map((requirement) => requirement.requirement_id)
  await writeJson(jsonPath, document)
  await writeFile(markdownPath, renderRequestFulfillmentMarkdown(document), 'utf8')
}

function mergeExecutionLog(existing, additions) {
  const current = Array.isArray(existing) ? [...existing] : []
  for (const addition of additions) {
    const fingerprint = JSON.stringify(addition)
    if (!current.some((entry) => JSON.stringify(entry) === fingerprint)) {
      current.push(addition)
    }
  }
  return current
}

function mergeRequestFulfillment(nextDocument, existingDocument) {
  if (!existingDocument || !Array.isArray(existingDocument.requirements)) return nextDocument
  const priorById = new Map(
    existingDocument.requirements.map((requirement) => [String(requirement.requirement_id || '').trim(), requirement])
  )
  nextDocument.requirements = nextDocument.requirements.map((requirement) => {
    const previous = priorById.get(String(requirement.requirement_id || '').trim())
    if (!previous) return requirement
    return {
      ...requirement,
      status: previous.status || requirement.status,
      evidence_artifacts: Array.isArray(previous.evidence_artifacts) ? previous.evidence_artifacts : requirement.evidence_artifacts,
      blocker_or_waiver_reason: previous.blocker_or_waiver_reason || requirement.blocker_or_waiver_reason,
    }
  })
  return nextDocument
}

async function assertRequestFulfillmentReady(featureId, runDir, run) {
  const jsonPath = join(runDir, 'context', `request_fulfillment_${featureId}.json`)
  if (!(await fileExists(jsonPath))) throw new Error(`Missing request fulfillment artifact: ${jsonPath}`)
  const document = JSON.parse(await readFile(jsonPath, 'utf8'))
  const requirements = Array.isArray(document.requirements) ? document.requirements : []
  for (const requirement of requirements) {
    if (String(requirement.status || '').trim().toLowerCase() !== 'satisfied') continue
    const artifacts = Array.isArray(requirement.evidence_artifacts)
      ? requirement.evidence_artifacts
      : Array.isArray(requirement.required_artifacts)
        ? requirement.required_artifacts
        : []
    for (const artifactPath of artifacts) {
      const absPath = join(runDir, String(artifactPath || '').trim())
      if (artifactPath && !(await fileExists(absPath))) {
        throw new Error(
          `Required artifact no longer exists (deleted or moved): ${artifactPath}. ` +
          `Cannot finalize without evidence for requirement ${requirement.requirement_id || 'unknown'}.`
        )
      }
    }
  }
  const unsatisfiedBlockingRequirements = collectUnsatisfiedBlockingRequirements(document)
  if (unsatisfiedBlockingRequirements.length > 0) {
    throw new Error(`Cannot finalize with unsatisfied blocking request requirements: ${unsatisfiedBlockingRequirements.join(', ')}`)
  }
  const validation = validateRequestFulfillmentStatus(document)
  if (!validation.ok) throw new Error(validation.failures.join('; '))
}

function isResolvedRequestStatus(status) {
  return ['satisfied', 'blocked_with_reason', 'explicitly_waived_by_user'].includes(
    String(status || '').trim().toLowerCase()
  )
}

async function buildFinalizationLineage(featureId, runDir) {
  const supportSummary = join(runDir, 'context', `supporting_issue_summary_${featureId}.md`)
  const researchSynthesis = join(runDir, 'context', `deep_research_synthesis_report_editor_${featureId}.md`)
  return {
    supporting: (await fileExists(supportSummary)) ? `- \`context/supporting_issue_summary_${featureId}.md\`` : '- none',
    research: (await fileExists(researchSynthesis)) ? `- \`context/deep_research_synthesis_report_editor_${featureId}.md\`` : '- none',
  }
}

// Pure: recover a research execution step whose topic_slug drifted from the
// requested topic (case/separator differences) or that only references its
// artifact. Returns the matching step or null. Used so a present artifact is
// still credited when the steps[] log bookkeeping is imperfect (BCVE-8234 #8).
function recoverResearchStep(steps, tool, topic, artifactRel) {
  const norm = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const wantSlug = norm(topic)
  const wantBase = String(artifactRel || '').split('/').pop()
  return (Array.isArray(steps) ? steps : []).find((step) => {
    if (String(step.tool || '').trim().toLowerCase() !== tool) return false
    if (norm(step.topic_slug) === wantSlug) return true
    const artifacts = Array.isArray(step.artifacts) ? step.artifacts : []
    return artifacts.some((entry) => {
      const str = String(entry)
      return str === artifactRel || str.split('/').pop() === wantBase || str.includes(wantBase)
    })
  }) || null
}

function researchArtifactFilename(kind, topic, featureId) {
  if (topic === 'report_editor_workstation_functionality') {
    return `deep_research_${kind}_report_editor_workstation_${featureId}.md`
  }
  if (topic === 'report_editor_library_vs_workstation_gap') {
    return `deep_research_${kind}_library_vs_workstation_gap_${featureId}.md`
  }
  return `deep_research_${kind}_${topic}_${featureId}.md`
}

// Exported so tests and post-phase hooks can write the Phase 4a subcategory breakdown.
// Reads the latest phase4a draft from runDir, computes per-subcategory metrics, and
// writes phase4a_subcategory_breakdown.json. No-ops silently when the draft is missing.
export async function writePhase4aBreakdown(_featureId, runDir, totalDurationMs) {
  const draftPath = await findLatestPhaseDraftPath(runDir, 'phase4a')
  if (!draftPath) return
  const draft = await readFile(draftPath, 'utf8').catch(() => '')
  if (!draft) return
  const breakdown = buildPhase4aBreakdown(draft, totalDurationMs)
  await writeFile(join(runDir, 'phase4a_subcategory_breakdown.json'), JSON.stringify(breakdown, null, 2), 'utf8')
}

if (isMainModule(import.meta.url)) {
  runPhaseCli()
}
