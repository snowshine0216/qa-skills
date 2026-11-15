// Presence transitions for AI-labelled Jira keys (METRICS-CATALOG §6a). Pure.
// A key is only ever marked gone after a COMPLETE search misses it, and only marked archived
// after a direct fetch says so. Partial or failed searches never change anything.
const FETCH_RESULTS = {
  archived: () => 'archived',
  'present-with-label': () => 'listed',
  'present-without-label': () => 'unlabelled',
  unreadable: (current, observation) => (observation.projectReadable ? 'archived' : current),
}

const TRANSITIONS = {
  listed: () => 'listed',
  'missing-from-complete-search': (current) => (current === 'listed' ? 'gone' : current),
  'missing-from-partial-search': (current) => current,
  'search-failed': (current) => current,
  fetched: (current, observation) => {
    const rule = FETCH_RESULTS[observation.result]
    if (!rule) throw new Error('UNKNOWN_OBSERVATION')
    return rule(current, observation)
  },
}

export const nextPresence = (current, observation) => {
  const transition = TRANSITIONS[observation?.kind]
  if (!transition) throw new Error('UNKNOWN_OBSERVATION')
  if (current === null && observation.kind !== 'listed') return null
  return transition(current, observation)
}
