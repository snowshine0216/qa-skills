// skills/qa-browser-test/scripts/lib/coverage-contract/v3RolloutGuard.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs. Hoisted for the same reason stageLimits.mjs and
// spawnSignal.mjs were: review/reviewStage.mjs (Slice 3) needs this guard too,
// and runStage.mjs is the QBT ratchet's sole registered entrypoint — nothing
// under lib/ may import it back without creating a domain->entrypoint reverse
// dependency (and, here, a two-file import cycle with reviewStage.mjs).
// Nothing imports it back: after Slice 8 the three call sites are
// pipeline/userPlanApprovalStage.mjs, pipeline/executionStage.mjs, and
// review/reviewStage.mjs — runStage.mjs neither calls nor imports this guard.
import { resolveRolloutMode } from './executionContractV3.mjs'

export function assertV3RolloutMode(env = process.env) {
  const mode = resolveRolloutMode(env)
  if (mode !== 'enforce') {
    throw new Error(
      `coverage-contract v3 run cannot continue while rollout mode is "${mode}"; ` +
      'the rollback is active, so start a fresh run to rebuild legacy execution artifacts'
    )
  }
}
