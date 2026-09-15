import { writeAssessmentSpawnManifest } from '../classification/spawn.mjs'
import { listLineage } from '../introduction/lineage.mjs'
import { acquireSources } from '../source/refresh.mjs'
import { integrateAssessments } from './assess.mjs'
import { snapshotDigest } from './digest.mjs'
import { writeEvidenceSidecars } from './evidenceWrite.mjs'
import { collectOptionalReceipts } from './optional.mjs'
import { clearPending, readCurrent, writeCurrent, writePending } from './pointer.mjs'
import { previousSnapshotRoot, reconcileAgainstPrevious } from './previous.mjs'
import {
  copyInactiveHistory,
  createStagingDir,
  writeActiveRecords,
  writeActiveTiming,
  writeLiveSurfaces,
  writeManifest,
  writePopulation,
  writeReceipts,
} from './stageWrite.mjs'
import { persistRefreshAnalytics } from './analyticsWrite.mjs'
import {
  awaitingRefreshOutcome,
  completePublicationFields,
  completeRefreshOutcome,
} from './status.mjs'
import { createSnapshotId, snapshotDir } from './store.mjs'

export async function startSnapshotRefresh(options) {
  const at = options.now()
  const previous = await readCurrent(options.outputRoot)
  const previousRoot = previousSnapshotRoot(options.outputRoot, previous)
  const snapshotId = createSnapshotId(at)
  const staging = snapshotDir(options.outputRoot, snapshotId)
  await createStagingDir(staging)
  const acquired = await acquireSources({
    adapter: options.adapter,
    config: options.config,
    jiraConfig: options.jiraConfig,
  })
  const staged = await writeStagedSnapshot({
    options, at, previousRoot, snapshotId, staging, acquired,
  })
  if (options.dispatchAssessment) {
    await writeAssessmentSpawnManifest({
      outputRoot: options.outputRoot,
      snapshotId,
      keys: staged.records.map((record) => record.key),
      lookups: staged.lookups,
    })
  }
  if (options.haltForAssessment) {
    await writePending(options.outputRoot, { snapshotId, digest: staged.digest })
    return awaitingRefreshOutcome({ records: staged.records, snapshotId, current: previous })
  }
  return publishAssessedSnapshot({
    options, at, previous, previousRoot, snapshotId, staging, staged,
  })
}

async function publishAssessedSnapshot({
  options, at, previous, previousRoot, snapshotId, staging, staged,
}) {
  const assessed = await integrateAssessments({
    staging,
    records: staged.records,
    lookups: staged.lookups,
    snapshotId,
    previousRoot,
    options,
    at,
  })
  const publication = completePublicationFields({
    snapshotId,
    digest: staged.digest,
    reviewRevision: previous?.reviewRevision ?? 0,
    publishedAt: at,
  })
  await writeManifest(staging, publication)
  await writeCurrent(options.outputRoot, publication)
  await clearPending(options.outputRoot)
  return completeRefreshOutcome({
    records: staged.records,
    snapshotId,
    current: await readCurrent(options.outputRoot),
    assessments: assessed.assessments,
    decisions: assessed.decisions,
  })
}

async function writeStagedSnapshot({ options, at, previousRoot, snapshotId, staging, acquired }) {
  const membership = await reconcileAgainstPrevious(
    previousRoot,
    acquired.issues.map((issue) => issue.key),
  )
  const records = await persistCensus({
    staging, acquired, previousRoot, membership, options, at, snapshotId,
  })
  const lookups = await writeEvidenceSidecars({
    staging,
    records,
    issues: acquired.issues,
    cutoffAt: at,
    snapshotId,
    lookupEvidence: options.lookupEvidence,
    evidenceDeps: options.evidenceDeps,
    comments: acquired.comments,
    lineageRows: options.lineageRows ?? await listLineage(options.outputRoot),
    decisions: options.decisions ?? {},
    sourceRefsByKey: options.evidenceSourceRefs ?? {},
    budget: options.evidenceBudget,
  })
  const digest = snapshotDigest({
    activeKeys: membership.activeKeys,
    searchReceipt: acquired.searchReceipt,
  })
  const refreshStatus = options.haltForAssessment ? 'awaiting_assessment' : 'published'
  await writePopulation(staging, { snapshotId, ...membership })
  await writeManifest(staging, { snapshotId, digest, refreshStatus })
  return { records, digest, refreshStatus, lookups }
}

async function persistCensus({ staging, acquired, previousRoot, membership, options, at, snapshotId }) {
  const changelogs = acquired.changelogs.changelogs
  const records = await writeActiveRecords({
    staging,
    issues: acquired.issues,
    changelogs,
    config: options.config,
    previousRoot,
  })
  await copyInactiveHistory({ staging, inactive: membership.inactive, previousRoot })
  await writeActiveTiming({ staging, issues: acquired.issues, changelogs, snapshotAt: at })
  await writeReceipts(
    staging,
    acquired.searchReceipt,
    await collectOptionalReceipts({ optionalSources: options.optionalSources, previousRoot }),
  )
  await writeLiveSurfaces(staging, acquired.issues, options.config)
  await persistRefreshAnalytics(staging, snapshotId, options.analyticsInput)
  await options.writeProjection(staging)
  await options.writeExport(staging)
  return records
}
