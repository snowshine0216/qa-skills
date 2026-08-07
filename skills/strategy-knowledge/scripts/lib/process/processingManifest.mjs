import { createHash, randomUUID } from 'node:crypto'
import { isAbsolute, relative, resolve } from 'node:path'

const hash = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const digest = value => hash(stable(value))
const inside = path => typeof path === 'string' && path && !isAbsolute(path) && !relative('.', resolve('.', path)).startsWith('..')
const inputSort = (left, right) => left.artifact_id.localeCompare(right.artifact_id)
  || left.artifact_digest.localeCompare(right.artifact_digest) || left.path.localeCompare(right.path)

export const contentDigest = bytes => hash(bytes)
export const createRunId = () => randomUUID()

export const createProcessingManifest = ({ reviewState, journalDigest, workflowId }) => {
  if (!workflowId || !journalDigest) throw new Error('workflow ID and journal digest are required')
  const inputs = (reviewState?.records ?? []).filter(record => record.projected_status === 'needs-process')
    .map(record => ({ artifact_id: record.artifact_id, artifact_digest: record.artifact_digest, path: record.path }))
    .sort(inputSort)
  if (inputs.some(input => !input.artifact_id || !input.artifact_digest || !inside(input.path))) throw new Error('Needs process input is incomplete or escapes staging')
  const core = { schema_version: 1, workflow_id: workflowId, journal_digest: journalDigest, inputs }
  return Object.freeze({ ...core, batch_key: digest(core), manifest_digest: digest(core) })
}

export const verifyStagingInput = (input, bytes) => {
  if (contentDigest(bytes) !== input.artifact_digest) throw new Error(`staging digest changed for ${input.artifact_id}`)
  return input
}

export const createProposedOutputManifest = ({ inputManifest, outputs }) => {
  const ids = new Set(inputManifest.inputs.map(input => input.artifact_id))
  const normalized = outputs.map(output => {
    if (!inside(output.path)) throw new Error('output path escapes knowledge root')
    const source_artifact_ids = [...new Set(output.source_artifact_ids ?? [])].sort()
    if (!source_artifact_ids.length || source_artifact_ids.some(id => !ids.has(id))) throw new Error('output attribution is not in frozen inputs')
    if (typeof output.content !== 'string') throw new Error('output content is required')
    return { path: output.path, digest: contentDigest(output.content), content: output.content, source_artifact_ids }
  }).sort((left, right) => left.path.localeCompare(right.path))
  if (new Set(normalized.map(output => output.path)).size !== normalized.length) throw new Error('output paths must be unique')
  const core = { schema_version: 1, batch_key: inputManifest.batch_key, input_manifest_digest: inputManifest.manifest_digest, outputs: normalized }
  return Object.freeze({ ...core, manifest_digest: digest(core) })
}
