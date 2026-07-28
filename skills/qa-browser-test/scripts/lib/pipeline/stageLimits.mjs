// skills/qa-browser-test/scripts/lib/pipeline/stageLimits.mjs
// Shared pipeline limits. Extracted from runStage.mjs so scheduling and
// batch code can read the spawn cap without importing the CLI entrypoint —
// that import direction was half of the runStage <-> prepBatch/dispatchBatch
// cycle.

// Max times a stage can emit SPAWN_MANIFEST before erroring out
export const MAX_SPAWN_ATTEMPTS = 3
