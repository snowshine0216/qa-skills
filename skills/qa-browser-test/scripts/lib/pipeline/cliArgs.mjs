// skills/qa-browser-test/scripts/lib/pipeline/cliArgs.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the CLI-argument parser, parseArgs.

// Parse CLI args
export function parseArgs(argv) {
  const [stage, runDir, ...rest] = argv
  const opts = { stage, runDir }

  // write-meta has a positional <scenarioId> before flags
  let startIdx = 0
  if (stage === 'write-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.scenarioId = rest[0]
    startIdx = 1
  }
  if (stage === 'write-object-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.objectName = rest[0]
    startIdx = 1
  }
  if (stage === 'update-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.metaId = rest[0]
    startIdx = 1
  }
  if ((stage === 'mark-object-dispatched' || stage === 'mark-scenario-dispatched') && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.unitId = rest[0]
    startIdx = 1
  }
  if (stage === 'write-standalone-usage' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.fileId = rest[0]
    startIdx = 1
  }

  for (let i = startIdx; i < rest.length; i += 1) {
    if (rest[i] === '--qa-plan') { opts.qaPlan = rest[++i] }
    else if (rest[i] === '--objects-to-create') { opts.objectsToCreate = rest[++i] }
    else if (rest[i] === '--env-url' || rest[i] === '--user' || rest[i] === '--credentials') {
      console.error(`runStage.mjs: ${rest[i]} was removed in the multi-env refactor. Callers must pass env config via QA_BROWSER_ENVS_JSON (set by run.sh via envParserCli.mjs).`)
      process.exit(2)
    }
    else if (rest[i] === '--scenario-timeout') { opts.scenarioTimeout = Number(rest[++i]) || 10 }
    else if (rest[i] === '--scenario-filter') { opts.scenarioFilter = rest[++i] }
    // write-meta flags (Block 1 / 3 post-dispatch contract)
    else if (rest[i] === '--wiki-articles') { opts.wikiArticles = Number(rest[++i]) || 0 }
    else if (rest[i] === '--lessons-in') { opts.lessonsIn = Number(rest[++i]) || 0 }
    else if (rest[i] === '--lessons-out') { opts.lessonsOut = Number(rest[++i]) || 0 }
    else if (rest[i] === '--agent-name') { opts.agentName = rest[++i] }
    else if (rest[i] === '--agent-runtime') { opts.agentRuntime = rest[++i] }
    else if (rest[i] === '--fallback-used') { opts.fallbackUsed = rest[++i] === 'true' }
    else if (rest[i] === '--started-at') { opts.startedAt = rest[++i] }
    else if (rest[i] === '--completed-at') { opts.completedAt = rest[++i] }
    else if (rest[i] === '--findings-count') {
      rest[++i] // consume value
      console.error(`runStage.mjs: --findings-count was removed in the per-unit rework. Findings are computed automatically by write-object-meta.`)
      process.exit(2)
    }
    else if (rest[i] === '--nothing-durable') { opts.nothingDurable = rest[++i] === 'true' }
    else if (rest[i] === '--created') { opts.created = rest[++i] === 'true' }
    else if (rest[i] === '--object-result-path') { opts.objectResultPath = rest[++i] }
    else if (rest[i] === '--profiles-list') { opts.profilesListMode = true }
    else if (rest[i] === '--profiles-delete') { opts.profilesDeleteMode = rest[++i] }
    else if (rest[i] === '--profile-registry') { opts.profileRegistry = rest[++i] }
    else if (rest[i] === '--profile') { opts.profileCliDefault = rest[++i] }
    else if (rest[i] === '--subagent') { opts.subagent = rest[++i] }
    else if (rest[i] === '--manifest-path') { opts.manifestPath = rest[++i] }
    // #374: kept RAW. `Number(x) || 1` mapped '0', '-1', 'abc' and absent alike onto 1,
    // silently mis-booking the retry budget. The sub-command handlers validate via
    // parseAttemptArg and fail loudly instead.
    else if (rest[i] === '--attempt') { opts.attempt = rest[++i] }
    else if (rest[i] === '--generation') { opts.generation = rest[++i] }
    else if (rest[i] === '--parallel') { opts.parallel = rest[++i] === 'true' }
    // waive-gate flags (Phase 2a) — a waiver must name the gate, say why, and name a human.
    else if (rest[i] === '--gate') { opts.gate = rest[++i] }
    else if (rest[i] === '--reason') { opts.reason = rest[++i] }
    else if (rest[i] === '--approved-by') { opts.approvedBy = rest[++i] }
    // reingest-unit flag (Phase 1b) — the explicit escape hatch that replaces hand-editing
    // coverage_v3_unit_journal.json.
    else if (rest[i] === '--unit-id') { opts.unitId = rest[++i] }
  }
  // Also read from env vars (set by run.sh)
  if (!opts.scenarioFilter && process.env.SCENARIO_FILTER) { opts.scenarioFilter = process.env.SCENARIO_FILTER }
  return opts
}
