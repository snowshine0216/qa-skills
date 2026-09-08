import { access, readFile, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { normalizeInventory } from './knowledgeInventory.mjs'
import { readConfinedPreview } from './pathPolicy.mjs'
import { referenceId } from './referenceReader.mjs'
import { resolveCandidatePublication } from '../../../skills/strategy-knowledge/scripts/lib/corpus/proposalPublication.mjs'
import { rewriteProposalBodyPath } from './rewriteProposalBodyPath.mjs'

const TEXT_EXTENSIONS = new Set(['.md', '.json', '.txt', '.html', '.csv', '.yaml', '.yml'])
const REVIEW_MAX_BYTES = 16 * 1024 * 1024

const rootFor = ({ repoRoot, knowledgeRoot, sourceId }, artifact) => {
  if (artifact.kind === 'system-file') return knowledgeRoot
  if (artifact.kind?.startsWith('source-')) return join(knowledgeRoot, 'sources', sourceId)
  if (['live-article', 'staging-proposal'].includes(artifact.kind)) return knowledgeRoot
  return repoRoot
}

const publicArtifact = record => ({ ...record.artifact })
const withResolvedFilePath = (artifact, path) => Object.defineProperty(artifact, 'file_path', {
  value: path,
  enumerable: false,
})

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
        content_type: component.media_type, max_bytes: previewLimit,
      })
    }))
}

export function createArtifactReader(context) {
  const partitionRecords = async () => Promise.all((await context.partitionRootProvider?.() ?? []).map(async partition => ({
    sourceId: partition.sourceId,
    release: partition.release,
    root: partition.root,
    artifacts: (await loadIndex(partition.root)).artifacts,
  })))
  const records = async () => {
    const [legacy, partitions, pilot] = await Promise.all([
      loadIndex(context.knowledgeRoot), partitionRecords(), loadPilotArtifacts(context.repoRoot),
    ])
    const candidates = [
      ...legacy.artifacts.map(artifact => ({ artifact, root: null })),
      ...partitions.flatMap(partition => partition.artifacts.map(artifact => ({
        artifact, root: partition.root, sourceId: partition.sourceId, release: partition.release,
      }))),
      ...pilot.map(artifact => ({ artifact, root: context.repoRoot })),
    ].sort((left, right) => left.artifact.artifact_id.localeCompare(right.artifact.artifact_id) || String(left.root).localeCompare(String(right.root)))
    return [...new Map(candidates.map(record => [record.artifact.artifact_id, record])).values()]
  }
  const list = async () => (await records()).map(publicArtifact)
  const get = async artifactId => {
    const record = (await records()).find(item => item.artifact.artifact_id === artifactId)
    if (!record) throw new Error(`Unknown artifact "${artifactId}"`)
    return publicArtifact(record)
  }
  const getRecord = async artifactId => {
    const record = (await records()).find(item => item.artifact.artifact_id === artifactId)
    if (record) return record
    const system = (await systemRecords()).find(item => item.artifact_id === artifactId)
    if (system) return { artifact: system, root: null }
    throw new Error(`Unknown artifact "${artifactId}"`)
  }
  const readArtifact = async (artifactId, options) => {
    const record = await getRecord(artifactId)
    const artifact = publicArtifact(record)
    if (!artifact.path) return { ...artifact, digest: null, content: null, preview_kind: 'metadata' }
    const preview = await readConfinedPreview(record.root ?? rootFor(context, artifact), artifact.path, options)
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
  const inventory = async () => {
    const all = await records()
    const selected = all.filter(record => ['live-article', 'staging-proposal', 'golden-dataset'].includes(record.artifact.kind))
    const sourceRecords = new Map(selected.map(record => [record.artifact.artifact_id, record]))
    return normalizeInventory([...selected.map(publicArtifact), ...(await systemRecords())]).map(item => {
      const owner = sourceRecords.get(item.artifact_id)
      const identity = owner?.root
        ? `${owner.sourceId ?? owner.root}:${owner.release ?? ''}:${item.artifact_id}:${item.path}`
        : item.path
      return {
        ...item,
        references: item.path ? [{
          reference_id: referenceId('knowledge', identity),
          label: `knowledge/${item.path}`,
          media_type: TEXT_EXTENSIONS.has(extname(item.path).toLowerCase()) ? extname(item.path).toLowerCase() === '.json' ? 'application/json' : 'text/markdown' : 'application/octet-stream',
        }] : [],
      }
    })
  }
  const referenceEntries = async () => {
    const [items, all] = await Promise.all([inventory(), records()])
    const roots = new Map(all.map(record => [record.artifact.artifact_id, record.root]))
    return items.flatMap(item => item.references.map(reference => ({
      id: reference.reference_id,
      root: roots.get(item.artifact_id) ?? context.knowledgeRoot,
    path: item.path,
    label: reference.label,
    content_type: reference.media_type,
    })))
  }
  const inventoryGet = async artifactId => {
    const artifact = (await inventory()).find(item => item.artifact_id === artifactId)
    if (!artifact) throw new Error(`Unknown artifact "${artifactId}"`)
    return artifact
  }
  const inventoryPreview = async artifactId => {
    const artifact = await inventoryGet(artifactId)
    const record = await getRecord(artifactId)
    const root = record.root ?? context.knowledgeRoot
    const preview = await readConfinedPreview(root, artifact.path)
    const isText = TEXT_EXTENSIONS.has(extname(artifact.path).toLowerCase())
    const content = isText ? preview.bytes.toString('utf8') : null
    let promotionPreview = null
    if (artifact.kind === 'staging-proposal') {
      const proposalPreview = preview.truncated
        ? await readConfinedPreview(root, artifact.path, { maxBytes: REVIEW_MAX_BYTES })
        : preview
      if (proposalPreview.truncated) throw new Error(`Staging proposal exceeds the ${REVIEW_MAX_BYTES} bytes limit`)
      const proposal = JSON.parse(proposalPreview.bytes.toString('utf8'))
      const resolved = await resolveCandidatePublication({
        knowledgeRoot: root, proposal: await rewriteProposalBodyPath({ proposal, knowledgeRoot: root, syncRoot: context.syncRoot }),
      })
      promotionPreview = Object.freeze({
        ...resolved,
        source_artifact_title: proposal.source?.title ?? null,
        source_artifact_id: proposal.source?.artifact_id ?? null,
        source_snapshot: proposal.source_snapshot ?? artifact.source_snapshot ?? null,
      })
    }
    return withResolvedFilePath({
      ...artifact, content, bytes: preview.bytes.length, total_bytes: preview.totalBytes,
      truncated: preview.truncated, digest: preview.digest,
      preview_kind: isText ? 'text' : 'binary-metadata',
      ...(promotionPreview ? { promotion_preview: promotionPreview } : {}),
    }, join(root, artifact.path))
  }
  return { list, get, preview, readForReview, digestMap, inventory, inventoryGet, inventoryPreview, referenceEntries }
}
