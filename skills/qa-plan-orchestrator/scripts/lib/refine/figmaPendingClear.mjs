// The figma-pending clear-on-arrival contract (ADR-0016 / G4) for the
// --refine commit phase. Moved out of refine.mjs (batch-7, step 8:
// commit/archive transaction) — clearMatchingProvisional itself did not move
// in step 7 (scenario transformation / apply) despite historically being
// tested alongside applyRefine, because it is unrelated to disposition
// application; it belongs here, with the ONE call site that uses it.
import { shouldClearFigmaPending, hasFigmaPendingMarker } from '../uxEvidence/captureArrivalRecognizer.mjs'

// Pure: drops `task.provisional` markers whose `kind` is in `kinds` (e.g. `figma-pending`
// cleared once late Figma evidence has arrived — uxPreflight.stampProvisional owns the
// marker shape `{ kind, created_at }`, this module only clears it).
export function clearMatchingProvisional(task, kinds) {
  const drop = new Set(kinds || [])
  const kept = (Array.isArray(task.provisional) ? task.provisional : []).filter((m) => !drop.has(m.kind))
  return { ...task, provisional: kept }
}

// Pure: the clear-on-arrival contract (ADR-0016 / G4) — the figma-pending marker is
// cleared ONLY when it is present AND capture arrival was observed by the step-0.5 gate
// (recognizer or a successful pass-path re-dispatch). An operator supplement alone passes
// the no-op gate while Figma is still unreachable, so an unconditional clear would drop
// the PROVISIONAL banner with no evidence behind it. Every clear routes through
// shouldClearFigmaPending, making G4 structural rather than a comment. Returns the
// ORIGINAL task unchanged as `taskWithMarker` (for the header re-render's "what did the
// committed header actually say" reconstruction) alongside the cleared-or-unchanged
// `taskAfterClear`.
export function deriveFigmaPendingClear(task, captureArrived) {
  const willClearFigmaPending = shouldClearFigmaPending({ markerPresent: hasFigmaPendingMarker(task), captureArrived })
  const taskAfterClear = willClearFigmaPending ? clearMatchingProvisional(task, ['figma-pending']) : task
  return { willClearFigmaPending, taskWithMarker: task, taskAfterClear }
}
