// The shape guard the report builders read every `scenarios/<unit>/result.json` through.
//
// BCIN-8194 (issue #473): Stage 8 died 31ms in with
// `TypeError: (r.observations || []).map is not a function`, naming neither the unit nor the
// expected shape. A hand-written seed had `observations` as prose rather than a list.
//
// `|| []` guards ABSENCE and nothing else — a present-but-wrong type passes straight through
// it and throws one line later, at a call site that has no idea which file it came from.
// Hand-written seeds are a supported operator move (this run needed three), so the shape
// check has to name the file, the field, and what it expected. Pure — no I/O.

// Fields the report builders spread or `.map()` over. Each is optional; only a present,
// non-null value of the wrong type is a problem.
const ARRAY_FIELDS = Object.freeze([
  'observations', 'lessons', 'lessons_out', 'errors', 'check_results', 'steps', 'findings',
  // `verification` joins the list for the same reason the others are on it: the report
  // builder maps over it, and a hand-authored seed writing it as prose would throw one
  // line later at a call site that has no idea which file it came from.
  'verification',
])

const typeNameOf = (value) => (Array.isArray(value) ? 'array' : typeof value)

/** Pure: every shape problem in one result, as an operator-readable message. */
export function scenarioResultProblems(result) {
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    return [`must be a JSON object, got ${typeNameOf(result)}`]
  }
  return ARRAY_FIELDS
    .filter((field) => result[field] != null && !Array.isArray(result[field]))
    .map((field) => `\`${field}\` must be an array, got ${typeNameOf(result[field])}`)
}

/**
 * Throws a named, attributable error when `result` is malformed; returns it otherwise.
 *
 * An ABSENT result (null/undefined) passes through untouched — "this unit produced no
 * result.json" is a normal, separately-handled state, not a malformed one. Only a present
 * value is judged.
 *
 * Fail-closed on purpose. A report built from a result whose fields are the wrong type is a
 * report that silently omits that unit's evidence — worse than a stage that stops and says
 * which file to fix.
 */
export function assertScenarioResultShape(result, unitId) {
  if (result === null || result === undefined) return result
  const problems = scenarioResultProblems(result)
  if (problems.length === 0) return result
  const error = new Error(
    `scenarios/${unitId}/result.json is malformed: ${problems.join('; ')}`,
  )
  error.code = 'SCENARIO_RESULT_MALFORMED'
  throw error
}
