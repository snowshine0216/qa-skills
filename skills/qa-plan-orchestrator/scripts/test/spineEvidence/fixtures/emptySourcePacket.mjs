import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const json = value => `${JSON.stringify(value, null, 2)}\n`
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

export function seedEmptySourcePacket(runDir, featureId) {
  const context = join(runDir, 'context')
  mkdirSync(context, { recursive: true })
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: featureId, sources: [] }
  const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: featureId,
    source_manifest_sha256: digest(json(manifest)), sources: [], obligations: [] }
  writeFileSync(join(context, 'spine_source_candidates_jira.json'), json({ sources: [], obligations: [] }))
  writeFileSync(join(context, 'spine_source_review.json'), json({ feature_id: featureId, status: 'accepted',
    source_manifest_sha256: ledger.source_manifest_sha256, obligations_sha256: digest(json(ledger)),
    source_dispositions: [], missing_families: [], findings: [] }))
  writeFileSync(join(context, 'spine_obligation_bindings.json'), json({ bindings: [] }))
}

// Simulate only the external reviewer response for these empty synthetic packets.
// The real CLI still validates the source packet, spine, bindings, and exact hashes.
export function resumeEmptySpineReview(invoke, featureId) {
  const first = invoke()
  const manifestPath = first.stdout?.match(/^SPAWN_MANIFEST:\s*(.+)$/m)?.[1]?.trim()
  if (!manifestPath) return first
  const request = JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0]
  const { agentName, args } = request.dispatch
  if (agentName !== 'qa-reviewer' || !args.task.includes('Independently review the source-to-spine bindings')) return first
  const digests = JSON.parse(args.task.match(/Bind these exact digests in the output: (\{[^\n]+\})\./)[1])
  writeFileSync(args.output_file, json({ feature_id: featureId, status: 'accepted', ...digests, findings: [] }))
  return invoke()
}
