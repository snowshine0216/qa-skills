import { assertContainer, assertRow, scriptId } from './contract.mjs'
import { qualifyProof } from './proof.mjs'
const flakyReasons = ['flaky', 'flaky-after-fix']
const knownReasons = ['fix-timed-out', 'flaky-after-fix', 'needs-product-fix', 'env-down', 'data-missing', 'owner-declined', 'flaky']
function normalizedRow(data, row, index, documents, descriptor) {
  assertRow(row)
  const flaky = row.class === 'flaky' || flakyReasons.includes(row.reason)
  const value = { outcome: row.outcome, class: flaky ? 'environment' : row.class, reason: row.reason ?? '', note: row.note ?? '' }
  const qualifications = [...(flaky && ['script', 'product'].includes(row.class) ? ['FLAKY_CLASS_CONFLICT'] : []),
    ...(row.reason && !knownReasons.includes(row.reason) ? ['UNKNOWN_REASON'] : [])]
  return { id: scriptId(data.job, data.build, row.tc), stream: 'script-fix', kind: 'job-outcome', key: row.tc,
    outcome: value.outcome, eventTime: row.at ?? null, observedAt: data.observedAt ?? null,
    sourceRef: descriptor.path, script: { job: data.job, build: data.build, tc: row.tc, specFile: row.specFile,
      raw: { ...row }, value, ordinal: index, synthetic: data.synthetic === true,
      defect: row.defectKey || (value.class === 'product' ? 'not-filed' : null), prRef: row.prRef ?? null,
      qualifications, proof: qualifyProof(data, row, documents) } }
}
export function normalizeScript(data, documents, descriptor) {
  assertContainer(data)
  const identities = data.outcomes.map(row => row && typeof row.tc === 'string' ? scriptId(data.job, data.build, row.tc) : null)
  const members = data.outcomes.map((row, index) => {
    try {
      if (identities[index] && identities.filter(id => id === identities[index]).length > 1) throw new Error('DUPLICATE_SCRIPT_ID')
      return { item: normalizedRow(data, row, index, documents, descriptor) }
    } catch (error) { return { rejection: { sourceId: descriptor.id, sourceSha256: descriptor.sha256,
      array: 'outcomes', index, code: /^[A-Z_]+$/.test(error.message) ? error.message : 'INVALID_SCRIPT_ROW',
      action: 'Inspect the immutable original and supply a corrected new source.' } } }
  })
  return { items: members.flatMap(member => member.item ? [member.item] : []),
    rejectedMembers: members.flatMap(member => member.rejection ? [member.rejection] : []) }
}
