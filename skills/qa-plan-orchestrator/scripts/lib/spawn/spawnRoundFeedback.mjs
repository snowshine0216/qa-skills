// Round-feedback plumbing shared by the exhaustive-4a shard dispatch
// (spawnPhase4aShards) and the phase4c compress-group dispatch
// (spawnPhase4cAgents) — moved out of runPhase.mjs (batch-8, spawn/CLI domain
// seam) ahead of both dependents, the same pattern earlier batch-8 seams used
// for shared infra (e.g. validationRunner.mjs before its postValidatePhaseN
// consumers). Never exported from runPhase.mjs; imported here directly by
// both spawn/spawnPhase4a.mjs and spawn/spawnPhase4c.mjs.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// I/O: read the round-feedback artifact runValidations / repairPoisonedCacheOnError write
// (context/<phaseId>_round_feedback.md); '' when absent. Item 003 fix round 3 (finding 2):
// the exhaustive-4a shard and 4c compress-group dispatches consume this the same way legacy
// phases consume round feedback (prependRoundFeedback in promptBuilders.mjs) — gated on file
// PRESENCE rather than the legacy round counter, because these re-dispatches happen within
// the SAME round after the poisoned/rejected output was archived.
export async function loadSpawnRoundFeedback(runDir, phaseId) {
  try {
    return await readFile(join(runDir, 'context', `${phaseId}_round_feedback.md`), 'utf8')
  } catch {
    return ''
  }
}

// Pure: mirrors prependRoundFeedback's preamble format exactly (promptBuilders.mjs) so the
// re-dispatched agent sees the prior failures first. No-op when there is no feedback.
export function prependSpawnRoundFeedback(prompt, feedback) {
  if (!feedback || !feedback.trim()) return prompt
  return `PRIOR ROUND FEEDBACK — FIX THESE FIRST\n\n${feedback}\n\n---\n\n${prompt}`
}
