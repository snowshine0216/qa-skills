// test-support/qpo-ratchet/scopes.mjs
// The registry of trees this ratchet measures. Each record is the complete
// set of facts that make the otherwise scope-agnostic measurement core
// (measure/parse/inventory/importGraph/facadeImportAnalysis/ratchet) point
// at one skill: which files are production, which are composition
// entrypoints nothing else may import, and where that scope's committed
// baseline + assignments live.
//
// Pure data. Adding a scope here plus its two JSON files and one gate test
// is the whole cost of putting another skill under the ratchet.

/** qa-plan-orchestrator — the original scope (WS0-1). */
export const QPO_SCOPE = {
  id: 'qpo',
  productionRoot: 'skills/qa-plan-orchestrator/scripts',
  entrypoints: [
    'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
    'skills/qa-plan-orchestrator/scripts/lib/refine.mjs',
    // every top-level CLI root under scripts/:
    'skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs',
    'skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs',
    'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs',
    'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs',
  ],
  baselinePath: 'test-support/qpo-ratchet/baseline.json',
  assignmentsPath: 'test-support/qpo-ratchet/assignments.json',
}

/** qa-browser-test — added for the runStage.mjs decomposition. Its single
 * entrypoint is the CLI run.sh invokes by literal path at 8 call sites. */
export const QBT_SCOPE = {
  id: 'qbt',
  productionRoot: 'skills/qa-browser-test/scripts',
  entrypoints: ['skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'],
  baselinePath: 'test-support/qbt-ratchet/baseline.json',
  assignmentsPath: 'test-support/qbt-ratchet/assignments.json',
}

/**
 * The trace ratchet (plan S11 §2) — every dispatch branch and every spawn site
 * still emits a trace record.
 *
 * DELIBERATELY NOT IN `SCOPES` BELOW, and that is a correction to the prompt
 * that specified this work ("a third entry in scopes.mjs, not a new tool").
 * The scope DATA belongs here; the shared cli.mjs does not fit it. That CLI's
 * contract is size + dependency findings, batch assignments, batch closure and
 * facade imports — a trace finding has none of those, so putting this in
 * `SCOPES` would make `--scope trace` resolve into a tool that then reads an
 * `assignmentsPath` this scope does not have. Exported for
 * test-support/trace-ratchet/, which supplies its own thin CLI and reuses
 * parse.mjs and scope.mjs.
 */
export const TRACE_SCOPE = {
  id: 'trace',
  // Both skills' production trees. `productionRoots` is plural where the other
  // scopes have one, because a dispatch branch in either skill loses the same
  // records.
  productionRoots: [QPO_SCOPE.productionRoot, QBT_SCOPE.productionRoot],

  // A spawn that is not handed its run directory writes NOTHING: spawnAgents.mjs
  // resolves `runDir: opts?.runDir ?? null`, and both trace halves return early
  // on null. `optionsIndex` is the position of the options parameter in each
  // declared signature — read from the signature and not from the call, or
  // `runSourceFamilyAgents(agents)` would be judged by inspecting its agents
  // array.
  spawnFunctions: [
    { name: 'runSingleAgent', optionsIndex: 3 },
    { name: 'runSourceFamilyAgents', optionsIndex: 1 },
  ],
  requiredSpawnOption: 'runDir',

  // Each skill's single dispatch choke point. `routing` is the symbol that
  // selects a branch; `bracket` is the call that opens the trace around it. A
  // routing call outside a function that opens the bracket loses the stage
  // lifecycle AND the invocation record — so the parameters that phase ran with
  // are gone too, not just its timing.
  dispatchers: [
    {
      module: 'skills/qa-plan-orchestrator/scripts/lib/cli/phaseDispatch.mjs',
      routing: 'routePhase',
      bracket: 'beginPhaseTrace',
    },
    {
      module: 'skills/qa-browser-test/scripts/lib/pipeline/stageDispatch.mjs',
      routing: 'stageHandlerFor',
      bracket: 'runStageTraced',
    },
  ],

  // The single funnel every one of the six record kinds goes through. Counted
  // per module as a FLOOR, which is what makes "delete one appendTrace call and
  // watch it go red" a one-line demonstration.
  traceEmitters: ['appendTrace', 'appendTraceSync'],

  baselinePath: 'test-support/trace-ratchet/baseline.json',
}

export const SCOPES = { qpo: QPO_SCOPE, qbt: QBT_SCOPE }

/** Throws on an unknown id rather than defaulting — a mistyped --scope must
 * never silently measure the wrong tree and report it clean. */
export function resolveScope(id) {
  const scope = SCOPES[id]
  if (!scope) throw new Error(`Unknown ratchet scope "${id}". Valid scopes: ${Object.keys(SCOPES).sort().join(', ')}`)
  return scope
}
