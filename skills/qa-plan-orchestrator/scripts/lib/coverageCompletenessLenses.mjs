// Final-plan-promotion contract: the nine coverage-completeness lenses
// applied during Phase 5a review, plus the small shared vocabulary
// (applicable/status enums, empty-cell detection) used to validate the
// `## Coverage Completeness Lens Audit` table against them. Extracted from
// qaPlanValidators.mjs (Batch 3B). See
// references/coverage-completeness-lenses.md for the full explanation and a
// worked example per lens.
export const COVERAGE_COMPLETENESS_LENSES = [
  {
    id: 'SET_MEMBERSHIP',
    name: 'Set-membership completeness',
    question:
      'When a scenario verifies behavior over a set of referenced items, are all set-membership variants tested (all-in, none-in, partial)?',
  },
  {
    id: 'NEGATIVE_VISIBILITY',
    name: 'Negative visibility matrix',
    question:
      'For every new affordance / menu entry / control, is each surface, mode, unit type, and state where it MUST NOT appear asserted?',
  },
  {
    id: 'INTERNAL_MODEL_PARITY',
    name: 'Internal-model parity',
    question:
      'For every internal-state contract surfaced by the design (named registries, mode flags, structural invariants), is there an internal-model assertion paired with the visual outcome?',
  },
  {
    id: 'COMPOSITION_MATRIX',
    name: 'Composition matrix',
    question:
      'For every heterogeneous composition the design enumerates, does the scenario set exercise each combination — including the "no-X" combination?',
  },
  {
    id: 'PATH_PARITY',
    name: 'Path parity',
    question:
      'For every parity path (undo / redo / save-reload / regression of pre-existing flows), is each path the new operation reaches covered with at least one scenario?',
  },
  {
    id: 'UNIT_VS_CONTAINER',
    name: 'Unit-vs-container distinction',
    question:
      'When the same right-click surface or affordance exposes both unit-level and container-level operations, is the negative-collision case asserted (unit op does not trigger container logic and vice versa)?',
  },
  {
    id: 'CROSS_BOUNDARY_REF_CLEARING',
    name: 'Cross-boundary reference clearing',
    question:
      'When cross-references span a boundary the feature does not preserve on copy/move (cross-layout, cross-page, cross-container), are the references explicitly cleared on the destination with no broken-reference indicator?',
  },
  {
    id: 'NEGATIVE_OF_POSITIVE',
    name: 'Negative variant of every positive rule',
    question:
      'For every positive rule the design enumerates ("rule R applies in context X"), is there an explicit scenario in a non-X context asserting that R does NOT apply?',
  },
  {
    id: 'CROSS_REF_FAMILY_ENUMERATION',
    name: 'Enumerate every cross-reference family on the surface',
    question:
      'When the feature touches an entity that holds multiple distinct families of cross-references (targets, legend associations, vis-as-filter bindings, formula deps), does the draft enumerate every family the surface admits — not just the one most prominently named in the design?',
  },
];

export const COVERAGE_LENS_ALLOWED_APPLICABLE = new Set(['yes', 'no']);
export const COVERAGE_LENS_ALLOWED_STATUS = new Set(['pass', 'fail', 'n/a']);

export function isEmptyCell(value) {
  const v = String(value || '').trim().toLowerCase();
  return v === '' || v === 'none' || v === '—' || v === '-';
}
