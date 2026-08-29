// Edge (I/O): load this round's prior evidence manifest + run state, then run
// the step-0.5 UX-evidence gate (ADR-0016) — strictly after the parse-lint
// gate (refine.mjs's own exit 4), strictly before the evidence-hash no-op
// gate (lib/refine/resolveRefineRoundDecision.mjs). Never calls process.exit
// itself — returns a halt descriptor and lets refine.mjs's runRefine perform
// the actual console + exit, so every exit call in the --refine CLI stays
// physically in ONE file (the exit-4-stderr / exit-3-and-5-stdout stream
// routing this project pins never gets scattered across leaves). Extracted
// out of runRefine (batch-7, step 8: commit/archive transaction — this shrink
// was needed alongside it to bring runRefine itself under the 50-line limit).
//
// SIGNAL PROTOCOL: runRefineUxGate's own pass-path dispatch (uxEvidence/
// refineUxGate.mjs) can throw OrchestratorSpawnSignal — there is NO try/catch
// here, so it propagates through this function and through runRefine
// unmodified, exactly as before the extraction (pinned end-to-end by
// ../../refine.runSmoke.test.mjs's UX-gate subprocess smokes, re-verified
// green).
import { readJson } from '../../../../../lib/json-io.mjs'
import { applyOperatorExtraKeys } from '../evidence/applyOperatorExtraKeys.mjs'
import { applyGeneratorStamp } from '../generator/applyGeneratorStamp.mjs'
import { loadState } from '../workflowState/runStateIO.mjs'
import { runRefineUxGate } from '../uxEvidence/refineUxGate.mjs'

export async function loadRefineRoundState({ featureId, runDir, manifestPath, buildRefineEvidenceManifest }) {
  const prevManifest = (await readJson(manifestPath, null)) || { hashes: {} }
  const currManifest = await buildRefineEvidenceManifest(runDir)

  // Continue or stamp generator before the UX gate. A present stamp is never
  // changed; an unstamped finalized run infers simplified.
  await applyGeneratorStamp({ featureId, runDir, verb: 'refine' })
  await applyOperatorExtraKeys({ featureId, runDir })

  // loadState is a pure snapshot read (defaults a missing run.json) — reused by the
  // UX-evidence gate below, the spine-resolve prompt, and the commit phase (task.json
  // does not change in between).
  const state = await loadState(featureId, runDir)

  const gate = await runRefineUxGate({
    featureId, runDir, task: state.task, run: state.run, prevManifest, currManifest,
  })
  if (gate.action === 'halt') {
    return { halt: true, haltText: gate.haltText, exitCode: 3 }
  }
  return { halt: false, state, prevManifest, captureArrived: gate.captureArrived }
}
