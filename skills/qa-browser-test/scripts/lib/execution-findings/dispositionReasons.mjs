const named = (id, scenarios) => scenarios.find((row) => row.id === id)?.title
  ?? 'Unavailable — full prerequisite case name has not been supplied.'

export function describeSchedulingReason(reason, scenarios) {
  const detail = reason?.detail ?? {}
  switch (reason?.code) {
    case 'DEPENDENCY_UNMET': {
      const name = named(detail.from, scenarios)
      const requirement = detail.type === 'requires_artifact' ? 'its required output must be available' : 'it must pass'
      return { explanation: `Prerequisite ${name}: ${requirement}; its current status is ${detail.producerStatus ?? 'unavailable'}.`,
        next_action: `Complete prerequisite ${name} until ${requirement}, then resume this case from its first intended action.` }
    }
    case 'SETUP_BLOCKED': return { explanation: 'A previously attempted setup check failed or was blocked; this case cannot safely continue.',
      next_action: 'Resolve the failed setup condition, explicitly authorize a setup retry, then repeat this case’s intended setup actions.' }
    case 'RETRY_EXHAUSTED': return { explanation: `The case used ${detail.attempts} attempts and reached its limit of ${detail.cap}.`,
      next_action: 'Review the failed attempts and obtain the existing retry-policy authorization before retrying the first incomplete action.' }
    case 'OBJECT_COMPONENT_NOT_READY': return { explanation: `Required object ${detail.object ?? 'Unavailable — exact object name not supplied'} is not ready${detail.component_id ? '; a required component remains unavailable' : ''}.`,
      next_action: `Finish and verify the required setup for ${detail.object ?? 'the unavailable prerequisite object'}, then resume this case from its first intended action.` }
    case 'PREREQUISITE_HELD': return { explanation: 'Execution control has withheld authorization for this case’s prerequisite work.',
      next_action: 'Resolve the prerequisite hold through execution control and resume this case only after authorization is granted.' }
    default: return null
  }
}
