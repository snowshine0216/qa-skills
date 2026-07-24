// Pure value-equivalence assertions over frozen plan snapshots (Task 4B).
//
// EXECUTED-value semantics, the mechanical projection of the Task 4B drafting
// contract onto the `Iterates:` grammar: each `Iterates:` line of an executable
// scenario executes exactly ONE value — its FIRST — while trailing members are
// visible equivalence claims riding the representative's line (never scheduled
// units). Under that contract each representative and each promoted value gets
// its own scenario, so distinct executed values per axis IS the executable
// value count the "at most three data-type values per axis" gate measures, and
// a Library-unauthorable value listed only as a trailing claim is legal while
// one executed directly is a violation.
import { defectCoverage, missingConcepts } from './conceptMatch.mjs'

const round4 = (value) => Math.round(value * 10000) / 10000

const executableWithAxis = (scenarios, prefix) => scenarios
  .filter((s) => s.executable)
  .flatMap((s) => (s.iterates ?? [])
    .filter((line) => line.dimension.startsWith(prefix) && line.values.length > 0)
    .map((line) => ({ scenario: s.title, axis: line.dimension, executed: line.values[0] })))

// Pure: distinct EXECUTED values per axis, sorted for determinism.
export function executedAxisValues(scenarios, prefix) {
  const byAxis = executableWithAxis(scenarios, prefix).reduce((acc, row) => {
    const values = acc.get(row.axis) ?? new Set()
    return new Map(acc).set(row.axis, new Set([...values, row.executed]))
  }, new Map())
  return [...byAxis.entries()]
    .map(([axis, values]) => ({ axis, values: [...values].sort() }))
    .sort((a, b) => a.axis.localeCompare(b.axis))
}

// Pure: the largest per-axis executed-value count (0 when the prefix never appears).
export function maxExecutedValuesPerAxis(scenarios, prefix) {
  return executedAxisValues(scenarios, prefix)
    .reduce((max, { values }) => Math.max(max, values.length), 0)
}

// Pure: executed units whose value is Library-unauthorable. Trailing claims never count.
export function unauthorableExecutedUnits(scenarios, prefix, unauthorableValues) {
  const unauthorable = new Set(unauthorableValues ?? [])
  return executableWithAxis(scenarios, prefix)
    .filter(({ executed }) => unauthorable.has(executed))
    .map(({ scenario, axis, executed }) => ({ scenario, axis, value: executed }))
}

// Pure: plan-derived initial amplification under executed-value semantics —
// one unit per Iterates line (min one per scenario), over unique executable
// logical checks (the executable scenarios). Null when nothing is executable.
export function recomputedAmplification(scenarios) {
  const executable = scenarios.filter((s) => s.executable)
  if (executable.length === 0) return null
  const units = executable.reduce((sum, s) => sum + Math.max(1, (s.iterates ?? []).length), 0)
  return { units, checks: executable.length, initial: round4(units / executable.length) }
}

// Pure: one direct-value-scenario check over one trial's scenarios.
function directCheckForTrial(trial, requiredConcepts) {
  const executable = trial.scenarios.filter((s) => s.executable)
  const { covered, by } = defectCoverage(executable, requiredConcepts)
  const missing = covered || executable.length === 0
    ? (covered ? [] : Object.keys(requiredConcepts))
    : missingConcepts(bestText(executable, requiredConcepts), requiredConcepts).map(({ category, index }) => `${category}[${index}]`)
  return { trial: trial.id, covered, by, missing }
}

function bestText(scenarios, concepts) {
  const ranked = scenarios
    .map((s) => ({ text: s.searchText, missing: missingConcepts(s.searchText, concepts).length }))
    .sort((a, b) => a.missing - b.missing)
  return ranked[0].text
}

// Pure: aggregate the configured value-equivalence assertions across trials —
// worst trial wins for counts/amplification; a direct check passes only when
// EVERY present trial carries the scenario (known-metric min rule).
export function evaluateValueEquivalence({ trials = [], config = {} }) {
  const prefix = config.data_type_dimension_prefix ?? null
  const perTrialMax = prefix ? trials.map((t) => maxExecutedValuesPerAxis(t.scenarios, prefix)) : []
  // Fail-closed: no prefix configured, or zero trial snapshots to evaluate,
  // means this gate was never actually run — null (-> n/a + FAIL in
  // reportFormat.mjs), never [] (which reads as "evaluated, zero violations").
  const unauthorableUnits = prefix && trials.length > 0
    ? trials.flatMap((t) => unauthorableExecutedUnits(t.scenarios, prefix, config.library_unauthorable_values)
      .map((row) => ({ trial: t.id, ...row })))
    : null
  const amplifications = trials
    .map((t) => recomputedAmplification(t.scenarios))
    .filter((amp) => amp !== null)
  const directChecks = (config.direct_value_scenarios ?? []).map(({ id, required_concepts }) => {
    const perTrial = trials.map((trial) => directCheckForTrial(trial, required_concepts))
    return { id, covered: perTrial.length > 0 && perTrial.every((row) => row.covered), perTrial }
  })
  return {
    axisUsage: prefix ? trials.map((t) => ({ trial: t.id, axes: executedAxisValues(t.scenarios, prefix) })) : [],
    maxExecutedValuesPerAxis: perTrialMax.length > 0 ? Math.max(...perTrialMax) : null,
    unauthorableUnits,
    recomputedInitialAmplification: amplifications.length > 0
      ? Math.max(...amplifications.map((amp) => amp.initial))
      : null,
    directChecks,
  }
}
