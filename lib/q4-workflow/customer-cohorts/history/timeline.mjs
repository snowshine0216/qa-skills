export function orderedEvents(issue) {
  return (issue.history?.pages ?? []).flatMap(page => page.events ?? [])
    .slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

export function timeline(issue) {
  const initial = issue.history?.initial
  if (!initial) return []
  return orderedEvents(issue).reduce((states, event) => [...states, { at: event.at,
    fields: { ...states.at(-1).fields, ...event.changes } }], [{ ...initial, fields: { ...initial.fields } }])
}

export function stateAt(issue, cutoff) {
  return timeline(issue).findLast(state => Date.parse(state.at) <= Date.parse(cutoff)) ?? null
}
