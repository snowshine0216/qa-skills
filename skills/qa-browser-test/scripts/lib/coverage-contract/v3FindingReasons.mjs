const explanations = Object.freeze({
  fixture: 'A required shared prerequisite fixture failed; the journal prevents this case from using it. The exact current object state still needs observation.',
  reset: 'A prior case failed to restore shared application or object state; this case cannot safely start until that state is restored and verified.',
  'master-failed': 'A prerequisite master case did not pass; this dependent case cannot execute until the existing coverage policy admits it again.',
  'dependency-unreachable': 'A prerequisite case reached a terminal outcome other than pass, so this case cannot satisfy its required dependency.',
  unavailable: 'The required execution account, capability or application target was unavailable for this case; its exact missing prerequisite needs observation.',
})
export function v3FindingReason(reason) {
  if (typeof reason !== 'string') return reason?.detail
  return explanations[reason] ? `${explanations[reason]} Original journal reason: ${reason}.` : reason
}
export function v3ObservedTrialDetails(event) {
  if (!(event?.attempt > 0)) return {}
  return { trials: 'Unavailable — the journal records executor attempts, not the number of observed UI trials.',
    current_state: 'Unavailable — the prior executor result does not establish the current browser and object state.',
    limitations: 'Prior execution was recorded. Intended actions below are planned steps, not a reconstruction of its actual browser actions.' }
}
