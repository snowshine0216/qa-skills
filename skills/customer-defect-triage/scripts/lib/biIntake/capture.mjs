import { normalizeSourceRecordV2 } from '../source-record.mjs'

export function requireBiCapture({ bundle, sourceConfig, policy }) {
  normalizeSourceRecordV2({ ...bundle, catalog: sourceConfig.requiredFields,
    policy: { ...sourceConfig, sourcePolicyVersion: policy.policyVersion } })
  return bundle
}
