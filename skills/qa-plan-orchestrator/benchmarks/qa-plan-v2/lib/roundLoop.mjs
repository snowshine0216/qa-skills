/**
 * roundLoop.mjs — pure round-retry orchestrator for eval phases.
 *
 * The harness injects runPhaseOnce (spawns the real subprocess + collects
 * structured validator results) and postFailureHook (writes feedback file,
 * bumps task.<phaseId>_round in task.json) so this module stays free of
 * I/O and is trivially testable with fakes.
 */

export async function runPhaseWithRetries({
  phaseId, featureId, runDir, fixtureDir,
  maxRounds, runPhaseOnce, postFailureHook,
}) {
  const rounds = []
  for (let round = 1; round <= maxRounds; round += 1) {
    const outcome = await runPhaseOnce({ phaseId, featureId, runDir, fixtureDir, round })
    rounds.push({
      round,
      ok: Boolean(outcome.ok),
      duration_ms: outcome.duration_ms ?? null,
      validators: outcome.validators || [],
      feedback_written: false,
      error: outcome.ok ? null : (outcome.error ?? null),
    })
    if (outcome.ok) break
    if (round < maxRounds) {
      await postFailureHook({
        phaseId, featureId, runDir, fixtureDir,
        round, validators: outcome.validators || [],
      })
      rounds[rounds.length - 1].feedback_written = true
    }
  }
  const last = rounds[rounds.length - 1]
  const ok = Boolean(last?.ok)
  const finalRound = last?.round ?? 0
  return {
    ok,
    finalRound,
    rescue: ok && finalRound > 1,
    exhausted: !ok && finalRound === maxRounds,
    rounds,
  }
}
