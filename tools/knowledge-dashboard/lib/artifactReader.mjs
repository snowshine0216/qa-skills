import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { readConfinedBytes } from './pathPolicy.mjs'

const TEXT_EXTENSIONS = new Set(['.md', '.json', '.txt', '.html', '.csv', '.yaml', '.yml'])
const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`

const rootFor = ({ repoRoot, knowledgeRoot, sourceId }, artifact) => {
  if (artifact.kind?.startsWith('source-')) return join(knowledgeRoot, 'sources', sourceId)
  if (['live-article', 'staging-proposal'].includes(artifact.kind)) return knowledgeRoot
  return repoRoot
}

const loadIndex = async knowledgeRoot => {
  const body = await readFile(join(knowledgeRoot, 'inventory', 'artifacts.json'), 'utf8')
  const parsed = JSON.parse(body)
  if (!Array.isArray(parsed.artifacts)) throw new Error('Artifact index is invalid')
  return parsed
}

export function createArtifactReader(context) {
  const list = async () => (await loadIndex(context.knowledgeRoot)).artifacts
  const get = async artifactId => {
    const artifact = (await list()).find(item => item.artifact_id === artifactId)
    if (!artifact) throw new Error(`Unknown artifact "${artifactId}"`)
    return artifact
  }
  const preview = async artifactId => {
    const artifact = await get(artifactId)
    if (!artifact.path) return { ...artifact, digest: null, content: null, preview_kind: 'metadata' }
    const bytes = await readConfinedBytes(rootFor(context, artifact), artifact.path)
    const isText = TEXT_EXTENSIONS.has(extname(artifact.path).toLowerCase())
    return {
      ...artifact,
      digest: digest(bytes),
      content: isText ? bytes.toString('utf8') : null,
      bytes: bytes.length,
      preview_kind: isText ? 'text' : 'binary-metadata',
    }
  }
  const digestMap = async () => new Map(await Promise.all((await list()).map(async item => {
    try { return [item.artifact_id, (await preview(item.artifact_id)).digest] } catch { return [item.artifact_id, null] }
  })))
  return { list, get, preview, digestMap }
}
