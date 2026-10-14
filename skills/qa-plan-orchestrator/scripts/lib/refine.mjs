// Pure + edge: the --refine verb (spec §5 steps 0-6). Pure helpers (parse-lint,
// evidence-hash manifest, disposition apply) live above `runRefine`, the thin
// I/O edge fn that composes them: parse-lint gate -> evidence-hash no-op check
// -> dispatch/resume the qa-refine-diff agent -> apply under the §4 validators
// + duplicate gate -> archive + write + re-export xmind + rewrite the manifest.
// Hand-edits are NEVER reformatted — a broken indent halts (HALT_REFINE_PARSE).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { parseLintBaseline, formatHaltRefineParse } from './refine/parseLintBaseline.mjs'
import { loadRefineRoundState } from './refine/loadRefineRoundState.mjs'
import { redispatchStaleSourceEvidence } from './refine/redispatchStaleSourceEvidence.mjs'
import { clearRefineRecaptureRound } from './refine/refineRecaptureRound.mjs'
import { resolveRefineRoundDecision } from './refine/resolveRefineRoundDecision.mjs'
import { assembleRefinedPlan } from './refine/assembleRefinedPlan.mjs'
import { commitRefinedRound } from './refine/commitRefinedRound.mjs'
import { classifyRefineCliError } from './refine/classifyRefineCliError.mjs'
import { prepareExecutionContract } from './execution/executionContractEmission.mjs'
import { runWikiInjectionHook } from './final/wikiInjectionHook.mjs'
import { isPendingWikiResume } from './final/wikiGenerationState.mjs'
import { assertPublishedPlanUnmodified } from './final/publishedPlanRecord.mjs'

// ---------------------------------------------------------------------------
// Task 5.5: `run.sh --refine` verb — runRefine edge fn + its pure helpers.
// ---------------------------------------------------------------------------

// Pure-ish: prints a phase halt descriptor's text (stdout, matching both the UX-gate
// exit-3 and the decisionContext exit-5 halts' original behavior) and exits. Keeping
// this the ONE call site for both means every process.exit in --refine stays
// physically in this file — extracted leaves return `{ halt, haltText, exitCode }`
// descriptors, never exit themselves.
function haltRound({ haltText, exitCode }) {
  console.log(haltText)
  process.exit(exitCode)
}

// Edge (I/O): step-0 of --refine, extracted from runRefine for the function-size
// ratchet — read + parse-lint the baseline plan (process.exit(4) on the one
// terminal, unresumable-without-a-hand-edit halt; still physically in this
// file), then resolve the two dynamic imports. Dynamic import deliberately
// (avoids recreating the {refine.mjs, runPhase.mjs} cycle batch 6 collapsed) —
// resolved ONCE, here, threaded down as plain parameters; no extracted leaf
// performs this import itself. Batch 9 repointed this off runPhase.mjs's
// former re-export facade at their physical homes directly, which also drops
// the last domain->entrypoint reverse dependency.
async function loadRefineBaseline(runDir) {
  const finalPath = join(runDir, 'qa_plan_final.md')
  const baseline = await readFile(finalPath, 'utf8')
  // #966: a plan changed outside this command is refused, naming the file.
  await assertPublishedPlanUnmodified(runDir, baseline)
  const lint = parseLintBaseline(baseline)
  if (!lint.ok) {
    console.error(formatHaltRefineParse(lint.regions, finalPath))
    process.exit(4)
  }
  const [{ buildRefineEvidenceManifest }, { writeXmindmarkCompanion }] = await Promise.all([
    import('./final/refineEvidenceManifest.mjs'),
    import('./final/xmindmarkCompanion.mjs'),
  ])
  return { finalPath, baseline, buildRefineEvidenceManifest, writeXmindmarkCompanion }
}

// Edge (I/O): S10 finding #3 — a no-op round still has to finish a wiki
// compile THIS run started. Under the orchestrator bridge the hook emits
// SPAWN_MANIFEST and exits, so the compiled article only lands on the
// --resume that follows; by then the evidence hashes are unchanged, which is
// precisely the no-op condition. Returning from the no-op gate without the
// hook would strand the compile forever. Guarded on the pending marker so an
// ordinary no-op round stays a no-op.
async function finishPendingWikiCompile(featureId, runDir, state) {
  if (!isPendingWikiResume(state.run)) return
  await runWikiInjectionHook({ featureId, runDir, state, phaseId: 'phase7' })
}

// Edge (I/O): Stage-3 clarification halt around assembleRefinedPlan. Exit 9
// (unresolved blockers) clears the recapture sidecar then haltRound; every
// other throw, including spawn signals, rethrows unmodified.
async function assembleRefinedPlanOrHalt({ featureId, runDir, finalPath, baseline, decisionContext }) {
  try {
    return await assembleRefinedPlan({
      featureId, runDir, finalPath, baseline, decisionContext,
    })
  } catch (error) {
    if (error?.code === 9) {
      await clearRefineRecaptureRound(runDir, featureId)
      haltRound({ haltText: error.message, exitCode: 9 })
      return
    }
    throw error
  }
}

// Edge (I/O): the --refine verb, spec §5 steps 0-6. Thin composition over four
// extracted phases (batch-7 step 8) — loadRefineRoundState (step 0.5 UX gate),
// resolveRefineRoundDecision (decision + capability evidence + no-op check),
// assembleRefinedPlan (spine refresh + dispositions + apply + validate), and
// commitRefinedRound (the write/archive transaction). loadRefineBaseline above
// owns the one intentional exit-in-the-middle for the parse-lint halt;
// haltRound covers exits 3 and 5.
export async function runRefine(featureId, runDir) {
  const { finalPath, baseline, buildRefineEvidenceManifest, writeXmindmarkCompanion } = await loadRefineBaseline(runDir)
  const manifestPath = join(runDir, 'refine_evidence_manifest.json')

  // Step 0.5 (ADR-0016): the UX-evidence gate, strictly after parse-lint (exit 4),
  // strictly before the evidence-hash no-op gate.
  const roundState = await loadRefineRoundState({ featureId, runDir, manifestPath, buildRefineEvidenceManifest })
  if (roundState.halt) { haltRound(roundState); return }
  const { state, prevManifest, captureArrived } = roundState

  // Live simplified recapture (Jira then GitHub) runs before the no-op gate so a
  // refreshed artifact's hash is what resolveRefineRoundDecision compares. Spawn
  // signals propagate unchanged; the recapture sidecar is cleared only after this
  // session terminates without OrchestratorSpawnSignal (noop, halt, or commit+wiki).
  await redispatchStaleSourceEvidence({ featureId, runDir, task: state.task, run: state.run })

  // Decision + capability evidence + no-op check (revision 25: BOTH resolve before the
  // no-op return, so an undecided plan is always asked and a promotion/demotion/article
  // edit is never swallowed as "no evidence changed").
  const decision = await resolveRefineRoundDecision({ featureId, runDir, state, prevManifest, buildRefineEvidenceManifest })
  if (decision.halt) { await clearRefineRecaptureRound(runDir, featureId); haltRound(decision); return }
  if (decision.noop) {
    await finishPendingWikiCompile(featureId, runDir, state)
    await clearRefineRecaptureRound(runDir, featureId)
    return
  }
  const { decisionContext, pendingReview, lifecycleHashes } = decision

  const assembled = await assembleRefinedPlanOrHalt({
    featureId, runDir, finalPath, baseline, decisionContext,
  })
  if (!assembled) return
  const { plan, auditSidecar, dispositionsPath, spineTransaction } = assembled
  // Commit phase (spec §5 steps 5-6): from here on we write.
  await commitRefinedRound({
    runDir, featureId, finalPath, dispositionsPath, plan, auditSidecar, state, spineTransaction,
    captureArrived, pendingReview, lifecycleHashes, manifestPath,
    buildRefineEvidenceManifest, writeXmindmarkCompanion,
    prepareExecutionContractFn: prepareExecutionContract,
  })

  // S10 finding #3: the SAME post-finalization hook phase7 runs. --refine
  // promotes a plan exactly as phase7 does, and used to run none of the
  // follow-up — so a refined run's lessons never reached the wiki and nothing
  // said so. Strictly after the commit, matching phase7's ordering, and
  // non-fatal by contract: a committed plan is not undone by the hook.
  await runWikiInjectionHook({ featureId, runDir, state, phaseId: 'phase7' })
  await clearRefineRecaptureRound(runDir, featureId)
}

if (isMainModule(import.meta.url)) {
  const [featureId, runDir] = process.argv.slice(2)
  runRefine(featureId, runDir).catch((error) => {
    const outcome = classifyRefineCliError(error)
    if (outcome.kind === 'spawn') {
      process.stdout.write(`SPAWN_MANIFEST: ${outcome.manifestPath}\n`)
      process.exit(0)
      return
    }
    console.error(outcome.message)
    process.exit(outcome.exitCode)
  })
}
