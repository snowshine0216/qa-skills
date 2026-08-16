const REVIEWER_OWNED_PRESERVATION_FAILURE = /(?:column header|column \d+ should|rows must include|row has invalid disposition|Missing coverage audit row|## Coverage Preservation Audit is required|requires source evidence)/i

export function ownerForRequiredAnalogGates(check) {
  return (check?.failures || []).some((failure) => String(failure).includes('remains unresolved'))
    ? 'operator'
    : 'phase5a-refactor'
}

export function ownerForCoveragePreservation(check) {
  return (check?.failures || []).some((failure) => REVIEWER_OWNED_PRESERVATION_FAILURE.test(String(failure)))
    ? 'phase5a-reviewer'
    : 'phase5a-refactor'
}

export function ownerForFoundationAcceptance(checks, failures) {
  const foundationOnly = failures.length > 0 && failures.every((failure) =>
    failure.startsWith('Phase 5a cannot return accept until foundational readiness passes:'))
  if (!foundationOnly) return 'phase5a-reviewer'
  const owners = checks.filter((check) => check.status === 'fail').map((check) => check.owner)
  if (owners.includes('operator')) return 'operator'
  return owners.includes('phase5a-reviewer') ? 'phase5a-reviewer' : 'phase5a-refactor'
}
