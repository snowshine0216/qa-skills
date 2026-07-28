// skills/qa-browser-test/scripts/lib/pipeline/spawnSignal.mjs
// Extracted from runStage.mjs (Slice 2 of the runStage.mjs decomposition —
// see docs/2026-07-27-qa-browser-test-runstage-decomposition/), for the same
// reason stageLimits.mjs was: objectCreationStage.mjs (and any future
// extracted stage module) needs to throw this signal too, and runStage.mjs is
// the QBT ratchet's sole registered entrypoint — nothing under lib/ may
// import it back without creating a domain->entrypoint reverse dependency
// (and, here, a two-file import cycle with whichever stage module calls
// this). Hoisting the 3-line signal itself out is cheaper than either.
// Signal that a spawn manifest is ready (orchestrator will handle dispatch)
export function spawnSignal(manifestPath) {
  return Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath })
}
