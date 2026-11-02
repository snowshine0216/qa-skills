import { assertFeatureRequest } from './capability.mjs'
import { captureNative } from './capture.mjs'
import { admitSources } from '../index.mjs'
import { sourceReceipt } from '../sync/local.mjs'
export async function readFeatureSource({ root, captured, request, clock, feature }) {
  assertFeatureRequest(captured)
  const descriptor = await captureNative({ root, captured, clock, feature })
  const result = await admitSources(root, [descriptor])
  if (result.rejected.length) throw new Error(result.rejected[0].code)
  const source = result.accepted[0]
  return { source, partial: Boolean(source.gaps.length), receipt: { ...sourceReceipt(source, request.window),
    adapter: 'Native local Feature execution read', provenanceOrigin: 'configured-native-filesystem', captureId: source.featureEvidence.captureId,
    definition: captured.descriptor.definition, namespace: captured.descriptor.namespace,
    actualScope: 'Full configured native tree retained for lineage; cohort filtering follows reconciliation.',
    skipped: source.featureEvidence.skipped, reason: source.gaps.length ? 'FEATURE_RUNS_QUALIFIED' : null } }
}
