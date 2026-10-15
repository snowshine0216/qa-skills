import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { assertNoLinks, safeId } from '../../evidence/safety.mjs'
import { digestBytes } from '../../evidence/codec.mjs'
import { verifiedPendingManifest } from './pending-publication.mjs'

const artifactDirectory = (result, root) => assertNoLinks(join(root, safeId(result.id),
  safeId(result.resultRevisionId ?? result.revisionId)))

async function optionalArtifact(path) {
  try { return await readFile(assertNoLinks(path)) }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null }
}
async function immutableWrite(path, content) {
  assertNoLinks(path)
  try {
    if (!(await readFile(path)).equals(Buffer.from(content, 'utf8'))) throw new Error('ARTIFACT_CONFLICT')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    await writeFile(path, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  }
  return path
}
export async function retainPendingArtifacts(result, artifactRoot, selector) {
  if (result.snapshot?.phase !== 'awaiting-authoring') return result
  const root = artifactDirectory(result, artifactRoot)
  const bytes = await optionalArtifact(join(root, 'manifest.json'))
  if (bytes === null) return result
  const context = await optionalArtifact(join(root, 'projection.json'))
  return { ...result, manifest: verifiedPendingManifest(result.snapshot, result.digest, context, bytes, selector) }
}
export async function publishReportArtifacts(result, artifactRoot, main) {
  if (!result.snapshot) return {}
  const root = artifactDirectory(result, artifactRoot)
  await mkdir(root, { recursive: true, mode: 0o700 })
  const context = await immutableWrite(join(root, 'projection.json'), JSON.stringify(result.snapshot, null, 2) + '\n')
  if (result.snapshot.phase === 'awaiting-authoring') {
    return { context, manifest: await immutableWrite(join(root, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n') }
  }
  const documents = result.snapshot.documents
  return { context, [main]: await immutableWrite(join(root, main + '.md'), documents[main].markdown),
    detail: await immutableWrite(join(root, 'detail.md'), documents.detail.markdown) }
}
export async function loadReportAuthoredFiles(authored, artifactRoot, main) {
  const documents = await Promise.all([main, 'detail'].map(async kind => {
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
