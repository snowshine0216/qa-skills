import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { assertNoLinks, safeId } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { verifiedPendingManifest } from '../../../../../lib/q4-workflow/reporting/shared/pending-publication.mjs'
import { digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
export { readInput } from '../../../../weekly-alignment/scripts/lib/cli/io.mjs'

export function cliDependencies(options) {
  const store = createEvidenceStore(options.fixtureRoot ? { fixtureRoot: options.fixtureRoot } : {})
  const artifactRoot = options.fixtureRoot ? assertNoLinks(resolve(options.fixtureRoot, 'authoring')) :
    resolveAuthoritativeOutputPath(resolveMainRepoRoot(), 'q4-workflow-evidence', '2026-q4', 'runs', 'monthly-scorecard')
  return { store, artifactRoot, evidenceReader: createEvidenceReader({ root: options.fixtureRoot ?? resolveAuthoritativeOutputPath(resolveMainRepoRoot()) }) }
}
const artifactDirectory = (result, artifactRoot) => assertNoLinks(join(artifactRoot, safeId(result.id),
  safeId(result.resultRevisionId ?? result.revisionId)))
async function optionalArtifact(path) {
  try { return await readFile(assertNoLinks(path)) }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null }
}
export async function retainPendingManifest(result, artifactRoot) {
  if (result.snapshot?.phase !== 'awaiting-authoring') return result
  const root = artifactDirectory(result, artifactRoot)
  const bytes = await optionalArtifact(join(root, 'manifest.json'))
  if (bytes === null) return result
  const context = await optionalArtifact(join(root, 'projection.json'))
  return { ...result, manifest: verifiedPendingManifest(result.snapshot, result.digest, context, bytes, 'monthly') }
}
async function immutableWrite(path, content) {
  assertNoLinks(path)
  try { if (!(await readFile(path)).equals(Buffer.from(content, 'utf8'))) throw new Error('ARTIFACT_CONFLICT') }
  catch (error) {
    if (error.code !== 'ENOENT') throw error
    await writeFile(path, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  }
  return path
}
export async function publishArtifacts(result, artifactRoot) {
  if (!result.snapshot) return {}
  const root = artifactDirectory(result, artifactRoot)
  await mkdir(root, { recursive: true, mode: 0o700 })
  const context = await immutableWrite(join(root, 'projection.json'), JSON.stringify(result.snapshot, null, 2) + '\n')
  if (result.snapshot.phase === 'awaiting-authoring') {
    return { context, manifest: await immutableWrite(join(root, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n') }
  }
  const documents = result.snapshot.documents
  return { context, monthly: await immutableWrite(join(root, 'monthly.md'), documents.monthly.markdown),
    detail: await immutableWrite(join(root, 'detail.md'), documents.detail.markdown) }
}
export async function loadAuthoredFiles(authored, artifactRoot) {
  const documents = await Promise.all(['monthly', 'detail'].map(async kind => {
    const document = authored[kind]
    if (!document?.path) return [kind, document]
    const root = resolve(artifactRoot), path = resolve(root, document.path), offset = relative(root, path)
    if (offset.startsWith('..') || isAbsolute(offset)) throw new Error('UNSAFE_AUTHORING_PATH')
    const bytes = await readFile(assertNoLinks(path))
    if (digestBytes(bytes) !== document.sha256) throw new Error('INVALID_DOCUMENT_DIGEST')
    return [kind, { ...document, markdown: bytes.toString('utf8') }]
  }))
  return { ...authored, ...Object.fromEntries(documents) }
}
