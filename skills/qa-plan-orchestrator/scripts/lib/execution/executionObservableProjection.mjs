// Pure projection of final-plan Iterates declarations through the live
// observability substitution/escalation plan. Declared-but-collapsed values
// remain visible claims; impossible dimensions take the explicit manual route.
const trimmed = (value) => String(value ?? '').trim()

export const projectObservableIterates = (iterates, substitutions = {}) => (
  Array.isArray(iterates) ? iterates : []
)
  .filter((entry) => entry && trimmed(entry.dimension) && Array.isArray(entry.values) && entry.values.length > 0)
  .map((entry) => {
    const dimension = trimmed(entry.dimension)
    const declared = trimmed(entry.values[0])
    const executed = substitutions?.[dimension]?.[declared] ?? declared
    const claims = [...new Set(entry.values.map(trimmed).filter((value) => value !== executed))]
    return { dimension, executed, claims }
  })

export function applyObservableEscalations(scenarios, escalations = {}) {
  const manualDimensions = new Set(Object.keys(escalations))
  return (scenarios ?? []).map((scenario) => (
    (scenario.iterates ?? []).some((entry) => manualDimensions.has(trimmed(entry?.dimension)))
      ? { ...scenario, route: 'manual' }
      : scenario
  ))
}
