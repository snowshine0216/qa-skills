// Pure: the per-run priority budget (spec §3, CONTEXT.md "Priority budget").
// The formula is an intentional placeholder calibrated via the benchmark (§8.1);
// the formula string is carried so the calibration loop can see what produced a
// given budget. Enforcement is tolerance-banded at phase 6.
const OVER_BUDGET_RAIL = 1.25

export function computePriorityBudget({ ledgerRows, spineDimensionValues }) {
  const rows = Number(ledgerRows) || 0
  const dims = Number(spineDimensionValues) || 0
  return { budget: rows + dims, formula: 'f = ledgerRows + spineDimensionValues (placeholder, §8.1)' }
}

export function classifyBudgetBand(count, budget) {
  if (count <= budget) return 'pass'
  if (count <= OVER_BUDGET_RAIL * budget) return 'warn'
  return 'fail'
}

// Pure: count scenario bullets (lines carrying a <P\d> tag, matching the existing
// layering detector). Shared by validateBudgetBand and the phase5a lens-audit
// budget gate (isDraftOverPriorityBudget) so both count the same way.
export function countScenarioTags(draftContent) {
  return (String(draftContent || '').match(/<P\d+>/g) || []).length
}

// Pure: count scenario bullets and enforce the tolerance band. warn -> non-blocking.
export function validateBudgetBand(draftContent, budget) {
  const count = countScenarioTags(draftContent)
  const band = classifyBudgetBand(count, budget)
  if (band === 'pass') return { ok: true, failures: [], warnings: [] }
  const msg = `scenario count ${count} exceeds priority budget ${budget} (band=${band})`
  if (band === 'warn') return { ok: true, failures: [], warnings: [msg + ' — over-budget keeps need per-scenario justification'] }
  return { ok: false, failures: [msg + ' — cut below the line or widen the budget'], warnings: [] }
}

const ZERO_BUDGET_WAIVER =
  'priority budget computed as 0 — band enforcement waived (placeholder formula, spec §8.1)'

// Pure: phase-6 wiring wrapper around validateBudgetBand. `priorityBudget` is
// the raw `task.priority_budget` value (object or absent).
//   - absent (undefined/null, e.g. older runs / no ledger) -> silent no-op
//     pass, matching pre-Task-2.5 behaviour.
//   - present with budget 0 (reachable: explicit-"none" ledger -> ledgerRows
//     0; spine resolver unbuilt -> spineDimensionValues 0) -> band
//     enforcement is waived (the §8.1 formula is a placeholder) but the
//     waiver is surfaced as a visible, non-blocking warning rather than
//     silently collapsing into the "absent" case.
//   - present with a positive budget -> delegates to validateBudgetBand.
export function validateBudgetBandForPhase6(draftContent, priorityBudget) {
  if (priorityBudget == null) return { ok: true, failures: [], warnings: [] }
  const budget = Number(priorityBudget.budget) || 0
  if (budget === 0) return { ok: true, failures: [], warnings: [ZERO_BUDGET_WAIVER] }
  return validateBudgetBand(draftContent, budget)
}

// Pure: spec §3 gate for the phase5a coverage-completeness lens audit — "the
// 9 lenses may emit at most advisory (non-blocking) findings once the
// [priority] budget is reached". `priorityBudget` is the raw `task.priority_budget`
// value (object or absent), mirroring validateBudgetBandForPhase6's handling:
//   - absent (undefined/null, e.g. older runs / no ledger) -> false, so the
//     lens-audit gate stays blocking — byte-identical back-compat with
//     pre-Task-2.5b behaviour.
//   - present but the budget field is not a finite number (missing, NaN,
//     Infinity) -> false (nothing to compare against).
//   - present with a finite budget -> true once the draft's scenario count
//     has reached (>=) the budget, including budget 0 (any non-negative
//     count is already at/over a zero budget).
export function isDraftOverPriorityBudget(draftContent, priorityBudget) {
  if (priorityBudget == null) return false
  const budget = Number(priorityBudget.budget)
  if (!Number.isFinite(budget)) return false
  return countScenarioTags(draftContent) >= budget
}
