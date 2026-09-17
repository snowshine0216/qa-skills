import { isAbsolute, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig } from '../../../../../lib/jira/client.mjs'
import { writeTestPlanningExport } from '../export/testPlanning.mjs'
import { runTrendsServe } from '../http/serve.mjs'
import { cutover } from '../migration/cutover.mjs'
import { rollback } from '../migration/rollback.mjs'
import { runShadow } from '../migration/shadow.mjs'
import { acceptOverlay } from '../overlay/accept.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { draftOverlays, resumeDraftOverlays } from '../overlay/spawn.mjs'
import { loadRegistries, writeManagerProjection } from '../projection/write.mjs'
import { persistRefreshAnalytics } from '../refresh/analyticsWrite.mjs'
import { runRefresh } from '../refresh/coordinator.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { resolveTrendsOutputRoot } from './outputRoot.mjs'
import { dispatchIngestCohort } from './ingestCohort.mjs'
import { dispatchAcceptIntroduction, dispatchTagIntroductions } from './introductions.mjs'
import { dispatchAcquireCaseEvidence } from './acquireCaseEvidence.mjs'
import { dispatchReleaseBundleRollback } from '../refresh/releaseBundleRollback.mjs'
import { runMigrateRelease } from './migrateRelease.mjs'
import { loadAnalyticsInput } from '../analytics/cqtCohortRead.mjs'
import { loadFixtureAdapter } from '../source/fixture.mjs'
import { loadSourceConfig } from '../source/jql.mjs'
import { createLiveAdapter } from '../source/search.mjs'
const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const SOURCE_CONFIG = join(SKILL_DIR, 'config', 'jira-source.json')
const resolvePath = (value) => (value && !isAbsolute(value) ? resolve(value) : value)
function refreshStdout(result) {
  const label = result.refreshStatus === 'published' ? 'published snapshot' : `${result.refreshStatus} snapshot`
  const suffix = result.fullRefreshComplete ? 'full refresh complete' : 'assessment pending; full refresh incomplete'
  return `${label} ${result.snapshotId} (${result.written} records); ${suffix}\n`
}
async function dispatchRefresh(args, io) {
  const fixturePath = resolvePath(args.jiraFixture)
  const analyticsPath = resolvePath(args.analyticsInput)
  const result = await runRefresh({
    outputRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
    adapter: fixturePath ? loadFixtureAdapter(fixturePath) : createLiveAdapter(),
    config: loadSourceConfig(SOURCE_CONFIG),
    jiraConfig: fixturePath ? {} : getJiraConfig(),
    resume: args.resume,
    analyticsInput: analyticsPath ? await loadAnalyticsInput(analyticsPath) : undefined,
  })
  io.stdout(refreshStdout(result))
  return result.fullRefreshComplete || result.refreshStatus === 'published' ? 0 : 1
}
async function dispatchProject(args, io) {
  const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
  const { publishedRoot, current } = await resolvePublishedRoot(outputRoot)
  if (args.analyticsInput) {
    await persistRefreshAnalytics(
      publishedRoot,
      current?.snapshotId ?? null,
      await loadAnalyticsInput(resolvePath(args.analyticsInput)),
    )
  }
  const registries = await loadRegistries({ outputRoot, skillDir: SKILL_DIR })
  const deliveryIndexDir = resolvePath(args.deliveryIndexDir)
  const result = await writeManagerProjection(publishedRoot, {
    registries,
    drafts: await listDrafts(outputRoot),
    pointer: current,
    ...(deliveryIndexDir ? { deliveryIndexDir } : {}),
  })
  io.stdout(`wrote ${result.path} (${result.projection.strip.population} records)\n`)
  return 0
}
async function dispatchServe(argv, io, runtime) {
  const result = await runTrendsServe({ args: argv, runtime })
  io.stdout(result.stdout)
  return result.exitCode
}
const overlayJiraFor = (args) => {
  const fixturePath = resolvePath(args.jiraFixture)
  return fixturePath ? { adapter: loadFixtureAdapter(fixturePath), jiraConfig: {} } : { adapter: createLiveAdapter(), jiraConfig: getJiraConfig() }
}
async function dispatchDraftOverlays(args, io) {
  const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
  if (args.resume) {
    try {
      const result = await resumeDraftOverlays({ outputRoot })
      io.stdout(`wrote ${result.written.length} draft(s)\n`)
      return 0
    } catch (error) {
      io.stderr(`${error.message}\n`)
      return 1
    }
  }
  const { adapter, jiraConfig } = overlayJiraFor(args)
  const result = await draftOverlays({
    outputRoot,
    adapter,
    skillDir: SKILL_DIR,
    key: args.key,
    jiraConfig,
  })
  io.stdout(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
  return 0
}
async function dispatchAcceptOverlay(args, io) {
  if (!args.key || args.overlay == null) {
    io.stderr('accept-overlay requires --key and --overlay\n')
    return 2
  }
  const { adapter, jiraConfig } = overlayJiraFor(args)
  const record = await acceptOverlay({
    outputRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
    key: args.key,
    overlay: JSON.parse(args.overlay),
    skillDir: SKILL_DIR,
    jiraAdapter: adapter,
    jiraConfig,
  })
  io.stdout(`accepted overlay for ${record.key}\n`)
  return 0
}
async function dispatchExportTestPlanning(args, io) {
  const path = await writeTestPlanningExport(resolveTrendsOutputRoot({ outputDir: args.outputDir }))
  io.stdout(`wrote ${path}\n`)
  return 0
}
async function dispatchMigrateRelease(args, io) {
  const result = await runMigrateRelease({
    outputRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
    release: args.release,
    publish: args.publish === true,
  })
  const { artifacts: ignored, ...candidate } = result.candidate ?? {}
  io.stdout(`${JSON.stringify({ ...result, candidate: result.candidate ? candidate : null })}\n`)
  return 0
}
async function dispatchShadowMigrate(args, io) {
  if (!args.baselineDir) {
    io.stderr('shadow-migrate requires --baseline-dir\n')
    return 2
  }
  const result = await runShadow({
    baselineRoot: resolvePath(args.baselineDir),
    shadowRoot: resolveTrendsOutputRoot({ outputDir: args.outputDir }),
  })
  io.stdout(`wrote ${result.reportPath}\n`)
  return 0
}
async function dispatchSnapshot(args, io, { needFrom }) {
  if ((needFrom && !args.from) || !args.to) {
    io.stderr(needFrom ? 'cutover requires --from and --to\n' : 'rollback requires --to\n')
    return 2
  }
  try {
    const outputRoot = resolveTrendsOutputRoot({ outputDir: args.outputDir })
    const result = needFrom
      ? await cutover({ outputRoot, fromSnapshotId: args.from, toSnapshotId: args.to, authorization: null })
      : await rollback({ outputRoot, toSnapshotId: args.to })
    io.stdout(needFrom
      ? `pointed CURRENT at ${result.current.snapshotId}\n`
      : `rolled back CURRENT to ${result.current.snapshotId}\n`)
    return 0
  } catch (error) {
    io.stderr(`${error.message}\n`)
    return 1
  }
}
const VERBS = {
  refresh: (args, io) => dispatchRefresh(args, io),
  project: (args, io) => dispatchProject(args, io),
  'ingest-cohort': (args, io) => dispatchIngestCohort(args, io),
  serve: (_args, io, argv, runtime) => dispatchServe(argv, io, runtime),
  'draft-overlays': (args, io) => dispatchDraftOverlays(args, io),
  'accept-overlay': (args, io) => dispatchAcceptOverlay(args, io),
  'tag-introductions': (args, io) => dispatchTagIntroductions(args, io),
  'accept-introduction': (args, io) => dispatchAcceptIntroduction(args, io),
  'export-test-planning': (args, io) => dispatchExportTestPlanning(args, io),
  'migrate-release': (args, io) => dispatchMigrateRelease(args, io),
  'shadow-migrate': (args, io) => dispatchShadowMigrate(args, io),
  cutover: (args, io) => dispatchSnapshot(args, io, { needFrom: true }),
  rollback: (args, io) => dispatchSnapshot(args, io, { needFrom: false }),
  'release-bundle-rollback': (args, io) => dispatchReleaseBundleRollback(args, io),
  'acquire-case-evidence': (args, io, argv, runtime) => dispatchAcquireCaseEvidence(args, io, argv, runtime),
}
export async function dispatchCli(args, io, argv, runtime) {
  const run = VERBS[args.verb]
  if (!run) return null
  return run(args, io, argv, runtime)
}
