// Pure human-readable formatters for cli.mjs's report/check output. Split
// out of cli.mjs so cli.mjs — the only file in the ratchet core that
// performs process I/O — stays under this tooling's own 200-line module
// limit. No I/O, no logging here; these functions only build strings.

/** Pure. One line per regression compareToBaseline reported. */
export function formatComparison(comparison) {
  return [
    ...comparison.newOversizedModules.map((m) => `NEW oversized module: ${m.path} (${m.lines} lines, limit 200)`),
    ...comparison.grownModules.map((m) => `GROWN module: ${m.path} — baseline ${m.baselineLines} -> current ${m.lines} lines`),
    ...comparison.newOversizedFunctions.map((f) => `NEW oversized function: ${f.path} :: ${f.name} (${f.lines} lines, limit 50)`),
    ...comparison.grownFunctions.map(
      (f) => `GROWN function: ${f.path} :: ${f.name} — baseline ${f.baselineLines} -> current ${f.lines} lines`
    ),
    ...comparison.newCycles.map((c) => `NEW import cycle: ${c.join(' -> ')}`),
    ...comparison.newReverseDeps.map((r) => `NEW reverse dependency: ${r.from} -> ${r.to} (${r.kind})`),
    ...comparison.newUnresolvableDynamic.map(
      (u) => `NEW unresolvable dynamic import: ${u.file}:${u.line} (non-literal specifier — cannot be graphed)`
    ),
  ]
}

/** Pure. One line per assignments.json validation problem. */
export function formatAssignmentIssues(assignmentCheck) {
  return [
    ...assignmentCheck.unassigned.map((path) => `UNASSIGNED violation (edit assignments.json): ${path}`),
    ...assignmentCheck.unknownBatch.map(({ path, batch }) => `UNKNOWN BATCH "${batch}" assigned to ${path}`),
  ]
}

/** Pure. One line per still-noncompliant item a --close-batch run found —
 * concrete enough (file, module-or-named-function, current value, limit)
 * that a developer can act on it without re-running anything. */
export function formatClosureViolations(closure) {
  return closure.violations.map((v) =>
    v.kind === 'module'
      ? `OVERSIZED MODULE (assigned to ${closure.batchId}): ${v.path} (${v.lines} lines, limit ${v.limit})`
      : `OVERSIZED FUNCTION (assigned to ${closure.batchId}): ${v.path} :: ${v.name} (${v.lines} lines, limit ${v.limit})`
  )
}

/** Pure. One line per NEW facade-routed import compareFacadeToBaseline
 * reported — naming the importing file/line, the name, the facade it came
 * through, and the physical home it should point to instead. */
export function formatFacadeFindings(facadeComparison) {
  return facadeComparison.added.map(
    (f) =>
      `NEW facade-routed import: ${f.file}:${f.line} imports "${f.name}" from ${f.importedFrom} — physical home is ${f.physicalHome}`
  )
}

/** Pure. One line per unresolvable facade-import chain — always reported,
 * never baselined: the checker could not verify this import is clean, which
 * must never read as a silent pass. */
export function formatUnresolvableChains(unresolvableChains) {
  return unresolvableChains.map(
    (u) =>
      `UNRESOLVABLE facade chain: ${u.file}:${u.line} imports "${u.name}" from ${u.importedFrom} (${u.reason}) — cannot verify physical home`
  )
}
