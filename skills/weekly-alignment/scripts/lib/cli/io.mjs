import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { assertNoLinks, safeId } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { verifiedPendingManifest } from '../../../../../lib/q4-workflow/reporting/shared/pending-publication.mjs'
import { digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'

export async function readInput(path) {
  const bytes = await readFile(path, 'utf8')
  try { return JSON.parse(bytes) }
  catch { throw new Error('INVALID_INPUT_JSON') }
}
export function cliDependencies(options) {
  const store = createEvidenceStore(options.fixtureRoot ? { fixtureRoot: options.fixtureRoot } : {})
  const artifactRoot = options.fixtureRoot ? assertNoLinks(resolve(options.fixtureRoot, 'authoring')) :
    resolveAuthoritativeOutputPath(resolveMainRepoRoot(), 'q4-workflow-evidence', '2026-q4', 'runs', 'weekly-alignment')
  const evidenceRoot = options.fixtureRoot ?? resolveAuthoritativeOutputPath(resolveMainRepoRoot())
  return { store, artifactRoot, evidenceReader: createEvidenceReader({ root: evidenceRoot }) }
}
async function optionalArtifact(path) {
  try { return await readFile(assertNoLinks(path)) }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null }
}
export async function retainPendingManifest(result, artifactRoot) {
  if (result.snapshot?.phase !== 'awaiting-authoring') return result
  const root = assertNoLinks(join(artifactRoot, safeId(result.id), safeId(result.resultRevisionId ?? result.revisionId)))
  const bytes = await optionalArtifact(join(root, 'manifest.json'))
  if (bytes === null) return result
  const context = await optionalArtifact(join(root, 'projection.json'))
  return { ...result, manifest: verifiedPendingManifest(result.snapshot, result.digest, context, bytes, 'weekly') }
}
async function immutableWrite(path, content) {
  assertNoLinks(path)
  try {
    const existing = await readFile(path)
    if (!existing.equals(Buffer.from(content, 'utf8'))) throw new Error('ARTIFACT_CONFLICT')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    await writeFile(path, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  }
  return path
}
export async function publishArtifacts(result, artifactRoot) {
  if (!result.snapshot) return {}
  const root = assertNoLinks(join(artifactRoot, safeId(result.id), safeId(result.resultRevisionId ?? result.revisionId)))
  await mkdir(root, { recursive: true, mode: 0o700 })
  const context = await immutableWrite(join(root, 'projection.json'), JSON.stringify(result.snapshot, null, 2) + '\n')
  if (result.snapshot.phase === 'awaiting-authoring') {
    const manifest = await immutableWrite(join(root, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n')
    return { context, manifest }
  }
  const documents = result.snapshot.documents
  const weekly = await immutableWrite(join(root, 'weekly.md'), documents.weekly.markdown)
  const detail = await immutableWrite(join(root, 'detail.md'), documents.detail.markdown)
  return { context, weekly, detail }
}
export async function loadAuthoredFiles(authored, artifactRoot) {
  if (!authored) return authored
  const documents = await Promise.all(['weekly', 'detail'].map(async kind => {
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
