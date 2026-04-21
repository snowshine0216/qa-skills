// gates.mjs — hard vs observability policy for guardrail failures.
//
// Fix for limitation "promote per-phase failures from observability into hard
// gates". The policy lists per-stage gate IDs. A guardrail failure only blocks
// the case verdict when the guardrail ID is listed in the gate policy for that
// stage. All other guardrails run for visibility but never block.

export function evaluateGates({ stages, policy }) {
  const blocking = []
  for (const [stageId, requiredIds] of Object.entries(policy || {})) {
    const stage = stages.find((s) => s.stageId === stageId)
    if (!stage) {
      for (const gateId of requiredIds) {
        blocking.push({ stageId, gateId, failure: `gated stage not emitted: ${stageId}` })
      }
      continue
    }
    for (const gateId of requiredIds) {
      const gr = stage.guardrails.find((g) => g.id === gateId)
      if (!gr) {
        blocking.push({ stageId, gateId, failure: `gated guardrail not emitted: ${gateId}` })
      } else if (!gr.ok) {
        blocking.push({ stageId, gateId, failure: gr.failure || 'failed' })
      }
    }
  }
  return { passed: blocking.length === 0, blocking }
}

// Used by runCase to decide whether a stage outcome by itself (independent of
// guardrails) counts as a case-level failure. Stages that exhaust retries or
// stages that aren't retryable and failed count. Rescues and clean passes don't.
export function appliesStageFailure(stage) {
  if (stage.ok) return false
  if (stage.retryable === false) return true
  if (stage.exhausted) return true
  return false
}
