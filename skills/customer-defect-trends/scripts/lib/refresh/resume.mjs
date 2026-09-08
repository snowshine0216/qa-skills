import { listRecords } from '../record/persist.mjs'
import { integrateAssessments } from './assess.mjs'
import { loadEvidenceSidecars } from './evidenceWrite.mjs'
import { clearPending, readCurrent, readPending, writeCurrent } from './pointer.mjs'
import { previousSnapshotRoot } from './previous.mjs'
import { writeManifest } from './stageWrite.mjs'
import {
  awaitingRefreshOutcome,
  completePublicationFields,
  completeRefreshOutcome,
} from './status.mjs'
import { snapshotDir } from './store.mjs'

export async function resumePendingRefresh(options) {
  const pending = await readPending(options.outputRoot)
  if (!pending?.snapshotId) throw new Error('no pending refresh to resume')
  if (options.resumeDigest != null && options.resumeDigest !== pending.digest) {
    throw new Error('stale resume digest')
  }
  const snapshotId = pending.snapshotId
  const staging = snapshotDir(options.outputRoot, snapshotId)
  const records = await listRecords(staging)
  const previous = await readCurrent(options.outputRoot)
  if (options.haltForAssessment) {
    return awaitingRefreshOutcome({ records, snapshotId, current: previous })
  }
  return completePendingAssessment({
    options, pending, snapshotId, staging, records, previous,
  })
}

async function completePendingAssessment({
  options, pending, snapshotId, staging, records, previous,
}) {
  const at = options.now()
  const previousRoot = previousSnapshotRoot(options.outputRoot, previous)
  const lookups = await loadEvidenceSidecars(
    staging,
    records.map((record) => record.key),
  )
  const assessed = await integrateAssessments({
    staging, records, lookups, snapshotId, previousRoot, options, at,
  })
  const publication = completePublicationFields({
    snapshotId,
    digest: pending.digest,
    reviewRevision: previous?.reviewRevision ?? 0,
    publishedAt: at,
  })
  await writeManifest(staging, publication)
  await writeCurrent(options.outputRoot, publication)
  await clearPending(options.outputRoot)
  return completeRefreshOutcome({
    records,
    snapshotId,
    current: await readCurrent(options.outputRoot),
    assessments: assessed.assessments,
    decisions: assessed.decisions,
  })
}
