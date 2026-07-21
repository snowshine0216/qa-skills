// Pure logic for the qa-plan-orchestrator size ratchet's `--close-batch`
// gate. This is deliberately a SEPARATE module from ratchet.mjs (which is
// already at the 200-line module limit this tooling enforces on itself) —
// see docs/2026-07-19-qa-plan-orchestrator-drift-remediation for the
// nine-batch decomposition plan this gate closes.
//
// ratchet.mjs's compareToBaseline answers "did anything get WORSE relative to
// the committed baseline". This module answers a different question: "is
// this batch's assigned set ABSOLUTELY compliant right now" — module <=200
// lines, every function <=50 lines — regardless of what the baseline says. A
// function that shrank from a baselined 150 lines to 62 lines is not a
// regression (it got smaller), so compareToBaseline reports it clean; but 62
// still exceeds the 50-line hard limit, so batch closure must still fail it.
// That gap — a batch marked "done" while still over the hard limit — is
// exactly what slipped through in Batch 1 (convertMarkdownToXmindmark: 150 ->
// 62, ratchet said OK, --report caught it manually).
//
// No I/O, no logging — cli.mjs owns reading assignments.json/baseline.json,
// building the current inventory, and printing/exiting.

export const MODULE_LINE_LIMIT = 200
export const FUNCTION_LINE_LIMIT = 50

/**
 * Pure. Resolves which repo-relative paths are assigned to `batchId` in the
 * committed assignments.json shape `{ batches: string[], assignments: {
 * [path]: batchName } }`. `ok` is false when `batchId` is not one of
 * `assignments.batches` — the caller should report `validBatchIds` rather
 * than measuring anything against an id that was never defined.
 */
export function resolveBatchPaths(assignments, batchId) {
  const validBatchIds = [...assignments.batches].sort()
  if (!assignments.batches.includes(batchId)) {
    return { ok: false, validBatchIds, paths: [] }
  }
  const paths = Object.entries(assignments.assignments)
    .filter(([, batch]) => batch === batchId)
    .map(([path]) => path)
    .sort()
  return { ok: true, validBatchIds, paths }
}

/**
 * Pure. Checks one module record (the shape inventory.mjs's
 * buildModuleRecord/buildInventory produce: `{ path, lines,
 * oversizedFunctions: {name, lines}[] }`) against the ABSOLUTE limits —
 * never against a baseline value. Returns the concrete non-compliance items
 * for this single path: at most one `module` item, plus one `function` item
 * per function still over the limit. A missing record (path not found in
 * the current tree — e.g. deleted or renamed) yields no items: there is
 * nothing left at that path to violate.
 */
export function checkModuleAbsoluteCompliance(moduleRecord) {
  if (!moduleRecord) return []
  const moduleItem =
    moduleRecord.lines > MODULE_LINE_LIMIT
      ? [{ kind: 'module', path: moduleRecord.path, lines: moduleRecord.lines, limit: MODULE_LINE_LIMIT }]
      : []
  const functionItems = moduleRecord.oversizedFunctions
    .filter((fn) => fn.lines > FUNCTION_LINE_LIMIT)
    .map((fn) => ({
      kind: 'function',
      path: moduleRecord.path,
      name: fn.name,
      lines: fn.lines,
      limit: FUNCTION_LINE_LIMIT,
    }))
  return [...moduleItem, ...functionItems]
}

/**
 * Pure. Full batch-closure check: resolves `batchId`'s assigned paths from
 * `assignments`, then checks each against the ABSOLUTE limits using
 * `moduleRecords` (inventory.mjs's `buildInventory(...).modules` for the
 * CURRENT tree). `ok` is true only when every assigned path is fully
 * compliant. `unknownBatch` distinguishes "batch id not defined" from "batch
 * defined but not yet compliant" — the caller maps the former to a distinct
 * exit code.
 */
export function checkBatchClosure(assignments, moduleRecords, batchId) {
  const resolved = resolveBatchPaths(assignments, batchId)
  if (!resolved.ok) {
    return { ok: false, unknownBatch: true, batchId, validBatchIds: resolved.validBatchIds, assignedPaths: [], violations: [] }
  }

  const recordsByPath = new Map(moduleRecords.map((m) => [m.path, m]))
  const violations = resolved.paths.flatMap((path) => checkModuleAbsoluteCompliance(recordsByPath.get(path)))

  return {
    ok: violations.length === 0,
    unknownBatch: false,
    batchId,
    validBatchIds: resolved.validBatchIds,
    assignedPaths: resolved.paths,
    violations,
  }
}
