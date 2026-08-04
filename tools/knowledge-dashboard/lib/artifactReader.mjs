import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { readConfinedPreview } from './pathPolicy.mjs'

const TEXT_EXTENSIONS = new Set(['.md', '.json', '.txt', '.html', '.csv', '.yaml', '.yml'])
const REVIEW_MAX_BYTES = 16 * 1024 * 1024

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

const goldenComponents = [
  'case.json', 'source-manifest.json', 'source-hierarchy.json', 'coverage-obligations.json',
  'reference-plan.md', 'glossary-expansions.json', 'adjudication.json',
]

export const loadPilotArtifacts = async repoRoot => {
  const base = join(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus')
  const manifest = JSON.parse(await readFile(join(base, 'cases', 'golden-plans.json'), 'utf8'))
  if (manifest.schema_version !== 2) return []
  return (await Promise.all(manifest.cases.map(async record => {
    const source = JSON.parse(await readFile(join(repoRoot, record.path, 'source-manifest.json'), 'utf8'))
    return goldenComponents.map(component => ({
      artifact_id: `golden:${record.case_id}:${component}`, kind: 'golden-component', component,
      status: record.status, case_id: record.case_id, page_id: source.page_id,
      path: join(record.path, component), source_snapshot: manifest.source_snapshot_id,
      glossary_snapshot: manifest.glossary_snapshot_digest,
    }))
  }))).flat().sort((left, right) => left.artifact_id.localeCompare(right.artifact_id))
}

export function createArtifactReader(context) {
  const list = async () => [
    ...(await loadIndex(context.knowledgeRoot)).artifacts,
    ...(await loadPilotArtifacts(context.repoRoot)),
  ].sort((left, right) => left.artifact_id.localeCompare(right.artifact_id))
  const get = async artifactId => {
    const artifact = (await list()).find(item => item.artifact_id === artifactId)
    if (!artifact) throw new Error(`Unknown artifact "${artifactId}"`)
    return artifact
  }
  const readArtifact = async (artifactId, options) => {
    const artifact = await get(artifactId)
    if (!artifact.path) return { ...artifact, digest: null, content: null, preview_kind: 'metadata' }
    const preview = await readConfinedPreview(rootFor(context, artifact), artifact.path, options)
    const bytes = preview.bytes
    const isText = TEXT_EXTENSIONS.has(extname(artifact.path).toLowerCase())
    return {
      ...artifact,
      digest: preview.digest,
      content: isText ? bytes.toString('utf8') : null,
      bytes: bytes.length,
      total_bytes: preview.totalBytes,
      truncated: preview.truncated,
      preview_kind: isText ? 'text' : 'binary-metadata',
    }
  }
  const preview = artifactId => readArtifact(artifactId)
  const readForReview = async artifactId => {
    const result = await readArtifact(artifactId, { maxBytes: REVIEW_MAX_BYTES })
    if (result.truncated) throw new Error(`Review artifact exceeds the ${REVIEW_MAX_BYTES} bytes limit`)
    return result
  }
  const digestMap = async () => new Map(await Promise.all((await list()).map(async item => {
    try { return [item.artifact_id, (await preview(item.artifact_id)).digest] } catch { return [item.artifact_id, null] }
  })))
  return { list, get, preview, readForReview, digestMap }
}
