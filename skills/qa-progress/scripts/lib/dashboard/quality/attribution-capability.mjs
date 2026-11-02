import { existsSync } from 'node:fs'
import { resolveAuthoritativeOutputPath } from '../../../../../../lib/output.mjs'
import { loadDotenv } from '../../../../../../lib/env.mjs'
import { liveRequest } from '../../sources/adapters.mjs'
import { definitionsFor, JIRA_SITE } from '../../sources/definitions.mjs'
import { approvedReviewerOf } from '../../confirm/reviewer.mjs'
import { digest, sourceKey } from '../sync/contract.mjs'
export function defaultAttribution(root) {
  const sourceRoot = resolveAuthoritativeOutputPath(root, 'q4-workflow-evidence/2026-q4/records/progress')
  const request = liveRequest()
  if (!request || !existsSync(sourceRoot)) return null
  return { sourceRoot, request, readerId: 'existing-progress-ledger/v1', approvedReviewer: approvedReviewerOf({ env: process.env, localConfig: loadDotenv }) }
}
export function captureAttribution(attribution) {
  if (!attribution?.request) return null
  const descriptor = { id: 'jira-issue-attribution', type: 'jira-attribution-capability', provider: JIRA_SITE,
    definitions: definitionsFor([{ sourceId: 'ai-labels' }, { sourceId: 'ai-label-candidates' }]),
    sourceReader: { root: attribution.sourceRoot ?? null, id: attribution.readerId, approvedReviewer: attribution.approvedReviewer ?? null } }
  return { sourceKey: sourceKey(descriptor.id), adapter: 'jira-issue-attribution/v1', fingerprint: digest(descriptor), descriptor }
}
export function assertAttributionRequest(captured, attribution) {
  if (captureAttribution(attribution)?.fingerprint !== captured.fingerprint || digest(captured.descriptor) !== captured.fingerprint) throw new Error('ATTRIBUTION_SCOPE_CHANGED')
}
