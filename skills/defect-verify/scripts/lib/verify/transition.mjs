// Pure: choose the Jira transition that closes a passed defect from the issue's transitions
// (the `.transitions` array of GET /rest/api/3/issue/<KEY>/transitions).

const CLOSED_STATUS = 'done'

const lower = (s) => String(s ?? '').toLowerCase()

const targetOf = (t) => t?.to?.name ?? '?'

export const describeTransitions = (transitions) =>
  transitions.length === 0
    ? '  (none)'
    : transitions.map((t) => `  ${t.name} -> ${targetOf(t)} (${t.id})`).join('\n')

const pickError = (headline, transitions) =>
  new Error(`${headline}. Transitions available:\n${describeTransitions(transitions)}`)

const summarize = (t) => ({ id: t.id, name: t.name, to: targetOf(t) })

const byName = (transitions, override) => {
  const hit = transitions.find((t) => lower(t.name) === lower(override))
  if (!hit) throw pickError(`no transition named "${override}" (DEFECT_VERIFY_CLOSE_TRANSITION)`, transitions)
  return summarize(hit)
}

const byTarget = (transitions) => {
  const hits = transitions.filter((t) => lower(t?.to?.name) === CLOSED_STATUS)
  if (hits.length === 0) throw pickError('no transition leads to Done', transitions)
  if (hits.length > 1) {
    throw pickError(`${hits.length} transitions lead to Done; set DEFECT_VERIFY_CLOSE_TRANSITION to pick one`, transitions)
  }
  return summarize(hits[0])
}

// Returns { id, name, to } or throws an Error that lists every transition.
export const pickCloseTransition = (transitions, override) => {
  const list = Array.isArray(transitions) ? transitions : []
  return override ? byName(list, override) : byTarget(list)
}
