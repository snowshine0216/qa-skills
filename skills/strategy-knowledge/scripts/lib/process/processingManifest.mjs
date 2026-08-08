import { createHash, randomUUID } from 'node:crypto'
import { isAbsolute, relative, resolve } from 'node:path'

const hash = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const digest = value => hash(stable(value))
const confined = path => typeof path === 'string' && path && !isAbsolute(path) && !relative('.', resolve('.', path)).startsWith('..')
const inputSort = (left, right) => left.artifact_id.localeCompare(right.artifact_id)
  || left.artifact_digest.localeCompare(right.artifact_digest) || left.source_path.localeCompare(right.source_path)
const inputCore = manifest => ({ schema_version: manifest.schema_version, workflow_id: manifest.workflow_id, journal_digest: manifest.journal_digest, inputs: manifest.inputs })
const outputCore = manifest => ({ schema_version: manifest.schema_version, batch_key: manifest.batch_key, input_manifest_digest: manifest.input_manifest_digest, outputs: manifest.outputs })
const sourcePath = record => record.source_path ?? record.path

export const contentDigest = bytes => hash(bytes)
export const createRunId = () => randomUUID()

export const validateProcessingManifest = manifest => {
  if (manifest?.schema_version !== 1 || !manifest.workflow_id || !manifest.journal_digest || !Array.isArray(manifest.inputs)) throw new Error('processing manifest schema is invalid')
  const inputs = manifest.inputs.map(input => ({ artifact_id: input.artifact_id, artifact_digest: input.artifact_digest, source_path: sourcePath(input) }))
  if (inputs.some(input => !input.artifact_id || !input.artifact_digest || !confined(input.source_path))) throw new Error('processing manifest input is invalid')
  if (inputs.some((input, index) => index && inputSort(inputs[index - 1], input) >= 0)) throw new Error('processing manifest inputs are not sorted')
  const core = { ...inputCore(manifest), inputs }
  const expected = digest(core)
  if (manifest.batch_key !== expected || manifest.manifest_digest !== expected) throw new Error('processing manifest digest is invalid')
  return Object.freeze({ ...core, batch_key: expected, manifest_digest: expected })
}

export const createProcessingManifest = ({ reviewState, journalDigest, workflowId }) => {
  const inputs = (reviewState?.records ?? []).filter(record => record.projected_status === 'needs-process')
    .map(record => ({ artifact_id: record.artifact_id, artifact_digest: record.artifact_digest, source_path: sourcePath(record) })).sort(inputSort)
  const core = { schema_version: 1, workflow_id: workflowId, journal_digest: journalDigest, inputs }
  const value = { ...core, batch_key: digest(core), manifest_digest: digest(core) }
  return validateProcessingManifest(value)
}

export const verifyStagingInput = (input, bytes) => {
  if (contentDigest(bytes) !== input.artifact_digest) throw new Error(`staging digest changed for ${input.artifact_id}`)
  return input
}

export const validateProposedOutputManifest = (manifest, inputManifest) => {
  const input = validateProcessingManifest(inputManifest)
  if (manifest?.schema_version !== 1 || manifest.batch_key !== input.batch_key || manifest.input_manifest_digest !== input.manifest_digest || !Array.isArray(manifest.outputs)) throw new Error('proposed output manifest schema is invalid')
  const ids = new Set(input.inputs.map(item => item.artifact_id))
  const outputs = manifest.outputs.map(output => ({ path: output.path, digest: output.digest, content: output.content,
    expected_prior_digest: output.expected_prior_digest, source_artifact_ids: [...new Set(output.source_artifact_ids ?? [])].sort() }))
  if (outputs.some(output => !confined(output.path) || typeof output.content !== 'string' || output.digest !== contentDigest(output.content))) throw new Error('proposed output digest is invalid')
  if (outputs.some(output => output.expected_prior_digest === undefined || (output.expected_prior_digest !== null && !/^sha256:[a-f0-9]{64}$/.test(output.expected_prior_digest)))) throw new Error('proposed output requires an absent or exact prior output state')
  if (outputs.some(output => !output.source_artifact_ids.length || output.source_artifact_ids.some(id => !ids.has(id)))) throw new Error('output attribution is not in frozen inputs')
  if (new Set(outputs.map(output => output.path)).size !== outputs.length) throw new Error('output paths must be unique')
  const core = { ...outputCore(manifest), outputs }
  if (manifest.manifest_digest !== digest(core)) throw new Error('proposed output manifest digest is invalid')
  return Object.freeze({ ...core, manifest_digest: digest(core) })
}

export const createProposedOutputManifest = ({ inputManifest, outputs }) => {
  const input = validateProcessingManifest(inputManifest)
  const normalized = outputs.map(output => ({ ...output, digest: contentDigest(output.content), source_artifact_ids: [...new Set(output.source_artifact_ids ?? [])].sort() }))
    .sort((left, right) => left.path.localeCompare(right.path))
  const core = { schema_version: 1, batch_key: input.batch_key, input_manifest_digest: input.manifest_digest, outputs: normalized }
  return validateProposedOutputManifest({ ...core, manifest_digest: digest(core) }, input)
}
