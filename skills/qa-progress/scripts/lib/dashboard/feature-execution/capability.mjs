import { resolve } from 'node:path'
import { mergeConfig, loadDotenv } from '../../../../../../lib/env.mjs'
import { digest, sourceKey } from '../sync/contract.mjs'
export const featureCapabilityId = 'local-feature-execution'
export const featureDefinition = { reader: 'qa-plans-runs/v1', selector: 'FEATURE/runs/RUN/test-results.md',
  featurePattern: '^[A-Z][A-Z0-9_]*-\\d+$', timeRule: 'original Run start after revision and explicit lineage reconciliation', actualScope: 'configured native tree; no date prefilter' }
export const FEATURE_SETUP_ACTION = 'Set QA_PLANS_ROOT (environment or the shared .env) to your qa-plans checkout, ' +
  'then restart `npm run dashboard:review` and Sync.'
export function defaultFeature() {
  const root = mergeConfig(process.env, loadDotenv()).QA_PLANS_ROOT
  return root ? { root: resolve(root) } : null
}
export function captureFeature(feature) {
  if (!feature?.root) return null
  const root = resolve(feature.root)
  const descriptor = { id: featureCapabilityId, type: 'local-feature-capability', root,
    namespace: feature.namespace ?? root, definition: featureDefinition }
  return { sourceKey: sourceKey(featureCapabilityId), adapter: 'local-feature-execution/v1',
    fingerprint: digest(descriptor), descriptor }
}
export function assertFeatureRequest(captured) {
  if (captured.adapter !== 'local-feature-execution/v1' || captured.fingerprint !== digest(captured.descriptor) ||
    captured.descriptor.type !== 'local-feature-capability' || digest(captured.descriptor.definition) !== digest(featureDefinition)) throw new Error('FEATURE_CAPTURE_REQUEST_INVALID')
}
