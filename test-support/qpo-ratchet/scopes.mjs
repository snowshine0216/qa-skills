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

export const SCOPES = { qpo: QPO_SCOPE, qbt: QBT_SCOPE }

/** Throws on an unknown id rather than defaulting — a mistyped --scope must
 * never silently measure the wrong tree and report it clean. */
export function resolveScope(id) {
  const scope = SCOPES[id]
  if (!scope) throw new Error(`Unknown ratchet scope "${id}". Valid scopes: ${Object.keys(SCOPES).sort().join(', ')}`)
  return scope
}
