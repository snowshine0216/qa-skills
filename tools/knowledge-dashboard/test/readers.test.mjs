import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createArtifactReader } from '../lib/artifactReader.mjs'
import { readRelease } from '../lib/releaseReader.mjs'
import { listEvalRuns, readEvalArtifact, readEvalCase } from '../lib/evalReader.mjs'
import {
  runOfflineSuite,
  writeEvaluationArtifacts,
} from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suiteRunner.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
const knowledgeRoot = resolve(repoRoot, 'knowledge')
const corpusRoot = resolve(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus')
let temporaryRoot
let evaluationRoot

describe('dashboard readers over the committed corpus', () => {
  beforeAll(async () => {
    temporaryRoot = await mkdtemp(resolve(tmpdir(), 'knowledge-dashboard-readers-'))
    evaluationRoot = resolve(temporaryRoot, 'evaluations')
    const result = await runOfflineSuite(corpusRoot, 'all')
    await writeEvaluationArtifacts(resolve(evaluationRoot, 'all-1'), result)
  })

  afterAll(async () => {
    await rm(temporaryRoot, { recursive: true, force: true })
  })

  it('accounts for the complete 26.08 release and document facets', async () => {
    const release = await readRelease({ knowledgeRoot, sourceId: 'cqt-feature-qa', release: '26.08' })
    expect(release.counts).toMatchObject({ discovered: 17, accounted: 17, indexed: 17, dispositioned: 17 })
    expect(release.pages).toHaveLength(17)
    expect(release.pages.some(page => page.facets.product_objects.includes('document'))).toBe(true)
  })

  it('reads source/release partitions without colliding qualified indexes', async () => {
    const root = resolve(temporaryRoot, 'partitioned')
    for (const release of ['26.07', '26.08']) {
      const partition = resolve(root, 'cqt-feature-qa', release)
      await mkdir(resolve(partition, 'sources', 'cqt-feature-qa'), { recursive: true })
      await mkdir(resolve(partition, 'inventory', 'releases'), { recursive: true })
      await mkdir(resolve(partition, 'inventory'), { recursive: true })
      await mkdir(resolve(partition, 'staging'), { recursive: true })
      await mkdir(resolve(partition, 'feedback'), { recursive: true })
      await writeFile(resolve(partition, 'feedback', 'events.jsonl'), '')
      await writeFile(resolve(partition, 'manifest.json'), JSON.stringify({ release, snapshot_id: `snapshot-${release}`, counts: { frozen_discovered: 1, terminally_accounted: 1, mirrored: 1 }, pages: [{ page_id: release, title: `BCIN-${release}`, attachments: [], attachment_status: { unresolved: 0, xmind: 0 }, classification: 'feature-qa-plan', knowledge_disposition: 'staged' }] }))
      await writeFile(resolve(partition, 'inventory', 'releases', `${release}.json`), JSON.stringify({ pages: [{ page_id: release, title: `BCIN-${release}`, attachment_status: { unresolved: 0, xmind: 0 } }] }))
      await writeFile(resolve(partition, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [{ artifact_id: `cqt-feature-qa:${release}:page:${release}`, page_id: release, kind: 'source-page' }] }))
      await writeFile(resolve(partition, 'inventory', 'lineage.json'), JSON.stringify({ edges: [] }))
    }
    const results = await Promise.all(['26.08', '26.07'].map(release => readRelease({ repoRoot, knowledgeRoot: root, sourceId: 'cqt-feature-qa', release, partitionRoot: resolve(root, 'cqt-feature-qa', release) })))
    expect(results.map(item => item.release)).toEqual(['26.08', '26.07'])
    expect(results.flatMap(item => item.pages).map(page => page.generated_artifacts[0].artifact_id)).toEqual(['cqt-feature-qa:26.08:page:26.08', 'cqt-feature-qa:26.07:page:26.07'])
  })

  it('does not fall back to legacy data for an incomplete partition', async () => {
    const root = resolve(temporaryRoot, 'partial')
    const partition = resolve(root, 'cqt-feature-qa', '26.07')
    await mkdir(resolve(partition, 'inventory', 'releases'), { recursive: true })
    await writeFile(resolve(partition, 'manifest.json'), JSON.stringify({ release: '26.07', pages: [], counts: {} }))
    await writeFile(resolve(partition, 'inventory', 'releases', '26.07.json'), JSON.stringify({ pages: [] }))
    await writeFile(resolve(partition, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [] }))
    await writeFile(resolve(partition, 'inventory', 'lineage.json'), JSON.stringify({ edges: [] }))
    await expect(readRelease({ repoRoot, knowledgeRoot: root, sourceId: 'cqt-feature-qa', release: '26.07', partitionRoot: partition })).rejects.toThrow(/partial|incomplete/i)
  })

  it('lists every indexed artifact and previews content by stable ID', async () => {
    const reader = createArtifactReader({ repoRoot, knowledgeRoot, sourceId: 'cqt-feature-qa' })
    const artifacts = await reader.list()
    expect(artifacts).toHaveLength(188)
    const page = artifacts.find(item => item.kind === 'source-page')
    const preview = await reader.preview(page.artifact_id)
    expect(preview).toMatchObject({ artifact_id: page.artifact_id, digest: expect.stringMatching(/^sha256:/) })
    expect(preview.content.length).toBeGreaterThan(40)
    const hierarchy = artifacts.find(item => item.artifact_id === 'golden:BCFR-4963:source-hierarchy.json')
    const hierarchyPreview = await reader.preview(hierarchy.artifact_id)
    expect(hierarchyPreview).toMatchObject({ preview_kind: 'text', truncated: false })
    expect(hierarchyPreview.content).toContain('Direct Data Access')
    const correctedHierarchy = artifacts.find(item => item.artifact_id === 'golden:BCDA-10101:source-hierarchy.json')
    const boundedPreview = await reader.preview(correctedHierarchy.artifact_id)
    expect(boundedPreview).toMatchObject({ truncated: false, total_bytes: 474203 })
    const reviewInput = await reader.readForReview(correctedHierarchy.artifact_id)
    expect(reviewInput).toMatchObject({ truncated: false, bytes: reviewInput.total_bytes })
    expect(JSON.parse(reviewInput.content).nodes).toHaveLength(365)
    expect(reviewInput.digest).toBe(boundedPreview.digest)
    await expect(reader.preview('../unknown')).rejects.toThrow(/unknown artifact/i)
  })

  it('aggregates provider partitions and previews them from their owning root', async () => {
    const partition = resolve(temporaryRoot, 'artifact-partition')
    await mkdir(resolve(partition, 'inventory'), { recursive: true })
    await writeFile(resolve(partition, 'partition.md'), 'partition artifact body')
    await writeFile(resolve(partition, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [{
      artifact_id: 'source-b:26.07:article:partition', kind: 'live-article', status: 'published',
      path: 'partition.md', title: 'Partition article', source_id: 'source-b', release: '26.07',
    }] }))
    const reader = createArtifactReader({
      repoRoot, knowledgeRoot, sourceId: 'cqt-feature-qa',
      partitionRootProvider: async () => [{ sourceId: 'source-b', release: '26.07', root: partition }],
    })
    const artifact = (await reader.inventory()).find(item => item.artifact_id === 'source-b:26.07:article:partition')
    expect(artifact).toBeDefined()
    expect(artifact).not.toHaveProperty('root')
    await expect(reader.inventoryPreview(artifact.artifact_id)).resolves.toMatchObject({ content: 'partition artifact body' })
    await expect(reader.referenceEntries()).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({ id: artifact.references[0].reference_id, root: partition, path: 'partition.md' }),
    ]))
  })

  it('keeps partition references unique when rows omit source and release fields', async () => {
    const partitions = ['26.07', '26.08'].map(release => resolve(temporaryRoot, `reference-${release}`))
    await Promise.all(partitions.map(async (partition, index) => {
      await mkdir(resolve(partition, 'inventory'), { recursive: true })
      await writeFile(resolve(partition, 'shared.md'), `partition ${index}`)
      await writeFile(resolve(partition, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [{
        artifact_id: `source-b:${['26.07', '26.08'][index]}:article:shared`, kind: 'live-article', status: 'published',
        path: 'shared.md', title: `Shared ${index}`,
      }] }))
    }))
    const reader = createArtifactReader({
      repoRoot, knowledgeRoot, sourceId: 'cqt-feature-qa',
      partitionRootProvider: async () => partitions.map((root, index) => ({ sourceId: 'source-b', release: ['26.07', '26.08'][index], root })),
    })
    const items = await reader.inventory()
    const partitionItems = items.filter(item => item.artifact_id.startsWith('source-b:'))
    const references = (await reader.referenceEntries()).filter(item => item.path === 'shared.md')
    expect(partitionItems.every(item => !Object.hasOwn(item, 'root'))).toBe(true)
    expect(references.map(item => item.id)).toHaveLength(2)
    expect(new Set(references.map(item => item.id)).size).toBe(2)
    expect(references.map(item => item.root)).toEqual(expect.arrayContaining(partitions))
  })

  it('previews the exact candidate publication for a staging proposal', async () => {
    const reader = createArtifactReader({ repoRoot, knowledgeRoot, sourceId: 'cqt-feature-qa' })
    const proposal = (await reader.inventory()).find(item => item.kind === 'staging-proposal')
    const preview = await reader.inventoryPreview(proposal.artifact_id)

    expect(preview.promotion_preview).toMatchObject({
      target_path: expect.stringMatching(/\.md$/),
      candidate_content: expect.any(String),
      candidate_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      body_source: expect.stringMatching(/^body-(path|preview)$/),
      body_source_path: expect.any(String),
      source_artifact_title: expect.any(String),
      source_artifact_id: expect.any(String),
      source_snapshot: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
    })
  })

  it('keeps source preview bounded while resolving candidate bytes from the complete proposal', async () => {
    const isolatedKnowledgeRoot = resolve(temporaryRoot, 'large-proposal-knowledge')
    await mkdir(resolve(isolatedKnowledgeRoot, 'inventory'), { recursive: true })
    await mkdir(resolve(isolatedKnowledgeRoot, 'staging'), { recursive: true })
    const body = `${'candidate body '.repeat(45_000)}tail\n`
    const proposal = {
      semantic_digest: `sha256:${'a'.repeat(64)}`, source_snapshot: `sha256:${'b'.repeat(64)}`,
      source: { artifact_id: 'source:large-proposal' },
      article: {
        title: 'Large proposal', type: 'domain', slug: 'large-proposal', compatibility_tags: [],
        available_at: '2026-08-05T00:00:00.000Z', facets: {}, body_path: null, body_preview: body,
      },
    }
    const artifact = {
      artifact_id: 'proposal:large', kind: 'staging-proposal', status: 'staged', path: 'staging/large.json',
    }
    await writeFile(resolve(isolatedKnowledgeRoot, artifact.path), JSON.stringify(proposal))
    await writeFile(resolve(isolatedKnowledgeRoot, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [artifact] }))

    const preview = await createArtifactReader({
      repoRoot, knowledgeRoot: isolatedKnowledgeRoot, sourceId: 'cqt-feature-qa',
    }).inventoryPreview(artifact.artifact_id)
    expect(preview).toMatchObject({ truncated: true, bytes: 512 * 1024 })
    expect(preview.promotion_preview.candidate_content).toContain(body)
  })

  it('makes each latest evaluation case and report reachable', async () => {
    const runs = await listEvalRuns({ evaluationRoot })
    const run = runs.find(item => item.suite === 'all')
    expect(run.case_count).toBe(33)
    expect(run.artifacts.map(item => item.kind)).toEqual(expect.arrayContaining(['json', 'markdown', 'html', 'digest']))
    for (const artifact of run.artifacts) {
      const preview = await readEvalArtifact({ evaluationRoot, runId: run.run_id, kind: artifact.kind })
      expect(preview.content.length).toBeGreaterThan(0)
      expect(preview.digest).toMatch(/^sha256:/)
    }
    const detail = await readEvalCase({ evaluationRoot, runId: run.run_id, caseId: 'P0-document-object' })
    expect(detail.case.passed).toBe(true)
    expect(detail.case.trace.rejected.length).toBeGreaterThan(0)
  })
})

describe('inventory preview for confluence-sync staging proposals', () => {
  let syncRoot

  beforeAll(async () => {
    syncRoot = await mkdtemp(resolve(tmpdir(), 'knowledge-dashboard-sync-mirror-'))
    const partitionRoot = resolve(syncRoot, 'staging', 'source-a', '26.08')
    const mirrorBody = 'FULL_MIRROR_BODY unique-sync-root-page-bytes-26.08\n'
    const proposalId = 'proposal:sync-mirror-body'
    const proposal = {
      semantic_digest: `sha256:${'c'.repeat(64)}`, source_snapshot: `sha256:${'d'.repeat(64)}`,
      source: { artifact_id: 'source:sync-mirror', title: 'Sync mirror page' },
      article: {
        title: 'Sync mirror proposal', type: 'domain', slug: 'sync-mirror-proposal', compatibility_tags: [],
        available_at: '2026-08-05T00:00:00.000Z', facets: {},
        body_path: '../../../mirror/source-a/26.08/pages/1/versions/1/page.md',
        body_preview: 'short stub preview',
      },
    }
    await mkdir(resolve(partitionRoot, 'inventory'), { recursive: true })
    await mkdir(resolve(partitionRoot, 'staging'), { recursive: true })
    await mkdir(resolve(syncRoot, 'mirror', 'source-a', '26.08', 'pages', '1', 'versions', '1'), { recursive: true })
    await writeFile(resolve(syncRoot, 'mirror', 'source-a', '26.08', 'pages', '1', 'versions', '1', 'page.md'), mirrorBody)
    await writeFile(resolve(partitionRoot, 'staging', 'sync-mirror-body.json'), JSON.stringify(proposal))
    await writeFile(resolve(partitionRoot, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [{
      artifact_id: proposalId, kind: 'staging-proposal', status: 'staged',
      path: 'staging/sync-mirror-body.json', title: 'Sync mirror proposal',
    }] }))
  })

  afterAll(async () => {
    await rm(syncRoot, { recursive: true, force: true })
  })

  it('resolves a partition proposal body_path that traverses to the sync-root mirror', async () => {
    const partitionRoot = resolve(syncRoot, 'staging', 'source-a', '26.08')
    const mirrorBody = 'FULL_MIRROR_BODY unique-sync-root-page-bytes-26.08\n'
    const proposalId = 'proposal:sync-mirror-body'
    const reader = createArtifactReader({
      repoRoot, knowledgeRoot, sourceId: 'source-a', syncRoot,
      partitionRootProvider: async () => [{ sourceId: 'source-a', release: '26.08', root: partitionRoot }],
    })

    await expect(reader.inventoryPreview(proposalId)).resolves.toMatchObject({
      promotion_preview: { candidate_content: expect.stringContaining(mirrorBody) },
    })
  })
})
