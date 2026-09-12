import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { computeAnalytics } from '../analytics/compute.mjs'
import { buildMetricReconciliation } from '../analytics/reconciliation.mjs'
import { contentDerivedBundleVersion } from '../analytics/releaseBundle.mjs'
import { digestOf } from '../delivery/digest.mjs'
import { readAnalyticsSnapshot } from '../analytics/write.mjs'
import { churnFeaturesFromSidecar } from '../analytics/churnMajority.mjs'
import { readTrendsCustomerDefects, readTrendsCustomersByKeys } from '../analytics/cqtCohortRead.mjs'
import { buildReleaseCohort } from '../analytics/releaseCohort.mjs'
import { releaseCohortSidecar } from '../analytics/releaseCohortRead.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { writeManagerProjection } from '../projection/write.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { persistRefreshAnalytics } from '../refresh/analyticsWrite.mjs'
import { listRecords } from '../record/persist.mjs'
import { listIntroductionDrafts } from './draftSchema.mjs'
import { listLineage, writeLineage } from './lineage.mjs'
import { listIntroductionStamps, writeIntroductionStamp } from './stamps.mjs'

const featureRows = (sidecar) => (sidecar.features ?? []).map((row) => ({
  key: row.key, featureKey: row.key, summary: row.summary,
}))

const testDefects = (sidecar) => (sidecar.features ?? []).flatMap((row) =>
  (row.defectKeys ?? []).map((key) => ({ key, parentKey: row.key })),
)

async function republishBundle({ publishedRoot, release, lineage, introductions, features, input }) {
  const current = await readReleaseBundle(publishedRoot, release)
  if (current.availability !== 'full-inventory' || !current.version) return
  const analytics = await readAnalyticsSnapshot(publishedRoot)
  if (!Array.isArray(analytics.metrics)) throw new Error('accepted analytics snapshot is unavailable')
  const prEvidence = current.artifacts['pr-evidence.json'] ?? []
  const artifacts = {
    ...current.artifacts,
    'analytics.json': analytics,
    'features.json': features,
    'metric-reconciliation.json': buildMetricReconciliation({ release, metrics: analytics.metrics, prEvidence }),
  }
  const cohort = {
    ...current.cohort,
    attributionRevision: digestOf({ lineage, introductions }),
    sourceDigests: { ...(input.sourceDigests ?? {}) },
  }
  const version = contentDerivedBundleVersion({
    sources: { cohort },
    prs: current.artifacts['prs.json'],
    lineage,
    introductions,
    definitionFingerprint: current.cohort.definitionPolicy,
    calculatedArtifacts: { analytics, features },
  })
  await publishReleaseBundle({
    snapshotRoot: publishedRoot,
    release,
    version,
    availability: current.availability,
    cohort,
    artifacts,
  })
}

const lineageKeysForRelease = (lineage, release) => (lineage ?? [])
  .filter((row) => row.source?.release === release)
  .map((row) => row.key)

const mergeCustomers = (selected, lineage) => {
  const rows = new Map((selected ?? []).map((row) => [row.key, row]))
  for (const row of lineage ?? []) rows.set(row.key, row)
  return [...rows.values()].toSorted((left, right) => left.key.localeCompare(right.key))
}

async function rebuildSourceBundle({ publishedRoot, release, lineage }) {
  const current = await readReleaseBundle(publishedRoot, release)
  if (current.availability !== 'full-inventory' || !current.version) return
  const legacyPath = join(publishedRoot, 'cohorts', release, 'features.json')
  const sidecar = await readJson(legacyPath, current.artifacts['features.json'])
  const [introductions, customerDefects, lineageCustomers] = await Promise.all([
    listIntroductionStamps(publishedRoot, release),
    readTrendsCustomerDefects(join(publishedRoot, 'records'), release),
    readTrendsCustomersByKeys(join(publishedRoot, 'records'), lineageKeysForRelease(lineage, release)),
  ])
  const attributionCustomerDefects = mergeCustomers(customerDefects, lineageCustomers)
  const input = buildReleaseCohort({
    features: featureRows(sidecar),
    testDefects: testDefects(sidecar),
    customerDefects,
    attributionCustomerDefects,
    release,
    snapshotId: current.cohort.snapshotId,
    introductions,
    lineage,
  })
  const features = releaseCohortSidecar({
    release,
    features: featureRows(sidecar),
    testDefects: testDefects(sidecar),
    customerDefects,
    attributionCustomerDefects,
    introductions,
    lineage,
    input,
  })
  const analytics = computeAnalytics({
    ...input,
    churnFeatures: churnFeaturesFromSidecar(current.artifacts['prs.json']),
  })
  const cohort = {
    ...current.cohort,
    attributionRevision: digestOf({ lineage, introductions }),
    sourceDigests: { ...(input.sourceDigests ?? {}) },
  }
  const prEvidence = current.artifacts['pr-evidence.json'] ?? []
  const artifacts = {
    ...current.artifacts,
    'analytics.json': analytics,
    'features.json': features,
    'metric-reconciliation.json': buildMetricReconciliation({ release, metrics: analytics.metrics, prEvidence }),
  }
  const version = contentDerivedBundleVersion({
    sources: { cohort },
    prs: artifacts['prs.json'],
    lineage,
    introductions,
    definitionFingerprint: cohort.definitionPolicy,
    calculatedArtifacts: { analytics, features },
  })
  await writeJsonAtomic(legacyPath, features)
  await publishReleaseBundle({
    snapshotRoot: publishedRoot,
    release,
    version,
    availability: 'full-inventory',
    cohort,
    artifacts,
  })
}

export async function persistAcceptedIntroduction({
  outputRoot, publishedRoot, current, skillDir, release, stamp, sidecar, prs, verify, lineageMetadata,
}) {
  await writeIntroductionStamp(publishedRoot, stamp)
  if (stamp.source != null) await writeLineage(outputRoot, {
    key: stamp.key, source: stamp.source, ...lineageMetadata,
  })
  const [introductions, lineage] = await Promise.all([
    listIntroductionStamps(publishedRoot, release), listLineage(outputRoot),
  ])
  const customerDefects = await readTrendsCustomerDefects(join(publishedRoot, 'records'), release)
  const attributionCustomerDefects = mergeCustomers(
    customerDefects,
    await readTrendsCustomersByKeys(join(publishedRoot, 'records'), lineage.map((row) => row.key)),
  )
  const input = buildReleaseCohort({
    features: featureRows(sidecar),
    testDefects: testDefects(sidecar),
    customerDefects,
    attributionCustomerDefects,
    release,
    snapshotId: current?.snapshotId,
    introductions,
    lineage,
  })
  await persistRefreshAnalytics(publishedRoot, current?.snapshotId ?? null, {
    ...input, churnFeatures: churnFeaturesFromSidecar(prs),
  })
  const features = releaseCohortSidecar({
    release,
    features: featureRows(sidecar),
    testDefects: testDefects(sidecar),
    customerDefects,
    attributionCustomerDefects,
    introductions,
    lineage,
    input,
  })
  await writeJsonAtomic(join(publishedRoot, 'cohorts', release, 'features.json'), features)
  await republishBundle({ publishedRoot, release, lineage, introductions, features, input })
  if (stamp.source?.release && stamp.source.release !== release) {
    await rebuildSourceBundle({
      publishedRoot, release: stamp.source.release, lineage,
    })
  }
  await writeManagerProjection(publishedRoot, {
    skillDir,
    drafts: await listDrafts(outputRoot),
    introductionDrafts: await listIntroductionDrafts(outputRoot),
    pointer: current,
  })
  if (typeof verify === 'function') await verify()
  return { stamp, features }
}
