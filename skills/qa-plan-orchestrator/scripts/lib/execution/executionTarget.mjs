// Pure projection of a campaign's dispatch target. UI/native coordinates keep
// their evidence-selected master. Explicit non-UI routes remain executable
// without inventing an Applies-to surface.
const trimmed = (value) => String(value ?? '').trim()

export function buildExecutionTarget(master, declaredRoute) {
  if (master) return { kind: 'surface', ...master }
  const route = trimmed(declaredRoute)
  if (!route) return null
  return {
    kind: 'route',
    route,
    selection_reason: 'explicit scenario route with no Applies-to coordinate',
    rejected_coordinates: [],
  }
}
