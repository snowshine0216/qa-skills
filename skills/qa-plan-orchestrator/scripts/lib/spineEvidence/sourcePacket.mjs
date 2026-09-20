import { canonicalJsonBytes, sha256 } from './spineCoverageReceipt.mjs'

export function buildSourceObligationPacket(featureId, candidates) {
  const sources = candidates.flatMap((row) => (
    (row.sources ?? []).map((source) => ({ ...source, source_family: row.source_family }))
  ))
  const obligations = candidates.flatMap((row) => row.obligations ?? [])
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: featureId, sources }
  return {
    manifest,
    ledger: {
      schema: 'qpo-spine-source-obligations/v1',
      feature_id: featureId,
      source_manifest_sha256: sha256(canonicalJsonBytes(manifest)),
      sources,
      obligations,
    },
  }
}
