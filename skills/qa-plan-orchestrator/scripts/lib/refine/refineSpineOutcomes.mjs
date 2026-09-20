export function staleSpineOutcome() {
  return { refreshed: false, status: 'stale' }
}

export function malformedSpineOutcome(path, error) {
  return { ...staleSpineOutcome(), spineMalformed: { path, error } }
}

function codedError(message) {
  const error = new Error(message)
  error.code = 6
  return error
}

export function requiredConsumptionError(featureId, requiredConsumption) {
  return codedError(
    `REFINE_SPINE_INVALID: ${requiredConsumption.code} — ${requiredConsumption.message}\n` +
    `feature ${featureId}; clear the halt by re-declaring capability_applicability=not-applicable via FQPO_FEATURE_TYPE ` +
    '(--refine ... --feature-type "...capability_applicability=not-applicable") if the capability lane genuinely does not apply, ' +
    'or supply the missing evidence and re-run --refine.',
  )
}

export function obligationError(errors) {
  return codedError(`SPINE_COVERAGE_STALE: ${errors.join('; ')}`)
}
