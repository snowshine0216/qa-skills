// Pure: the qa-browser-test v2 execution-unit identity (ADR 0024 decision 2 / plan D2).
// One logical `Applies to:` row -> `<source-id>--<verbatim-Surface-coordinate>--<verbatim-mode>`.
// Surface coordinates never contain "/" or spaces (CONTEXT.md "Surface coordinate"), so the
// joined id is filesystem-safe and never depends on sequential renumbering.
export function buildExecutionUnitId(sourceId, surface, mode) {
  return `${sourceId}--${surface}--${mode}`
}

// Pure: the v2 execution-unit id grammar (fix A2, Task 3) — `scenario-NN--<surface>--<mode>`,
// each segment a run of non-whitespace, joined by literal "--". Anchored full-string so a
// v1 id ("scenario-04") or an arbitrary token never accidentally matches.
const V2_UNIT_ID_RE = /^(scenario-\d+)--(\S+)--(\S+)$/

/**
 * Pure: does `id` match the v2 execution-unit id grammar? Round-trips
 * buildExecutionUnitId — true iff `id` was (or could have been) produced by
 * `buildExecutionUnitId(sourceId, surface, mode)` for some sourceId matching
 * `scenario-NN`.
 */
export function isV2UnitId(id) {
  return typeof id === 'string' && V2_UNIT_ID_RE.test(id)
}

/**
 * Pure: parse a v2 execution-unit id back into its parts. Returns
 * `{ sourceId, surface, mode }` when `id` matches the grammar, else `null` —
 * never throws, so callers can use it as a type guard.
 */
export function parseExecutionUnitId(id) {
  if (typeof id !== 'string') return null
  const match = id.match(V2_UNIT_ID_RE)
  if (!match) return null
  const [, sourceId, surface, mode] = match
  return { sourceId, surface, mode }
}
