import { access, readFile, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { normalizeInventory } from './knowledgeInventory.mjs'
import { readConfinedPreview } from './pathPolicy.mjs'
import { referenceId } from './referenceReader.mjs'
import { resolveCandidatePublication } from '../../../skills/strategy-knowledge/scripts/lib/corpus/proposalPublication.mjs'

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

export const goldenReferenceEntries = async ({ catalog, repoRoot, previewLimit = 512 * 1024 }) => {
  const { cases } = await catalog.list()
  const details = await Promise.all(cases.map(item => catalog.get(item.case_id)))
  return details.flatMap(detail => detail.components
    .filter(component => ['available', 'truncated'].includes(component.state))
    .map(component => {
      const path = join(detail.case.path, component.name)
      return Object.freeze({
        id: referenceId('golden', path), root: repoRoot, path,
        label: `golden/${detail.case.case_id}/${component.name}`,
        content_type: component.content_type, max_bytes: previewLimit,
      })
    }))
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
  const systemRecords = async () => (await Promise.all([
    ['system-inventory', 'artifacts.json inventory registry', 'inventory/artifacts.json'],
    ['system-sync-manifest', 'latest all-source sync manifest', 'runs/sync-all-a193/manifest.json'],
  ].map(async ([artifact_id, title, path]) => {
    try {
      const metadata = await stat(join(context.knowledgeRoot, path))
      await access(join(context.knowledgeRoot, path))
      return { artifact_id, title, path, kind: 'system-file', status: 'current', source: `knowledge/${path}`, updated_at: metadata.mtime.toISOString() }
    } catch { return null }
  }))).filter(Boolean)
  const inventory = async () => normalizeInventory([
    ...(await loadIndex(context.knowledgeRoot)).artifacts.filter(item => ['live-article', 'staging-proposal', 'golden-dataset'].includes(item.kind)),
    ...(await systemRecords()),
  ]).map(item => ({
    ...item,
    references: item.path ? [{
      reference_id: referenceId('knowledge', item.path),
      label: `knowledge/${item.path}`,
      media_type: TEXT_EXTENSIONS.has(extname(item.path).toLowerCase()) ? extname(item.path).toLowerCase() === '.json' ? 'application/json' : 'text/markdown' : 'application/octet-stream',
    }] : [],
  }))
  const referenceEntries = async () => (await inventory()).flatMap(item => item.references.map(reference => ({
    id: reference.reference_id,
    root: context.knowledgeRoot,
    path: item.path,
    label: reference.label,
    content_type: reference.media_type,
  })))
  const inventoryGet = async artifactId => {
    const artifact = (await inventory()).find(item => item.artifact_id === artifactId)
    if (!artifact) throw new Error(`Unknown artifact "${artifactId}"`)
    return artifact
  }
  const inventoryPreview = async artifactId => {
    const artifact = await inventoryGet(artifactId)
    const preview = await readConfinedPreview(context.knowledgeRoot, artifact.path)
    const isText = TEXT_EXTENSIONS.has(extname(artifact.path).toLowerCase())
    const content = isText ? preview.bytes.toString('utf8') : null
    let promotionPreview = null
    if (artifact.kind === 'staging-proposal') {
      const proposalPreview = preview.truncated
        ? await readConfinedPreview(context.knowledgeRoot, artifact.path, { maxBytes: REVIEW_MAX_BYTES })
        : preview
      if (proposalPreview.truncated) throw new Error(`Staging proposal exceeds the ${REVIEW_MAX_BYTES} bytes limit`)
      const proposal = JSON.parse(proposalPreview.bytes.toString('utf8'))
      const resolved = await resolveCandidatePublication({
        knowledgeRoot: context.knowledgeRoot, proposal,
      })
      promotionPreview = Object.freeze({
        ...resolved,
        source_artifact_title: proposal.source?.title ?? null,
        source_artifact_id: proposal.source?.artifact_id ?? null,
        source_snapshot: proposal.source_snapshot ?? artifact.source_snapshot ?? null,
      })
    }
    return {
      ...artifact, content, bytes: preview.bytes.length, total_bytes: preview.totalBytes,
      truncated: preview.truncated, digest: preview.digest,
      preview_kind: isText ? 'text' : 'binary-metadata',
      ...(promotionPreview ? { promotion_preview: promotionPreview } : {}),
    }
  }
  return { list, get, preview, readForReview, digestMap, inventory, inventoryGet, inventoryPreview, referenceEntries }
}
