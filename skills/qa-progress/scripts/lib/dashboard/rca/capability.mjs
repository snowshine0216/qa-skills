import { getJiraConfig } from '../../../../../../lib/env.mjs'
import { liveRequest } from '../../sources/adapters.mjs'
import { candidateRequest } from '../../rca-candidates/request.mjs'
import { digest, sourceKey, syncError } from '../sync/contract.mjs'
export const RCA_CAPABILITY_ID = 'jira-rca-candidates'
export function defaultRca() {
  try { return { site: getJiraConfig().baseUrl, mode: 'live', request: liveRequest() } }
  catch { return null }
}
export function captureRca(rca) {
  if (!rca) return null
  const descriptor = { id: RCA_CAPABILITY_ID, type: 'jira-rca-capability', contract: 'jira-rca-candidates/v1',
    site: rca.site, mode: rca.mode, definition: candidateRequest({ captureId: 'selector' }).definition,
    ...(rca.mode === 'replay' ? { package: rca.package, observedAt: rca.observedAt ?? null } : {}) }
  return { sourceKey: sourceKey(RCA_CAPABILITY_ID), adapter: 'jira-rca-candidates/v1', fingerprint: digest(descriptor), descriptor }
}
export function assertCapturedRca(captured, rca) {
  const current = captureRca(rca)
  if (!current || current.fingerprint !== captured.fingerprint || digest(captured.descriptor) !== current.fingerprint) throw syncError('RCA_SCOPE_CHANGED')
}
