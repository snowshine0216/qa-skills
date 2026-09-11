import { readFileSync } from 'node:fs'
import { isAbsolute, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig } from '../../../../../lib/jira/client.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { churnFeaturesFromSidecar } from '../analytics/churnMajority.mjs'
import {
  createFixtureGithubAdapter,
  createLiveGithubAdapter,
} from '../analytics/githubAdapter.mjs'
import { harvestReleaseDiffs } from '../analytics/prDiffs.mjs'
import { fetchReleaseStories, harvestReleasePrs } from '../analytics/prHarvest.mjs'
import {
  buildReleaseCohortFromSources,
  loadReleaseCohortConfig,
  releaseCohortSidecar,
} from '../analytics/releaseCohortRead.mjs'
import { releaseCohortId } from '../analytics/releaseCohort.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { listIntroductionDrafts } from '../introduction/draftSchema.mjs'
import { listIntroductionStamps } from '../introduction/stamps.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { loadRegistries, writeManagerProjection } from '../projection/write.mjs'
import { persistRefreshAnalytics } from '../refresh/analyticsWrite.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { loadFixtureAdapter } from '../source/fixture.mjs'
import { createLiveAdapter } from '../source/search.mjs'
import { resolveTrendsOutputRoot } from './outputRoot.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const resolvePath = (value) => (value && !isAbsolute(value) ? resolve(value) : value)

async function harvestCohortDiffs({ adapter, github, sources, jiraConfig, config, release }) {
  const featureKeys = sources.features.map((row) => row.featureKey ?? row.key)
  const prs = await harvestReleasePrs({
    adapter,
    github,
    features: sources.features,
    stories: await fetchReleaseStories({ adapter, featureKeys, jiraConfig }),
    jiraConfig,
    config,
    release,
  })
  return harvestReleaseDiffs({ github, sidecar: prs })
}

export async function runIngestCohort({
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
  const sources = await buildReleaseCohortFromSources({
    adapter,
    config,
    release,
    jiraConfig,
    recordsDir: join(publishedRoot, 'records'),
    snapshotId,
    introductions,
  })
  const prs = await harvestCohortDiffs({ adapter, github, sources, jiraConfig, config, release })
  await persistRefreshAnalytics(publishedRoot, snapshotId, {
    ...sources.input,
    churnFeatures: churnFeaturesFromSidecar(prs),
  })
  await writeJsonAtomic(
    join(publishedRoot, 'cohorts', release, 'features.json'),
    releaseCohortSidecar({ release, ...sources, introductions }),
  )
  await writeJsonAtomic(join(publishedRoot, 'cohorts', release, 'prs.json'), prs)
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

function ingestStdout(result) {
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
