// Pure baseline-pruning logic for cli.mjs's `--update` flag. Split out of
// cli.mjs (which is the only file in the ratchet core that performs process
// I/O and was at its own 200-line limit) so cli.mjs stays focused on reading/
// writing/exiting and this stays a plain value transform: no I/O, no logging.
//
// Only entries named in `resolved`/`resolvedFacade` are removed; every
// remaining entry keeps its original value byte-for-byte, so the committed
// diff shows exactly the prune and nothing else. Spreads `baseline` first so
// any top-level key this function doesn't know about (future baseline
// metadata) survives an --update untouched, rather than being silently
// dropped by a hand-written exactly-these-keys object literal.

/**
 * Pure. `resolved` is compareToBaseline's (ratchet.mjs) resolved shape:
 * `{ modules, functions, cycles, reverseDeps, unresolvableDynamic }`.
 * `resolvedFacade` is compareFacadeToBaseline's (facadeImportAnalysis.mjs)
 * `removed` list — facade-routed-import findings no longer present.
 */
export function pruneBaseline(baseline, resolved, resolvedFacade = []) {
  const resolvedModulePaths = new Set(resolved.modules.map((m) => m.path))
  const resolvedFunctionKeys = new Set(resolved.functions.map((f) => `${f.path}::${f.name}`))
  const resolvedCycleKeys = new Set(resolved.cycles.map((c) => JSON.stringify(c)))
  const resolvedReverseDepKeys = new Set(resolved.reverseDeps.map((r) => JSON.stringify(r)))
  const resolvedUnresolvableDynamicKeys = new Set(resolved.unresolvableDynamic.map((u) => `${u.file}:${u.line}`))
  const resolvedFacadeKeys = new Set(resolvedFacade.map(facadeKey))

  return {
    ...baseline,
    oversizedModules: baseline.oversizedModules.filter((m) => !resolvedModulePaths.has(m.path)),
    oversizedFunctions: baseline.oversizedFunctions.filter((f) => !resolvedFunctionKeys.has(`${f.path}::${f.name}`)),
    cycles: baseline.cycles.filter((c) => !resolvedCycleKeys.has(JSON.stringify(c))),
    reverseDeps: baseline.reverseDeps.filter((r) => !resolvedReverseDepKeys.has(JSON.stringify(r))),
    unresolvableDynamic: (baseline.unresolvableDynamic ?? []).filter(
      (u) => !resolvedUnresolvableDynamicKeys.has(`${u.file}:${u.line}`)
    ),
    facadeRoutedImports: (baseline.facadeRoutedImports ?? []).filter((f) => !resolvedFacadeKeys.has(facadeKey(f))),
  }
}

const facadeKey = (f) => `${f.file}:${f.line}:${f.name}`
