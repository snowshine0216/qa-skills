// Pure: the qa-browser-test v2 execution-unit identity (ADR 0024 decision 2 / plan D2).
// One logical `Applies to:` row -> `<source-id>--<verbatim-Surface-coordinate>--<verbatim-mode>`.
// Surface coordinates never contain "/" or spaces (CONTEXT.md "Surface coordinate"), so the
// joined id is filesystem-safe and never depends on sequential renumbering.
export function buildExecutionUnitId(sourceId, surface, mode) {
  return `${sourceId}--${surface}--${mode}`
}

// Pure: the v2 execution-unit id grammar (fix A2, Task 3) — `scenario-NN--<surface>--<mode>`,
// joined by literal "--". Anchored full-string so a v1 id ("scenario-04") or an arbitrary
// token never accidentally matches.
//
// The surface/mode segments are `[\s\S]*`, NOT `\S+` (final-review finding 1): the grammar
// must mirror the CONSTRUCTOR above, which happily emits an empty or whitespace-bearing
// segment. planGrammar.mjs parses an `Applies to:` coordinate with no "/mode" as
// `{surface: pair, mode: ''}` (lenient, ADR 0012) and never rejects a spaced surface, and
// manifestBuilder marks the resulting unit `kind: 'browser'` either way — so those ids DO
// reach the run. Under the old `\S+` grammar they failed isV2UnitId, which is the v2
// identity signal every V2_MANIFEST_REQUIRED guard reads (v2ManifestGuard.mjs), and so
// walked straight past those guards and mutated a run with no frozen manifest.
const V2_UNIT_ID_RE = /^(scenario-\d+)--([\s\S]*)--([\s\S]*)$/

/**
 * Pure: does `id` match the v2 execution-unit id grammar? TOTAL over
 * buildExecutionUnitId — true for EVERY id `buildExecutionUnitId(sourceId,
 * surface, mode)` can produce from a sourceId matching `scenario-NN`,
 * whatever the surface and mode are (including empty ones). False for
 * everything else, a v1 id (`scenario-NN`) most of all.
 */
export function isV2UnitId(id) {
  return typeof id === 'string' && V2_UNIT_ID_RE.test(id)
}

/**
 * Pure: parse a v2 execution-unit id back into its parts. Returns
 * `{ sourceId, surface, mode }` when `id` matches the grammar, else `null` —
 * never throws, so callers can use it as a type guard. Splits on the RIGHTMOST
 * "--" (greedy-then-backtrack), so it recovers the constructor's exact inputs
 * for every id whose MODE contains no "--"; for one that does, recognition is
 * still total but the leading chunk of the mode is attributed to the surface.
 */
export function parseExecutionUnitId(id) {
  if (typeof id !== 'string') return null
  const match = id.match(V2_UNIT_ID_RE)
  if (!match) return null
  const [, sourceId, surface, mode] = match
  return { sourceId, surface, mode }
}
