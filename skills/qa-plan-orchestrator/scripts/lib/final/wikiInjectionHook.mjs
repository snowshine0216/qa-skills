// Shared post-promotion wiki hook for Phase 7 and --refine.
// Main's generation-state machine plus this branch's canonical compile relay.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { recordFailedStep, recordStep } from '../trace/stepTrace.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../spawnAgents.mjs'
import { persistWikiArticleSnapshot } from './wikiArticleSnapshot.mjs'
import {
  assignWikiGeneration,
  confineRunRelativePath,
  isTerminalWikiStatus,
  migrateLegacyWikiGeneration,
  resolveWikiLlmOutputFile,
  sanitizePersistedError,
} from './wikiGenerationState.mjs'

export const WIKI_INJECTION_STEP = 'wiki_knowledge_injection'
const WIKI_COMPILER_AGENT_ID = 'wiki-compile'
const WIKI_COMPILER_AGENT_NAME = 'qa-wiki-compiler'

export function isForcedCompile(env = process.env) {
  return String(env.FQPO_FORCE_WIKI_COMPILE || '').trim().toLowerCase() === 'true'
}

async function printIngestAdvisory(featureId) {
  try {
    const { buildAdvisoryMessage } = await import('../../../../strategy-knowledge/scripts/lib/ingest/advisory.mjs')
    console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId ?? ''))
  } catch { /* advisory module unavailable — skip silently */ }
}

async function persistWikiState(state) {
  if (!state?.runPath || !state?.taskPath) return
  await saveState(state)
}

async function markWikiOutcome(state, patch) {
  if (!state) return
  assignWikiGeneration(state.run, { ...patch, now: new Date().toISOString() })
  await persistWikiState(state)
}

async function handleCompileSkipped(result, { state, runDir, phaseId }) {
  console.log(`[wiki][compile] Compile skipped: ${result.reason}`)
  await recordStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, status: 'skipped', reason: result.reason })
  await markWikiOutcome(state, {
    status: 'skipped',
    reason: result.reason ?? null,
    error: null,
    canonical_article_path: result.articlePath || null,
  })
}

async function handleCompiled(result, { state, featureId, runDir, phaseId }) {
  const articlePath = result.articlePath || null
  const usable = Boolean(articlePath && featureId && await fileExists(articlePath))
  if (!usable) {
    const reason = sanitizePersistedError(result.reason || 'compile returned no article bytes')
    console.log(`[wiki][compile] Compile failed: ${reason}`)
    await recordStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, status: 'failed', reason })
    await markWikiOutcome(state, {
      status: 'failed', reason, error: reason, canonical_article_path: articlePath,
    })
    return
  }
  const snapshot = await persistWikiArticleSnapshot({ runDir, featureId, articlePath })
  console.log(`[wiki][compile] Knowledge compiled for ${featureId ?? ''}`)
  await recordStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, status: 'ok', reason: 'compiled' })
  await markWikiOutcome(state, { status: 'compiled', reason: 'compiled', error: null, ...snapshot })
}

function canonicalWikiManifestPath(runDir, phaseId) {
  return join(runDir, `.orch-${phaseId}-wiki-compile-manifest.json`)
}

async function readLegacyCompileRequest(manifestPath, outputFile) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  const request = requests.length === 1 ? dispatchOf(requests[0]) : null
  const args = request?.args
  if (request?.agentName !== WIKI_COMPILER_AGENT_NAME || typeof args?.task !== 'string' || !args.task.trim()) {
    throw new Error('wiki compiler manifest must contain exactly one named qa-wiki-compiler request')
  }
  if (args.output_file !== outputFile) {
    throw new Error('wiki compiler manifest output does not match the pending LLM output')
  }
  return args.task
}

async function relayPendingWikiCompile({ manifestPath, outputFile, runDir, phaseId }) {
  const prompt = await readLegacyCompileRequest(manifestPath, outputFile)
  return runSingleAgent(WIKI_COMPILER_AGENT_ID, prompt, outputFile, {
    phaseId,
    runDir,
    agentName: WIKI_COMPILER_AGENT_NAME,
    manifestPath: canonicalWikiManifestPath(runDir, phaseId),
  })
}

async function markWikiPending(state, result, runDir) {
  if (!state) return
  assignWikiGeneration(state.run, {
    status: 'pending',
    reason: result.reason ?? null,
    error: null,
    manifest_path: confineRunRelativePath(runDir, result.manifestPath),
    llm_output_path: confineRunRelativePath(runDir, result.llmOutputFile),
    now: new Date().toISOString(),
  })
  if (!state.run.wiki_generation.llm_output_path && result.llmOutputFile) {
    state.run.wiki_pending_llm_output_file = result.llmOutputFile
  }
  if (!state.run.wiki_generation.manifest_path && result.manifestPath) {
    state.run.wiki_pending_manifest_path = result.manifestPath
  }
  await persistWikiState(state)
}

/**
 * Handle injectKnowledge: skipped, compiled, pending, no-files, or error.
 * `pending` adapts the legacy compiler manifest to the canonical QPO relay
 * and throws OrchestratorSpawnSignal so dispatchPhase can pause the stage.
 */
export async function handleWikiInjectionResult(result, { state, featureId, runDir, phaseId = 'phase7' } = {}) {
  if (result?.skipped) {
    await handleCompileSkipped(result, { state, runDir, phaseId })
    return
  }
  if (result?.compiled) {
    await handleCompiled(result, { state, featureId, runDir, phaseId })
    return
  }
  if (result?.pending && result.manifestPath) {
    await markWikiPending(state, result, runDir)
    await relayPendingWikiCompile({
      manifestPath: result.manifestPath,
      outputFile: result.llmOutputFile,
      runDir,
      phaseId,
    })
    return
  }
  if (result?.reason === 'no-files-collected') {
    console.log(`[wiki][compile] No output files to ingest for ${featureId ?? ''}`)
    await recordStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, status: 'skipped', reason: result.reason })
    await markWikiOutcome(state, { status: 'skipped', reason: result.reason })
    return
  }
  if (result?.error) {
    console.log(`[wiki] Injection failed (non-fatal): ${sanitizePersistedError(result.error)}`)
    if (result.retryCommand) console.log(`[wiki] Retry: ${result.retryCommand}`)
    await markWikiOutcome(state, {
      status: 'failed',
      error: sanitizePersistedError(result.error),
      reason: result.retryCommand ?? null,
    })
    await printIngestAdvisory(featureId)
    return
  }
  console.log(`[wiki] Unrecognized injection result for ${featureId ?? ''}: ${JSON.stringify(result)}`)
}

export async function runWikiInjectionHook({ featureId, runDir, state, phaseId = 'phase7' } = {}) {
  if (process.env.EVAL_FIXTURES_DIR) {
    console.log('[wiki] Skipping knowledge injection in eval mode')
    await markWikiOutcome(state, { status: 'skipped', reason: 'eval_mode' })
    return
  }
  if (state?.run) {
    state.run.wiki_generation = migrateLegacyWikiGeneration(state.run, runDir)
    if (isTerminalWikiStatus(state.run.wiki_generation.status)) return
  }
  try {
    if (state?.run?.wiki_pending_manifest_path && state?.run?.wiki_pending_llm_output_file) {
      await relayPendingWikiCompile({
        manifestPath: state.run.wiki_pending_manifest_path,
        outputFile: state.run.wiki_pending_llm_output_file,
        runDir,
        phaseId,
      })
    }
    const { injectKnowledge } = await import('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs')
    const opts = {
      sourceRunDir: runDir,
      force: isForcedCompile(process.env),
      rawDir: join(runDir, '.staging', 'wiki'),
    }
    const llmOutputFile = state ? resolveWikiLlmOutputFile(state.run, runDir) : null
    if (llmOutputFile) opts.llmOutputFile = llmOutputFile
    const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir, opts)
    await handleWikiInjectionResult(result, { state, featureId, runDir, phaseId })
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) throw error
    console.log(`[wiki] Knowledge injection unavailable (non-fatal): ${error.message}`)
    await markWikiOutcome(state, { status: 'failed', error: sanitizePersistedError(error) })
    await recordFailedStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, error, context: 'post-finalization wiki injection' })
    await printIngestAdvisory(featureId)
  }
}
