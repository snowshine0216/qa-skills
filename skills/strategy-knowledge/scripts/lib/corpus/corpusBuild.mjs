import { existsSync } from 'node:fs'
import { mkdir, open, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { loadBackendComponentRegistry } from '../config/backendComponentRegistry.mjs'
import { buildCatalog } from '../catalog/catalogBuilder.mjs'
import { atomicWriteJson } from '../confluence-sync/writeCoordinator.mjs'
import { classifyPage } from './pageClassifier.mjs'
import { extractFacets } from './facetExtractor.mjs'
import { buildProposal } from './proposalBuilder.mjs'
import { compareProposal } from './deduplicate.mjs'
import { knowledgeDisposition } from './fusionPolicy.mjs'
import { buildArtifactIndex } from './artifactIndex.mjs'
import { buildLineageIndex } from './lineageIndex.mjs'
import { buildReleaseInventory, verifyReleaseInventory } from './releaseInventory.mjs'
import { validateFacets } from '../article-schema/facetRegistry.mjs'

const readText = async path => existsSync(path) ? readFile(path, 'utf8') : ''
const readJson = async path => existsSync(path) ? JSON.parse(await readFile(path, 'utf8')) : null

const ingestRecordsFor = async (mirrorRoot, page) => Promise.all((page.attachments ?? []).map(async attachment => {
  const record = await readJson(join(
    mirrorRoot, 'pages', String(page.page_id), 'attachments', String(attachment.attachment_id),
    'versions', String(attachment.attachment_version), 'ingest.json',
  ))
  return record ?? {
    artifact_id: attachment.artifact_id
      ?? `unmirrored:attachment:${attachment.attachment_id ?? 'unknown'}@v${attachment.attachment_version ?? 'unknown'}`,
    kind: 'other', status: 'failed', reason: attachment.error ?? 'ingest record missing',
    release_gate_impact: false,
  }
}))

const artifactKindsFor = (classification, records) => [
  'confluence-page',
  ...(classification.class === 'feature-qa-plan' ? ['qa-plan'] : []),
  ...(classification.class === 'feature-qa-summary' ? ['qa-summary'] : []),
  ...records.flatMap(record => record.kind === 'xmind'
    ? ['xmind', ...(record.status === 'converted' ? ['xmindmark'] : [])]
    : [record.kind === 'other' ? 'other-attachment' : record.kind]),
]

const pageContext = async ({ page, manifest, mirrorRoot, knowledgeRoot, entries, backendRegistry, now }) => {
  const body = page.body_path ? await readText(join(mirrorRoot, page.body_path)) : ''
  const ingestRecords = await ingestRecordsFor(mirrorRoot, page)
  const classification = classifyPage({ page, body, ingestRecords })
  const extracted = extractFacets({
    text: `${page.title}\n${body}`,
    sourceArtifactKinds: artifactKindsFor(classification, ingestRecords),
    backendRegistry,
  })
  const source = {
    artifact_id: `${manifest.source_id}:${manifest.release}:page:${page.page_id}@v${page.version}`,
    page_id: String(page.page_id), version: page.version, title: page.title,
    body_path: page.body_path ? relative(knowledgeRoot, join(mirrorRoot, page.body_path)) : null,
    body_sha256: page.body_sha256 ?? null,
  }
  const eligible = ['feature-qa-plan', 'feature-qa-summary', 'feature-supporting-material'].includes(classification.class)
  const validation = validateFacets(extracted.facets, backendRegistry)
  if (!validation.valid) throw new Error(`invalid proposed facets for page ${page.page_id}: ${validation.errors.join('; ')}`)
  const builtProposal = eligible ? buildProposal({
    source, snapshotId: manifest.snapshot_id, classification, facets: extracted.facets,
    body, availableAt: now, facetEvidence: extracted.evidence_spans,
    unmappedMentions: extracted.unmapped_mentions,
  }) : null
  const existing = builtProposal && await readJson(join(
    knowledgeRoot, 'staging', `${builtProposal.proposal_id.slice('proposal:'.length)}.json`,
  ))
  const proposal = builtProposal && existing?.proposal_digest === builtProposal.proposal_digest
    ? { ...builtProposal, article: { ...builtProposal.article, available_at: existing.article.available_at } }
    : builtProposal
  const disposition = proposal ? compareProposal(proposal, entries) : null
  const knowledge_disposition = knowledgeDisposition(classification, disposition ?? { kind: 'needs-review' })
  return {
    page, body, ingestRecords, classification, extracted, knowledge_disposition,
    proposal: proposal ? { ...proposal, disposition, knowledge_disposition } : null,
  }
}

const ensureFeedbackLog = async knowledgeRoot => {
  await mkdir(join(knowledgeRoot, 'feedback'), { recursive: true })
  const handle = await open(join(knowledgeRoot, 'feedback', 'events.jsonl'), 'a')
  await handle.close()
}

export async function buildReleaseCorpus({ mirrorRoot, knowledgeRoot, manifest, now = new Date().toISOString(), backendRegistry }) {
  const registry = backendRegistry ?? loadBackendComponentRegistry()
  const stagingRoot = join(knowledgeRoot, 'staging')
  const { catalog } = await buildCatalog(knowledgeRoot)
  const contexts = await Promise.all(manifest.pages.map(page => pageContext({
    page, manifest, mirrorRoot, knowledgeRoot, entries: catalog.entries, backendRegistry: registry, now,
  })))
  const proposals = contexts.map(context => context.proposal).filter(Boolean)
  await Promise.all(proposals.map(proposal => atomicWriteJson(
    join(stagingRoot, `${proposal.proposal_id.slice('proposal:'.length)}.json`), proposal,
  )))
  const artifactIndex = buildArtifactIndex({
    sourceId: `${manifest.source_id}:${manifest.release}`, snapshotId: manifest.snapshot_id, pageContexts: contexts,
    proposals, catalogEntries: catalog.entries,
  })
  const lineageIndex = buildLineageIndex({ snapshotId: manifest.snapshot_id, proposals, catalogEntries: catalog.entries })
  const inventory = buildReleaseInventory({ manifest, pageContexts: contexts })
  await Promise.all([
    atomicWriteJson(join(knowledgeRoot, 'inventory', 'artifacts.json'), artifactIndex),
    atomicWriteJson(join(knowledgeRoot, 'inventory', 'lineage.json'), lineageIndex),
    atomicWriteJson(join(knowledgeRoot, 'inventory', 'releases', `${manifest.release}.json`), inventory),
    ensureFeedbackLog(knowledgeRoot),
  ])
  const verification = verifyReleaseInventory(inventory)
  if (!verification.parity_valid) throw new Error(`release inventory parity failed: ${JSON.stringify(verification.counts)}`)
  return {
    inventory, artifactIndex, lineageIndex, proposals,
    summary: {
      ...verification.counts, proposals: proposals.length,
      parity_valid: verification.parity_valid, valid: verification.valid,
    },
  }
}
