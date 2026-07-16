// Pure: the qa-browser-test v2 execution-unit identity (ADR 0024 decision 2 / plan D2).
// One logical `Applies to:` row -> `<source-id>--<verbatim-Surface-coordinate>--<verbatim-mode>`.
// Surface coordinates never contain "/" or spaces (CONTEXT.md "Surface coordinate"), so the
// joined id is filesystem-safe and never depends on sequential renumbering.
export function buildExecutionUnitId(sourceId, surface, mode) {
  return `${sourceId}--${surface}--${mode}`
}
