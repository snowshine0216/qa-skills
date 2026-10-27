import { providerIdentityValue } from './record-identity.mjs'

const outcomes = {
  'ai-verify-pass': 'passed',
  'ai-fix-confirmation': 'passed',
  'ai-verify-failed': 'failed',
  'ai-verify-blocked': 'blocked',
}

export const rawVerificationValue = item => item.outcome ?? item.metadata?.label ?? null

export function verificationIdentity(item) {
  const providerId = providerIdentityValue(item.metadata?.issueId)
  if (providerId != null) return { state: 'resolved', recordId: item.id,
    providerId, reason: 'Immutable provider ID recorded.' }
  return { state: 'qualified', recordId: item.id, providerId: null,
    reason: 'Immutable provider ID is not recorded; retained logical identity preserved.' }
}

export function verificationEligibility({ selection, identity, eventTime }) {
  if (selection.state === 'ambiguous') return { state: 'excluded', code: 'SOURCE_ORDER_AMBIGUOUS',
    reason: selection.reason }
  if (identity.state !== 'resolved') return { state: 'excluded', code: 'IMMUTABLE_IDENTITY_MISSING',
    reason: identity.reason }
  if (!eventTime) return { state: 'excluded', code: 'VERIFICATION_TIME_MISSING',
    reason: 'No authoritative verification time is recorded.' }
  return { state: 'included', code: 'ELIGIBLE', reason: 'Authoritative identity and verification time recorded.' }
}

export function verificationSummary(record) {
  const included = record.eligibility.state === 'included'
  const bucket = included ? outcomes[record.effectiveValue] : null
  return {
    passed: bucket === 'passed' ? 1 : 0,
    failed: bucket === 'failed' ? 1 : 0,
    blocked: bucket === 'blocked' ? 1 : 0,
    timed: included ? 1 : 0,
    untimed: record.eventTime ? 0 : 1,
    excluded: included ? 0 : 1,
  }
}
