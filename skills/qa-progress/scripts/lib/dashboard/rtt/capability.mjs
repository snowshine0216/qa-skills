import { AI_VERIFY_SOURCE_IDS, definitionsFor } from '../../sources/definitions.mjs'
import { liveVerificationRequest } from '../../rtt/verification/transport.mjs'
import { RTT_QUERY_POLICY, verificationDefinitions } from '../../rtt/verification/query.mjs'
import { digest, sourceKey, syncError } from '../sync/contract.mjs'

export const RTT_CAPABILITY_ID = 'jira-rtt-verification'
export const defaultRtt = () => {
  const live = liveVerificationRequest()
  return live ? { mode: 'live', ...live } : null
}
export function captureRtt(rtt) {
  if (!rtt) return null
  const descriptor = { id: RTT_CAPABILITY_ID, type: 'jira-rtt-capability',
    contract: 'jira-rtt/v1', site: rtt.site, mode: rtt.mode,
    provenanceOrigin: rtt.provenanceOrigin ?? (rtt.mode === 'replay' ? 'retained-provider-package' : 'configured-live-Jira'),
    definitions: definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId }))),
    // A live read is bounded by the captured Sync start (or Backfill); a retained replay keeps its recorded queries
    // and its sealed identity.
    ...(rtt.mode === 'replay' ? {} : { queryPolicy: RTT_QUERY_POLICY }),
    ...(rtt.mode === 'replay' ? { package: rtt.package, observedAt: rtt.observedAt ?? null,
      knowledgeCutoff: rtt.knowledgeCutoff ?? null } : {}) }
  return { sourceKey: sourceKey(RTT_CAPABILITY_ID), adapter: 'jira-rtt/v1',
    fingerprint: digest(descriptor), descriptor }
}
export function assertCapturedRtt(captured, rtt) {
  const current = captureRtt(rtt)
  if (!current || captured.fingerprint !== current.fingerprint ||
    digest(captured.descriptor) !== current.fingerprint) throw syncError('RTT_SCOPE_CHANGED')
}

// Pure: the exact definitions a captured read uses, derived only from the captured descriptor and request.
export const readDefinitions = (descriptor, request) => descriptor.queryPolicy === RTT_QUERY_POLICY
  ? verificationDefinitions({ window: request.window, backfill: request.backfill === true }) : descriptor.definitions
