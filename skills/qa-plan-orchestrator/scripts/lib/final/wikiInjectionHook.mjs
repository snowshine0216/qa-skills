// The post-finalization wiki hook — the work that runs AFTER a plan is
// promoted, shared by both finalization paths (S10 finding #3).
//
// It used to be an anonymous block inside cli/phaseDispatch.mjs's phase7
// branch. `--refine` is a second, complete finalization path — it promotes
// qa_plan_final.md, archives the baseline, re-exports the xmind and rewrites
// the evidence manifest — and it ran none of this. Verified before the fix by
// `grep -c "wiki\|injectKnowledge"` returning 0 for refine.mjs and for every
// module under refine/. BCIN-8194 finalized through --refine and produced no
// knowledge/raw/qa-plan-orchestrator/BCIN-8194/ at all: the run's own lessons
// never reached the wiki, and nothing said so.
//
// Extracting it here is what makes "both paths run the same hook" a fact
// rather than two implementations that agree today.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { recordFailedStep, recordStep } from '../trace/stepTrace.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../spawnAgents.mjs'

export const WIKI_INJECTION_STEP = 'wiki_knowledge_injection'
const WIKI_COMPILER_AGENT_ID = 'wiki-compile'
const WIKI_COMPILER_AGENT_NAME = 'qa-wiki-compiler'

// Pure: the escape hatch for the skip gate. An operator who believes the existing
// article is wrong (rather than merely unchanged) forces a recompile with
// --force-wiki-compile; the gate's failure direction is otherwise toward
// compiling, so this is rarely needed and deliberately explicit.
export function isForcedCompile(env = process.env) {
  return String(env.FQPO_FORCE_WIKI_COMPILE || '').trim().toLowerCase() === 'true'
}

// Specifiers stay INLINE LITERALS. Hoisting them to consts reads tidier and
// makes the ratchet's import graph unresolvable — it cannot follow a
// non-literal `import()`, so a cross-skill edge silently drops off the graph.
// Caught by test-support/qpo-ratchet on the first run after doing exactly that.

// The operator's manual fallback. Printing it is the whole point of the
// failure branches — it is the only path left once automatic injection is out.
async function printIngestAdvisory(featureId) {
  try {
    const { buildAdvisoryMessage } = await import('../../../../strategy-knowledge/scripts/lib/ingest/advisory.mjs')
    console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId ?? ''))
  } catch { /* advisory module unavailable — skip silently */ }
}

// A skip is a TERMINAL state, like compiled — not a pause. It clears any pending
// compile marker (so a stale one cannot resurrect a dispatch the gate declined)
// and records which article stands.
async function handleCompileSkipped(result, { state, runDir, phaseId }) {
  console.log(`[wiki][compile] Compile skipped: ${result.reason}`)
  await recordStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, status: 'skipped', reason: result.reason })
  await clearPendingCompile(state, result.articlePath)
}

// Shared by the two terminal branches: clear the pending marker so a stale one
// cannot resurrect a dispatch, and record which article now stands.
async function clearPendingCompile(state, articlePath) {
  if (!state) return
  state.run.wiki_pending_llm_output_file = null
  state.run.wiki_compiled_article_path = articlePath || null
  await saveState(state)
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

/**
 * Handle the result of injectKnowledge: skipped, compiled, pending,
 * no-files-collected, or error.
 *
 * `pending` adapts strategy-knowledge's legacy manifest to the canonical QPO
 * relay and throws OrchestratorSpawnSignal. The public CLI owns the one
 * SPAWN_MANIFEST emission and resumes with opts.llmOutputFile.
 */
export async function handleWikiInjectionResult(result, { state, featureId, runDir, phaseId = 'phase7' } = {}) {
  // The SKIP branch. Phase 7 used to dispatch qa-wiki-compiler on every finalize,
  // so a feature rewrote its own article each run and then retrieved that rewrite
  // as prior knowledge on the next one — the 2026-07-27 pilot's finding #5, where
  // the single article retrieved was BCIN-8194's own previous output. A skip must
  // name WHICH article and WHY, in the log and in the trace, or it is just a
  // quieter version of the silence this pipeline exists to remove.
  if (result?.skipped) {
    await handleCompileSkipped(result, { state, runDir, phaseId })
    return
  }

  if (result?.compiled) {
    console.log(`[wiki][compile] Knowledge compiled for ${featureId ?? ''}`)
    await recordStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, status: 'ok', reason: 'compiled' })
    await clearPendingCompile(state, result.articlePath)
    return
  }

  if (result?.pending && result.manifestPath) {
    if (state) {
      state.run.wiki_pending_llm_output_file = result.llmOutputFile || null
      state.run.wiki_pending_manifest_path = result.manifestPath
      await saveState(state)
    }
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
    return
  }

  if (result?.error) {
    console.log(`[wiki] Injection failed (non-fatal): ${result.error}`)
    if (result.retryCommand) console.log(`[wiki] Retry: ${result.retryCommand}`)
    await printIngestAdvisory(featureId)
    return
  }

  console.log(`[wiki] Unrecognized injection result for ${featureId ?? ''}: ${JSON.stringify(result)}`)
}

/**
 * Run the post-finalization wiki injection. Non-fatal by contract: a
 * finalized plan must never be undone by the hook that follows it.
 *
 * @param {{featureId: string, runDir: string, state?: object, phaseId?: string}} args
 */
export async function runWikiInjectionHook({ featureId, runDir, state, phaseId = 'phase7' } = {}) {
  if (process.env.EVAL_FIXTURES_DIR) {
    console.log('[wiki] Skipping knowledge injection in eval mode')
    return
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
    // sourceRunDir is load-bearing since S0 made runs run-scoped: the
    // collector's derived output/<source>/<key>/ now holds only `latest` and
    // `runs`, so without this the hook collects zero files for every feature
    // and injection is silently inert on BOTH finalization paths.
    const opts = { sourceRunDir: runDir, force: isForcedCompile(process.env) }
    if (state?.run?.wiki_pending_llm_output_file) {
      opts.llmOutputFile = state.run.wiki_pending_llm_output_file
    }
    const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir, opts)
    await handleWikiInjectionResult(result, { state, featureId, runDir, phaseId })
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) throw error
    // S4 left this catch alone deliberately — S10 rewires the surface, so
    // instrumenting it earlier would have instrumented code that no longer
    // exists. It swallowed the reason the injector was unusable and printed a
    // generic advisory, which reads identically to "there was nothing to do".
    console.log(`[wiki] Knowledge injection unavailable (non-fatal): ${error.message}`)
    await recordFailedStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, error, context: 'post-finalization wiki injection' })
    await printIngestAdvisory(featureId)
  }
}
