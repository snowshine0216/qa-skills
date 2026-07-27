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
import { saveState } from '../workflowState/runStateIO.mjs'
import { recordFailedStep } from '../trace/stepTrace.mjs'
import { tracePhaseSpawnPause } from '../cli/phaseTrace.mjs'

export const WIKI_INJECTION_STEP = 'wiki_knowledge_injection'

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

/**
 * Handle the result of injectKnowledge. Four branches: compiled,
 * no-files-collected, pending (orchestrator-bridge), and error.
 *
 * When result.pending is true: emits SPAWN_MANIFEST: <path> to stdout and exits 0.
 * The outer orchestrator loop detects SPAWN_MANIFEST, dispatches qa-wiki-compiler,
 * then re-runs with --resume so injectKnowledge is called again with opts.llmOutputFile.
 */
export async function handleWikiInjectionResult(result, { state, featureId, runDir, phaseId = 'phase7' } = {}) {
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
    // This branch exits the process ITSELF, from inside the dispatch, so the
    // caller's catch never sees it — and process.exit does not flush a pending
    // async fs write. tracePhaseSpawnPause writes synchronously, and is awaited
    // here only because deriving the attempt reads the run dir.
    await tracePhaseSpawnPause(runDir, phaseId, result.manifestPath)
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
    const { injectKnowledge } = await import('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs')
    // sourceRunDir is load-bearing since S0 made runs run-scoped: the
    // collector's derived output/<source>/<key>/ now holds only `latest` and
    // `runs`, so without this the hook collects zero files for every feature
    // and injection is silently inert on BOTH finalization paths.
    const opts = { sourceRunDir: runDir }
    if (state?.run?.wiki_pending_llm_output_file) {
      opts.llmOutputFile = state.run.wiki_pending_llm_output_file
    }
    const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir, opts)
    await handleWikiInjectionResult(result, { state, featureId, runDir, phaseId })
  } catch (error) {
    // S4 left this catch alone deliberately — S10 rewires the surface, so
    // instrumenting it earlier would have instrumented code that no longer
    // exists. It swallowed the reason the injector was unusable and printed a
    // generic advisory, which reads identically to "there was nothing to do".
    console.log(`[wiki] Knowledge injection unavailable (non-fatal): ${error.message}`)
    await recordFailedStep(runDir, { phaseId, name: WIKI_INJECTION_STEP, error, context: 'post-finalization wiki injection' })
    await printIngestAdvisory(featureId)
  }
}
