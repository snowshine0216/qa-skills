// Shared post-promotion wiki hook for Phase 7 and --refine.
// Main's generation-state machine plus this branch's canonical compile relay.
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { recordFailedStep, recordStep } from '../trace/stepTrace.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { persistWikiArticleSnapshot } from './wikiArticleSnapshot.mjs'
import { relayOrThrowPending, relayPendingWikiCompile } from './wikiCompileRelay.mjs'
import {
  assignWikiGeneration,
  confineRunRelativePath,
  isPendingWikiResume,
  migrateLegacyWikiGeneration,
  pendingWikiCompileCoords,
  resolveWikiLlmOutputFile,
  sanitizePersistedError,
} from './wikiGenerationState.mjs'

export const WIKI_INJECTION_STEP = 'wiki_knowledge_injection'

export function isForcedCompile(env = process.env) {
  return String(env.FQPO_FORCE_WIKI_COMPILE || '').trim().toLowerCase() === 'true'
}

function shouldSkipCompiledWiki(gen, env = process.env) {
  return gen?.status === 'compiled' && !isForcedCompile(env)
}

function wikiForcePatch(env = process.env) {
  return { force: isForcedCompile(env) }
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
  assignWikiGeneration(state.run, {
    ...patch,
    ...wikiForcePatch(),
    now: new Date().toISOString(),
  })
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

async function markWikiPending(state, result, runDir) {
  if (!state) return
  assignWikiGeneration(state.run, {
    status: 'pending',
    reason: result.reason ?? null,
    error: null,
    manifest_path: confineRunRelativePath(runDir, result.manifestPath),
    llm_output_path: confineRunRelativePath(runDir, result.llmOutputFile),
    ...wikiForcePatch(),
    now: new Date().toISOString(),
  })
  if (result.llmOutputFile) {
    state.run.wiki_pending_llm_output_file = result.llmOutputFile
  }
  if (result.manifestPath) {
    state.run.wiki_pending_manifest_path = result.manifestPath
  }
  await persistWikiState(state)
}

async function relayPendingWikiIfReady(state, runDir, phaseId) {
  if (!state?.run || !isPendingWikiResume(state.run)) return
  const { manifestPath, outputFile } = pendingWikiCompileCoords(state.run, runDir)
  if (!manifestPath || !outputFile) return
  if (!await fileExists(outputFile)) {
    await relayOrThrowPending({ manifestPath, outputFile, runDir, phaseId })
    return
  }
  try {
    await relayPendingWikiCompile({ manifestPath, outputFile, runDir, phaseId })
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) throw error
    if (!String(error?.message ?? '').includes('exactly one named qa-wiki-compiler')) throw error
  }
}

/**
 * Handle injectKnowledge: skipped, compiled, pending, no-files, or error.
 * `pending` adapts a compile request to the canonical QPO relay when possible,
 * otherwise throws OrchestratorSpawnSignal on the injector manifest.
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
    await relayOrThrowPending({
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
    if (shouldSkipCompiledWiki(state.run.wiki_generation)) return
  }
  try {
    await relayPendingWikiIfReady(state, runDir, phaseId)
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
