// Pure typed identity, intentionally separate from the established Setup request hash.
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
export function computeDescriptionRewriteId({ shardId, allowedUnitIds, checkIds, feedback, reviewRound, baseShardSha256, basePresentationSha256 }) {
  return sha256Bytes(canonicalLeanJson({ target: 'description', shardId, allowedUnitIds, checkIds, feedback, reviewRound, baseShardSha256, basePresentationSha256 }))
}
export function descriptionRewrites(requests, progress) {
  return requests.filter((r) => r.rewriteTarget === 'description' && r.basePresentationSha256 === progress.checkpointPresentationSha256)
}
