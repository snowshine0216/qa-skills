import { readFileSync } from 'node:fs'
import { isAbsolute, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig } from '../../../../../lib/jira/client.mjs'
import { digestOf } from '../delivery/digest.mjs'
import {
  createFixtureGithubAdapter,
  createLiveGithubAdapter,
} from '../analytics/githubAdapter.mjs'
import { harvestReleaseDiffs } from '../analytics/prDiffs.mjs'
import { fetchReleaseStoriesWithReceipt, harvestReleasePrs } from '../analytics/prHarvest.mjs'
import {
  buildReleaseCohortFromSources,
  loadReleaseCohortConfig,
} from '../analytics/releaseCohortRead.mjs'
import { releaseCohortId } from '../analytics/releaseCohort.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { listIntroductionDrafts } from '../introduction/draftSchema.mjs'
import { listLineage } from '../introduction/lineage.mjs'
import { listIntroductionStamps } from '../introduction/stamps.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { loadRegistries, writeManagerProjection } from '../projection/write.mjs'
import { publishReleaseBundle } from '../refresh/releaseBundle.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { withRefreshLock } from '../refresh/lock.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { loadFixtureAdapter } from '../source/fixture.mjs'
import { createLiveAdapter } from '../source/search.mjs'
import { resolveTrendsOutputRoot } from './outputRoot.mjs'
import { buildReleaseBundleCandidate } from './ingestBundle.mjs'

export { bundleAvailability } from './ingestBundle.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const resolvePath = (value) => (value && !isAbsolute(value) ? resolve(value) : value)

async function harvestCohortDiffs({ adapter, github, sources, jiraConfig, config, release, retrievedAt }) {
  const featureKeys = sources.features.map((row) => row.featureKey ?? row.key)
  const storyResult = await fetchReleaseStoriesWithReceipt({ adapter, featureKeys, jiraConfig })
  const discovered = await harvestReleasePrs({
    adapter,
    github,
    features: sources.features,
    stories: storyResult.rows,
    jiraConfig,
    config,
    release,
  })
  const prs = await harvestReleaseDiffs({ github, sidecar: discovered, retrievedAt })
  return {
    ...prs,
    acquisition: {
      ...prs.acquisition,
      receipts: [...(sources.acquisition?.receipts ?? []), storyResult.receipt, ...(prs.acquisition?.receipts ?? [])],
    },
  }
}

const ingestRevision = ({ current, lineage, introductions }) => digestOf({
  current,
  lineage,
  introductions,
})

const failedAcquisition = (error) => error?.acquisitionReceipt ?? {
  source: 'release-cohort-acquisition', query: 'unknown', pageCount: 0, itemCount: 0, status: 'failed',
}

const failedCandidate = ({ snapshotId, release, error }) => {
  const receipt = failedAcquisition(error)
  const acquisition = { status: 'failed', failures: [{ source: receipt.source, key: receipt.query, reason: error?.name ?? 'acquisition-failed' }], receipts: [receipt] }
  const version = digestOf({ release, acquisition }).slice(0, 24)
  return {
    version,
    availability: 'failed',
    cohort: { snapshotId, reportBuildScope: null, attributionRevision: null, definitionPolicy: null, sourceDigests: {}, observationWindow: null },
    artifacts: { 'acquisition.json': acquisition },
  }
}

async function verifyIngestFreshness({ outputRoot, publishedRoot, release, revision }) {
  const [current, lineage, introductions] = await Promise.all([
    readCurrent(outputRoot),
    listLineage(outputRoot),
    listIntroductionStamps(publishedRoot, release),
  ])
  if (ingestRevision({ current, lineage, introductions }) !== revision) {
    throw new Error('release bundle inputs changed during ingest')
  }
}

async function ingestCohort({
  outputRoot,
  adapter,
  github,
  config,
  release,
  jiraConfig = {},
  skillDir,
} = {}) {
  const { publishedRoot, current } = await resolvePublishedRoot(outputRoot)
  const snapshotId = current?.snapshotId ?? null
  const introductions = await listIntroductionStamps(publishedRoot, release)
  const lineage = await listLineage(outputRoot)
  const revision = ingestRevision({ current, lineage, introductions })
  let sources
  let prs
  try {
    sources = await buildReleaseCohortFromSources({
      adapter, config, release, jiraConfig, recordsDir: join(publishedRoot, 'records'), snapshotId, introductions, lineage,
    })
    prs = await harvestCohortDiffs({
      adapter, github, sources, jiraConfig, config, release, retrievedAt: current?.publishedAt ?? new Date().toISOString(),
    })
  } catch (error) {
    const candidate = failedCandidate({ snapshotId, release, error })
    await publishReleaseBundle({ snapshotRoot: publishedRoot, release, ...candidate })
    return { snapshotId, cohortId: releaseCohortId(release), features: [], testDefects: [], customerDefects: [], publishedRoot, current, managerPath: null, projection: null, acquisition: candidate.artifacts['acquisition.json'] }
  }
  const candidate = buildReleaseBundleCandidate({
    snapshotId, release, config, sources, prs, lineage, introductions,
  })
  await publishReleaseBundle({
    snapshotRoot: publishedRoot,
    release,
    ...candidate,
    verify: () => verifyIngestFreshness({ outputRoot, publishedRoot, release, revision }),
  })
  const written = await writeManagerProjection(publishedRoot, {
    registries: await loadRegistries({ outputRoot, skillDir }),
    drafts: await listDrafts(outputRoot),
    introductionDrafts: await listIntroductionDrafts(outputRoot),
    pointer: current,
  })
  return {
    snapshotId,
    cohortId: releaseCohortId(release),
    features: sources.features,
    testDefects: sources.testDefects,
    customerDefects: sources.customerDefects,
    publishedRoot,
    current,
    managerPath: written.path,
    projection: written.projection,
  }
}

export async function runIngestCohort(options = {}) {
  if (options.republishFrom) {
    return { crawled: false, caseRefs: options.republishFrom.caseRefs ?? [] }
  }
  return withRefreshLock(options.outputRoot, () => ingestCohort(options))
}

function ingestStdout(result) {
  if (result.acquisition?.status === 'failed') {
    return `ingested failed cohort ${result.cohortId}; retained last complete bundle\n`
  }
  const counts = `${result.features.length} features, ${result.testDefects.length} test, ${result.customerDefects.length} customer`
  return [
    `ingested cohort ${result.cohortId} (${counts})\n`,
    `wrote ${result.managerPath} (${result.projection.strip.population} records)\n`,
  ].join('')
}

function githubForIngest(fixturePath) {
  if (!fixturePath) return createLiveGithubAdapter()
  return createFixtureGithubAdapter(JSON.parse(readFileSync(fixturePath, 'utf8')))
}

export async function dispatchIngestCohort(args, io) {
  if (!isReleaseToken(args.release)) return 2
  const fixturePath = resolvePath(args.jiraFixture)
  const result = await runIngestCohort({
    outputRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
    adapter: fixturePath ? loadFixtureAdapter(fixturePath) : createLiveAdapter(),
    github: githubForIngest(fixturePath),
    config: loadReleaseCohortConfig(join(SKILL_DIR, 'config', 'release-cohort.json')),
    release: args.release,
    jiraConfig: fixturePath ? {} : getJiraConfig(),
    skillDir: SKILL_DIR,
  })
  io.stdout(ingestStdout(result))
  return 0
}
