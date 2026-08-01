// Pure projection used when a filtered execution view shares the canonical journal.
// Scheduling and accounting only see events owned by the view; journal writes still use
// the complete document so an execution scope can never erase excluded scenario history.
export function eventsForView(view, events) {
  const unitIds = new Set((view?.units ?? []).map((unit) => unit.unit_id))
  return (events ?? []).filter((event) => unitIds.has(event.unit_id))
}
