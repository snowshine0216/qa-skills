import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { checkpointPresentationSha256 } from '../test-plan/checkpointPresentation.mjs'

// Header review binds the global presentation identity; shards own its entries.
export function checkpointHeaderContext(presentation) {
  if (!presentation) return ''
  const { schema, format, generator_contract_version, coverage_manifest_content_hash, source_plan_sha256 } = presentation
  const descriptor = { schema, format, generator_contract_version, coverage_manifest_content_hash, source_plan_sha256,
    sha256: checkpointPresentationSha256(presentation) }
  return `## Frozen checkpoint presentation identity\n${canonicalLeanJson(descriptor)}\n\nPer-check actionability and semantic fidelity are reviewed in the owning shards.\n\n`
}
