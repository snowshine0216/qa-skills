import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createKnowledgeOpsFixture } from './knowledgeOpsFixture.mjs'

export const REVIEW_CENTER_ACCEPTANCE_IDS = Object.freeze(Array.from({ length: 32 }, (_, index) => index + 1))

export const createReviewCenterFixture = async () => {
  const fixture = await createKnowledgeOpsFixture()
  const draftPath = join(fixture.roots.knowledgeRoot, 'operational', 'session-timeout.md')
  const draftBody = await readFile(draftPath, 'utf8')
  await writeFile(draftPath, `---\nstatus: draft\n---\n\n${draftBody}`)
  return Object.freeze({
    ...fixture,
    statuses: Object.freeze(['Draft', 'Needs review', 'Needs process', 'Changes requested', 'Published', 'Processed', 'Rejected']),
    staleDigest: 'sha256:stale-review-center-digest',
    immutableStagingPath: 'knowledge/staging/upload-recovery.json',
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
  const records = artifacts.map(artifact => ({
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
  await mkdir(join(fixture.roots.stateRoot, 'review-state'), { recursive: true })
  await writeFile(join(fixture.roots.stateRoot, 'review-state', 'current.json'), `${JSON.stringify({ schema_version: 1, records }, null, 2)}\n`)
  return records
}
