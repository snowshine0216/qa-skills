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
  const resolvedCycleKeys = new Set(resolved.cycles.map((c) => JSON.stringify(c)))
  const resolvedReverseDepKeys = new Set(resolved.reverseDeps.map((r) => JSON.stringify(r)))
  const resolvedUnresolvableDynamicKeys = new Set(resolved.unresolvableDynamic.map((u) => `${u.file}:${u.line}`))
  const resolvedFacadeKeys = new Set(resolvedFacade.map(facadeKey))

  return {
    ...baseline,
    oversizedModules: subtractMultiset(baseline.oversizedModules, resolved.modules, moduleValueKey),
    oversizedFunctions: subtractMultiset(baseline.oversizedFunctions, resolved.functions, functionValueKey),
    cycles: baseline.cycles.filter((c) => !resolvedCycleKeys.has(JSON.stringify(c))),
    reverseDeps: baseline.reverseDeps.filter((r) => !resolvedReverseDepKeys.has(JSON.stringify(r))),
    unresolvableDynamic: (baseline.unresolvableDynamic ?? []).filter(
      (u) => !resolvedUnresolvableDynamicKeys.has(`${u.file}:${u.line}`)
    ),
    facadeRoutedImports: (baseline.facadeRoutedImports ?? []).filter((f) => !resolvedFacadeKeys.has(facadeKey(f))),
  }
}

const facadeKey = (f) => `${f.file}:${f.line}:${f.name}`
const moduleValueKey = (m) => m.path
// path::name alone is NOT a unique key — two functions can share it (e.g. two
// `<anonymous>` callbacks, or two same-named functions in one file, the exact
// C1 scenario that once hid a 55->199-line growth). Fold `lines` into the key
// too, so a still-oversized 199-line sibling is never conflated with an
// already-fixed 55-line one sharing the same path::name.
const functionValueKey = (f) => `${f.path}::${f.name}::${f.lines}`

// Removes exactly the multiset of `toRemove` entries from `list`, matched by
// `keyOf` on the FULL value (not just the ambiguous path::name grouping key)
// — each `toRemove` entry consumes exactly one matching `list` entry, so two
// baseline entries that collide on path::name but differ in `lines` are never
// conflated. `resolved.modules`/`resolved.functions` are exactly the specific
// baseline entries ratchet.mjs's diffSized (duplicate-safe: groups by key,
// pairs positionally by sorted `lines`) determined are no longer present in
// the current tree — this consumes precisely those, and nothing keyed the
// same but valued differently. Mirrors diffSized's own duplicate-safety
// (the C1 fix) rather than the single-key `Set` this function used before,
// which — at 2+ duplicate path::name entries — would prune ALL of them
// whenever ANY one resolved, silently discarding a baseline entry for a
// function that never shrank at all (that file's next size check then fails
// LOUD with a false "NEW oversized function", not silently).
function subtractMultiset(list, toRemove, keyOf) {
  const remaining = new Map()
  for (const item of toRemove) {
    const k = keyOf(item)
    remaining.set(k, (remaining.get(k) ?? 0) + 1)
  }
  const kept = []
  for (const item of list) {
    const k = keyOf(item)
    const count = remaining.get(k) ?? 0
    if (count > 0) remaining.set(k, count - 1)
    else kept.push(item)
  }
  return kept
}
