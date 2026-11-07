import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { publishAtomic, withStoreLock } from '../../../../../../lib/q4-workflow/evidence/atomic.mjs'
import { nativeInputs } from './inputs.mjs'
import { sha256, sourcePath, readSource } from '../source.mjs'
export const captureSchema = 'qa-progress-feature-capture/v1'
export const inventory = entries => entries.map(({ text, ...entry }) => entry)
export const captureDirectory = id => `output/qa-progress/dashboard/feature-execution/captures/${id}`
function publishCapture(root, entries, binding, clock, cache) {
  const contentHash = sha256(canonicalJson(binding))
  if (existsSync(cache)) {
    const previous = JSON.parse(readFileSync(cache, 'utf8'))
    if (previous.contentHash === contentHash) {
      const cached = readSource(root, previous.descriptor)
      const actual = { schema: cached.schema, namespace: cached.namespace, definition: cached.definition, inventory: cached.inventory }
      if (cached.contentHash !== contentHash || canonicalJson(actual) !== canonicalJson(binding)) throw new Error('FEATURE_CAPTURE_CONFLICT')
      return previous.descriptor
    }
  }
  const observedAt = clock(), id = sha256(canonicalJson({ ...binding, observedAt }))
  const directory = captureDirectory(id), path = `${directory}/capture.json`
  if (!existsSync(sourcePath(root, path))) {
    for (const entry of entries.filter(entry => entry.kind === 'file')) {
      const file = sourcePath(root, `${directory}/native/${entry.path}`)
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, entry.text, { flag: 'wx' })
    }
    for (const entry of entries.filter(entry => entry.kind === 'listing')) {
      const base = `${directory}/native/${entry.path}`
      mkdirSync(sourcePath(root, base), { recursive: true })
      for (const name of entry.names.filter(name => name.type === 'directory')) mkdirSync(sourcePath(root, `${base}/${name.name}`), { recursive: true })
    }
    mkdirSync(dirname(sourcePath(root, path)), { recursive: true })
    writeFileSync(sourcePath(root, path), canonicalJson({ ...binding, id, contentHash, observedAt }), { flag: 'wx' })
  }
  const descriptor = { id: `feature-capture:${id}`, path, type: 'feature-execution-capture', sha256: sha256(readFileSync(sourcePath(root, path))) }
  publishAtomic(cache, canonicalJson({ contentHash, descriptor }))
  return descriptor
}
export async function captureNative({ root, captured, clock, feature }) {
  const entries = nativeInputs(captured.descriptor.root, captured.descriptor.definition)
  await feature?.afterCapture?.()
  if (canonicalJson(entries) !== canonicalJson(nativeInputs(captured.descriptor.root, captured.descriptor.definition))) throw new Error('FEATURE_SOURCE_CHANGED')
  const binding = { schema: captureSchema, namespace: captured.descriptor.namespace,
    definition: captured.descriptor.definition, inventory: inventory(entries) }
  const home = sourcePath(root, 'output/qa-progress/dashboard/feature-execution')
  mkdirSync(home, { recursive: true })
  return withStoreLock(home, () => publishCapture(root, entries, binding, clock,
    sourcePath(root, `output/qa-progress/dashboard/feature-execution/last-${sha256(binding.namespace)}.json`)))
}
