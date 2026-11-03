import { nativeCandidates } from '../quality/native.mjs'
import { assertCapturedInventory } from './inventory.mjs'
import { join } from 'node:path'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { qaPlansRead } from '../../sources/qa-plans-adapter.mjs'
import { readSource, verifiedBytes, sourcePath, sha256 } from '../source.mjs'
import { captureDirectory, captureSchema } from './capture.mjs'
import { featureDefinition } from './capability.mjs'
const verified = Symbol('native Feature execution projection')
export const featureExtension = projection => projection[verified] ?? null
export const featureProjectionSourceId = id => `feature-capture:${sha256(canonicalJson(['feature-candidate-projection/v1', id]))}`
export const featureRecordId = (namespace, key) => `feature-execution:${sha256(canonicalJson([namespace, key]))}`
const same = (a, b) => canonicalJson(a) === canonicalJson(b)
export async function projectFeatureCapture(data, descriptor, root) {
  const { schema, namespace, definition, inventory, id, contentHash, observedAt } = data
  const binding = { schema, namespace, definition, inventory }
  if (schema !== captureSchema || !same(definition, featureDefinition) || contentHash !== sha256(canonicalJson(binding)) || id !== sha256(canonicalJson({ ...binding, observedAt })) ||
    (descriptor.observedAt != null && descriptor.observedAt !== observedAt) || ![`feature-capture:${id}`, featureProjectionSourceId(id)].includes(descriptor.id) || descriptor.path !== `${captureDirectory(id)}/capture.json` ||
    typeof namespace !== 'string' || !namespace || !Array.isArray(inventory)) throw new Error('FEATURE_CAPTURE_INVALID')
  const directory = `${captureDirectory(id)}/native`
  const inputs = inventory.filter(entry => entry.kind === 'file').map(entry => ({ path: `${directory}/${entry.path}`, sha256: entry.sha256 }))
  for (const input of inputs) verifiedBytes(root, input)
  assertCapturedInventory(sourcePath(root, directory), inventory)
  const read = await qaPlansRead(sourcePath(root, directory), { requireSummary: true })({})
  assertCapturedInventory(sourcePath(root, directory), inventory)
  if (read.status !== 'complete') throw new Error('FEATURE_CAPTURE_UNREADABLE')
  const items = read.runs.map(run => {
    const reference = inputs.find(input => input.path === `${directory}/${run.sourcePath}`)
    if (!reference) throw new Error('FEATURE_MEMBER_UNBOUND')
    return { id: featureRecordId(namespace, run.key), key: run.key, kind: 'feature-execution', stream: 'feature-testing',
      eventTime: run.startedAt, observedAt, sourceRef: reference.path,
      featureExecution: { ...run, namespace, originalId: run.issueId,
        rawHeader: verifiedBytes(root, reference).toString('utf8').split(/^## /m)[0], sourceHash: reference.sha256 } }
  })
  const candidates = nativeCandidates({ root, directory, inventory, namespace, observedAt })
  const gaps = read.skipped.map(gap => ({ code: 'FEATURE_RUN_SKIPPED', key: [gap.feature, gap.name].filter(Boolean).join('/') || gap.sourcePath,
    sourcePath: gap.sourcePath, action: 'Inspect the retained native report and repair its Run/Summary or explicit lineage.' }))
  return { schema, sourceRef: descriptor.path, observedAt, items: [...items, ...candidates.items], inputs, gaps, window: null,
    [verified]: { schema, namespace, sourceId: featureProjectionSourceId(id), captureId: id, inventory, definition, observedAt,
      recordIds: [...items, ...candidates.items].map(item => item.id), candidateGaps: candidates.gaps, skipped: gaps } }
}
export async function readRetainedFeature(root, descriptor) {
  return projectFeatureCapture(readSource(root, descriptor), descriptor, root)
}
