import { assertSourceEnvelope } from '../intake-contract.mjs'
import { readSource, verifyInput, verifiedBytes } from '../source.mjs'
import { isLosslessTextIdentity } from '../record-identity.mjs'
import { assertItems, projectedSource } from '../index.mjs'
import { assertContainer, MAPPING_VERSION } from './contract.mjs'
import { normalizeScript } from './normalize.mjs'
function references(data) {
  const proofRefs = data.outcomes.flatMap(row => Array.isArray(row?.rerunEvidence?.runs) ?
    row.rerunEvidence.runs.flatMap(run => run?.evidence ? [run.evidence] : []) : [])
  if (data.inputs != null && !Array.isArray(data.inputs)) throw new Error('INVALID_SCRIPT_INPUTS')
  return [...(data.inputs ?? []), ...proofRefs].filter((ref, index, all) =>
    all.findIndex(other => other.path === ref.path && other.sha256 === ref.sha256) === index)
}
export function prepareScriptSource(root, descriptor) {
  assertSourceEnvelope(descriptor)
  if (!isLosslessTextIdentity(descriptor.id)) throw new Error('INVALID_SOURCE_ID')
  const data = readSource(root, descriptor)
  assertContainer(data)
  // Safety/integrity of every original reference precedes semantic member quarantine.
  const inputs = references(data)
  const documents = inputs.map(input => ({ ...input, data: verifyInput(root, input) }))
  for (const artifact of descriptor.downloads ?? []) {
    if (!artifact.path?.endsWith('.zip')) throw new Error('UNSUPPORTED_DOWNLOAD')
    verifiedBytes(root, artifact)
  }
  const result = normalizeScript(data, documents, descriptor)
  assertItems(result.items)
  const projection = { items: result.items, inputs, observedAt: data.observedAt ?? null,
    scriptEvidence: { schema: data.schema, mappingVersion: MAPPING_VERSION, original: data, documents,
      rejectedMembers: result.rejectedMembers }, gaps: [{ code: 'automatic-producer-unavailable', action: '#1119 automatic outcome capture is unavailable; supplied evidence covers only retained jobs.' }],
    coverage: [{ stream: 'script-fix', read: result.rejectedMembers.length ? 'partial' : 'complete', historicalCoverage: 'unknown', populationKey: 'supplied-jobs-only' }] }
  return { source: projectedSource(descriptor, projection), rejectedMembers: result.rejectedMembers,
    partial: result.rejectedMembers.length > 0 }
}
