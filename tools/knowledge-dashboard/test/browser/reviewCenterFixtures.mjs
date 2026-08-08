import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createKnowledgeOpsFixture } from './knowledgeOpsFixture.mjs'

export const REVIEW_CENTER_ACCEPTANCE_IDS = Object.freeze(Array.from({ length: 32 }, (_, index) => index + 1))
const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const productionToken = '2dad'.repeat(16)
const duplicateArtifact = Object.freeze({
  artifact_id: 'proposal:advanced-sort-duplicate', kind: 'staging-proposal', status: 'needs-review',
  title: 'A second semantic title with the same basename', path: 'staging/duplicate/advanced-sort.json', source: 'Repository',
})

const seedProductionLengthArtifact = async knowledgeRoot => {
  const inventoryPath = join(knowledgeRoot, 'inventory', 'artifacts.json')
  const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'))
  const artifact = Object.freeze({
    artifact_id: `proposal:${productionToken}`,
    kind: 'staging-proposal',
    status: 'needs-review',
    title: 'Production-length proposal identity for responsive governance evidence',
    path: `staging/${productionToken}.json`,
    source: 'Repository',
  })
  const proposal = {
    article: {
      body_path: 'staging/upload-recovery.md',
      slug: productionToken,
      status: 'staging',
      title: artifact.title,
      type: 'domain',
    },
    classification: { class: 'concise-domain-proposal', evidence: ['task-3-production-length'] },
    disposition: { kind: 'new', reason: 'review required before retrieval eligibility' },
    source: { artifact_id: 'source:task-3-production-length' },
  }
  await mkdir(join(knowledgeRoot, 'staging', 'duplicate'), { recursive: true })
  await Promise.all([
    writeFile(inventoryPath, `${JSON.stringify({ ...inventory, artifacts: [...inventory.artifacts, artifact, duplicateArtifact] }, null, 2)}\n`),
    writeFile(join(knowledgeRoot, artifact.path), `${JSON.stringify(proposal, null, 2)}\n`),
    writeFile(join(knowledgeRoot, duplicateArtifact.path), `${JSON.stringify({ ...proposal, article: { ...proposal.article, title: duplicateArtifact.title } }, null, 2)}\n`),
  ])
  return artifact
}

export const createReviewCenterFixture = async () => {
  const fixture = await createKnowledgeOpsFixture()
  const productionLengthArtifact = await seedProductionLengthArtifact(fixture.roots.knowledgeRoot)
  const draftPath = join(fixture.roots.knowledgeRoot, 'operational', 'session-timeout.md')
  const priorDraftBytes = await readFile(draftPath)
  const draftBytes = Buffer.from(`---\nstatus: draft\n---\n\n${priorDraftBytes.toString('utf8')}`, 'utf8')
  const immutableStagingFile = join(fixture.roots.knowledgeRoot, 'staging', 'upload-recovery.json')
  const immutableStagingBytes = await readFile(immutableStagingFile)
  await writeFile(draftPath, draftBytes)
  const staleReview = Object.freeze({
    artifactId: 'operational:session-timeout',
    digest: digest(priorDraftBytes),
    sourcePath: 'knowledge/operational/session-timeout.md',
  })
  const makeDraftStale = async () => {
    const current = await readFile(draftPath)
    if (digest(current) !== digest(draftBytes)) throw new Error('Review Center draft fixture is not at its seeded digest')
    const successor = Buffer.concat([current, Buffer.from('\nFixture stale successor.\n', 'utf8')])
    await writeFile(draftPath, successor)
    return digest(successor)
  }
  const assertImmutableStaging = async () => {
    const current = await readFile(immutableStagingFile)
    if (!current.equals(immutableStagingBytes)) throw new Error('Review Center immutable staging bytes changed')
  }
  const runProcessorPath = async processorRun => {
    const result = await processorRun()
    await assertImmutableStaging()
    return result
  }
  const resetReviewCenterState = async () => {
    await fixture.resetReviewState()
    await writeFile(draftPath, draftBytes)
  }
  return Object.freeze({
    ...fixture,
    statuses: Object.freeze(['Draft', 'Needs review', 'Needs process', 'Changes requested', 'Published', 'Processed', 'Rejected']),
    staleDigest: staleReview.digest,
    staleReview,
    immutableStagingPath: 'knowledge/staging/upload-recovery.json',
    immutableStagingBytes: Buffer.from(immutableStagingBytes),
    makeDraftStale,
    assertImmutableStaging,
    runProcessorPath,
    resetReviewCenterState,
    productionLengthArtifact,
    sameBasenameArtifacts: Object.freeze([
      Object.freeze({ artifact_id: 'proposal:advanced-sort', path: 'staging/advanced-sort.json' }),
      duplicateArtifact,
    ]),
    acceptanceIds: REVIEW_CENTER_ACCEPTANCE_IDS,
  })
}

const statusById = Object.freeze({
  'domain:session-filtering': 'draft',
  'proposal:upload-recovery': 'needs-review',
  'operational:sync-recovery': 'needs-process',
  'xf:error-dismiss': 'changes-requested',
  'golden:BCVE-6124': 'published',
  'domain:legacy-upload': 'processed',
  'domain:export-guard': 'rejected',
})

export const seedReviewCenterStatuses = async (fixture, artifacts) => {
  const records = artifacts.filter(artifact => fixture.statuses.includes({
    draft: 'Draft', 'needs-review': 'Needs review', 'needs-process': 'Needs process',
    'changes-requested': 'Changes requested', published: 'Published', processed: 'Processed', rejected: 'Rejected',
  }[statusById[artifact.artifact_id] ?? artifact.status])).map(artifact => ({
    artifact_id: artifact.artifact_id,
    artifact_digest: artifact.digest,
    source_path: artifact.path,
    base_status: artifact.status,
    projected_status: statusById[artifact.artifact_id] ?? artifact.status,
    latest_event_id: `stage-6-${artifact.artifact_id}`,
    latest_action: `review.${statusById[artifact.artifact_id] ?? artifact.status}`,
    comment: 'Deterministic Stage 6 review fixture',
    actor: 'stage-6-fixture',
    updated_at: '2026-08-07T00:00:00.000Z',
    evidence_refs: [],
  }))
  const staleRecord = {
    artifact_id: fixture.staleReview.artifactId,
    artifact_digest: fixture.staleReview.digest,
    source_path: fixture.staleReview.sourcePath,
    base_status: 'draft',
    projected_status: 'draft',
    latest_event_id: 'stage-6-stale-prior-digest',
    latest_action: 'review.stale',
    comment: 'Prior digest retained as stale review history.',
    actor: 'stage-6-fixture',
    updated_at: '2026-08-06T00:00:00.000Z',
    evidence_refs: [],
  }
  await mkdir(join(fixture.roots.stateRoot, 'review-state'), { recursive: true })
  const withStaleHistory = [...records, staleRecord]
  await writeFile(join(fixture.roots.stateRoot, 'review-state', 'current.json'), `${JSON.stringify({ schema_version: 1, records: withStaleHistory }, null, 2)}\n`)
  return withStaleHistory
}
