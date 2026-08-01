// skills/qa-browser-test/scripts/lib/pipeline/stageStateSeed.mjs
// Pure builders for the seed workflowState.loadState receives, extracted from
// pipeline/stageDispatch.mjs's main during its decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). No I/O and no
// process.env read: the environment arrives as a parameter so every field is
// reachable from a test without mutating the real process.

/**
 * Pure. Parses QA_BROWSER_ENVS_JSON into `{ envs, warning }`.
 *
 * `envs` is null when the variable is absent, empty, or malformed — loadState then
 * preserves whatever envs are already persisted on disk, which is what makes a
 * resume work. A malformed value additionally yields a warning string for the
 * caller to print; an absent one does not. That is why this returns two fields
 * rather than just null: "no envs were supplied" and "envs were supplied and are
 * broken" are different events, and only the second deserves output.
 */
export function parseEnvsJson(raw) {
  if (!raw) return { envs: null, warning: null }
  try {
    return { envs: JSON.parse(raw), warning: null }
  } catch (err) {
    return { envs: null, warning: `[envs] Failed to parse QA_BROWSER_ENVS_JSON: ${err.message}` }
  }
}

/**
 * Pure. The flags a run starts with.
 *
 * headless defaults ON and only the exact string 'false' turns it off, so an unset,
 * empty, or misspelled value keeps the browser headless rather than silently
 * opening a window on a CI box. skip_confirm is the mirror image: only the exact
 * string 'true' enables it.
 */
export function initialRunFlags(opts, env) {
  return {
    headless: env.QA_BROWSER_HEADLESS !== 'false',
    skip_confirm: env.QA_BROWSER_SKIP_CONFIRM === 'true',
    ...(opts.objectsToCreate ? { objects_to_create_seed: opts.objectsToCreate } : {}),
    ...(opts.scenarioFilter ? { scenario_filter: opts.scenarioFilter } : {}),
  }
}

/**
 * Pure. The seed loadState receives. Built at both call sites of the stage-entry
 * flow — the initial load, and the reload that follows the on-entry reconcile —
 * which previously restated runId, qaPlanPath and envs separately and could drift
 * apart without anything noticing. Only `flags` legitimately differs between them:
 * the reload passes back the flags already resolved onto state.task.
 */
export function loadStateSeed(opts, env, envs, flags) {
  return {
    runId: env.RUN_ID || 'unknown',
    qaPlanPath: opts.qaPlan || env.QA_PLAN || '',
    envs,
    flags,
  }
}
