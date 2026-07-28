import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { runFromManifest } from '../../../lib/spawn-from-manifest.mjs'
import { buildAuthHeader } from '../../jenkins/scripts/jenkins.mjs'
import { resolveJenkinsAuth } from '../../../lib/jenkins-auth.mjs'
import { loadJobs } from './load-jobs.mjs'
import { findBuildByVersion, fetchBuildsForJob } from './find-build.mjs'
import { buildSpawnManifest } from './build-spawn-manifest.mjs'
import { buildConsolidatedReport, loadFinalFailures, loadMetadata } from './consolidate-reports.mjs'
import { writeProgress } from './progress.mjs'
import { validateAndFixReport } from '../../../lib/validate-report.mjs'
import { runWithSlidingWindow } from './sliding-semaphore.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

const repoRoot = new URL('../../../', import.meta.url).pathname

// Pure: parse CLI arguments — throws Error on invalid input, no side effects
export function parseArgs(argv) {
  const args = argv.slice(2)
  const result = {
    version: null,
    jobsFile: null,
    dryRun: false,
    resume: null,
    skipNotFound: false,
  }

  let i = 0
  while (i < args.length) {
    const arg = args[i]
    if (arg === '--version' && i + 1 < args.length) {
      result.version = args[++i]
      if (!/^[\d.]+$/.test(result.version)) {
        throw new Error(`--version must be a numeric version string (e.g. 11.60400.0106), got: ${result.version}`)
      }
    } else if (arg === '--jobs-file' && i + 1 < args.length) {
      result.jobsFile = args[++i]
    } else if (arg === '--dry-run') {
      result.dryRun = true
    } else if (arg === '--resume' && i + 1 < args.length) {
      result.resume = args[++i]
    } else if (arg === '--skip-not-found') {
      result.skipNotFound = true
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
    i++
  }

  return result
}

// Pure: returns true if any not-found jobs should stop the run
export function shouldStopForNotFoundJobs(jobs, skipNotFound) {
  if (skipNotFound) return false
  return jobs.some(j => j.status === 'not_found')
}

// Pure: classify a Jenkins build into a status string
function classifyBuildStatus(build) {
  if (build === null) return 'not_found'
  if (build.building === true) return 'running'
  if (build.result === 'SUCCESS') return 'passed'
  if (build.result === 'FAILURE') return 'failed'
  if (build.result === 'ABORTED') return 'aborted'
  return 'failed'
}

// Pure: build a timestamp string (format: 20260401T123456)
function buildTimestamp() {
  return new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)
}

// Effect: resolve and enrich a single job
async function resolveJob(job, version, config) {
  const { user, token } = resolveJenkinsAuth(job.ciUrl, config)
  const authHeader = buildAuthHeader(user, token)
  const { builds } = await fetchBuildsForJob(job.ciUrl, authHeader, job.jobName)
  const build = findBuildByVersion(builds, version)
  const status = classifyBuildStatus(build)

  if (status === 'not_found') {
    console.warn(`[ci-batch-report] Warning: no build found for job=${job.jobName} version=${version}`)
  }

  const buildNumber = build?.number ?? null
  const buildUrl = build?.url ?? null

  console.log(
    `[ci-batch-report] Resolved job=${job.jobName} build=${buildNumber} status=${status} version=${version}`
  )

  return { ...job, buildNumber, buildUrl, status }
}

// Effect: resolve jobs with a sliding-window semaphore to avoid hammering Jenkins.
// Starts the next job as soon as any slot opens (true sliding window),
// rather than waiting for an entire batch to complete.
// Falls back to batch-of-5 if the CONCURRENCY env var is unparseable.
function parseConcurrency(env) {
  const raw = env.CONCURRENCY
  if (!raw) return 5
  const n = parseInt(raw, 10)
  return Number.isFinite(n) && n > 0 ? n : 5
}

async function resolveJobsBatched(jobs, version, config) {
  const concurrency = parseConcurrency(process.env)
  const tasks = jobs.map(job => () => resolveJob(job, version, config))
  return runWithSlidingWindow(tasks, concurrency)
}

// Effect: phase 1 — load jobs and resolve builds
async function phase1(version, jobsFilePath, config) {
  const jobs = loadJobs(jobsFilePath)
  const jobResults = await resolveJobsBatched(jobs, version, config)
  return jobResults
}

// Effect: phase 2 — spawn subagents
async function phase2(jobResults, runDir) {
  const manifest = buildSpawnManifest(jobResults)
  const manifestPath = join(runDir, 'spawn-manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  const spawnCount = manifest.requests.length
  console.log(`[ci-batch-report] Spawning ${spawnCount} subagents for failed/running jobs`)

  // The test seam materializes stub outputs in-process; every real run hands the
  // manifest to the calling agent (CLAUDE.md "Spawn Bridge").
  if (process.env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    await runFromManifest(manifestPath)
    return
  }

  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  console.log(`SPAWN_RESUME_CMD: bash skills/ci-batch-report/scripts/run.sh --resume ${runDir}`)
  process.exit(0)
}

// Effect: phases 3-4 — consolidate reports and write progress
async function resumePhases(runDir) {
  const taskJson = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
  const { version, jobs: jobData } = taskJson
  const timestamp = buildTimestamp()

  console.log(`[ci-batch-report] Consolidating ${jobData.length} results`)

  const enrichedJobResults = jobData.map(job => {
    const failures = loadFinalFailures(repoRoot, job.jobName, job.buildNumber)
    const metadata = loadMetadata(repoRoot, job.jobName, job.buildNumber)
    const rawBaseUrl = metadata && typeof metadata.baseUrl === 'string' ? metadata.baseUrl.trim() : null
    const normalizedBaseUrl = rawBaseUrl === '' ? null : rawBaseUrl
    return { ...job, failures, baseUrl: normalizedBaseUrl }
  })

  const report = buildConsolidatedReport(enrichedJobResults, version, timestamp)
  const reportPath = join(runDir, 'consolidated-report.md')
  writeFileSync(reportPath, report, 'utf8')

  // Phase 5: validate and auto-fix markdown table formatting
  const { fixed, iterations, remaining } = validateAndFixReport(reportPath)
  if (fixed) {
    console.log(`[ci-batch-report] Phase 5: Report formatting fixed in ${iterations} iteration(s)`)
  }
  if (remaining.length > 0) {
    console.warn(`[ci-batch-report] Phase 5: ${remaining.length} formatting issue(s) not auto-fixable — review report manually`)
    for (const r of remaining) console.warn(`  - ${r}`)
  }

  const progressPath = join(runDir, 'progress.json')
  writeProgress(progressPath, version, enrichedJobResults)

  console.log(`[ci-batch-report] Progress file written to ${progressPath}`)
  console.log(`[ci-batch-report] Done. Report: ${reportPath}`)
}

// Main
async function main() {
  let parsed
  try {
    parsed = parseArgs(process.argv)
  } catch (err) {
    console.error(`[ci-batch-report] ${err.message}`)
    process.exit(1)
  }
  const { version, jobsFile, dryRun, resume, skipNotFound } = parsed

  if (!version && !resume) {
    console.error('[ci-batch-report] Error: build version is required.')
    console.error('[ci-batch-report] Usage: bash skills/ci-batch-report/scripts/run.sh --version <version>')
    console.error('[ci-batch-report] Example: --version 11.60400.0106')
    console.error('[ci-batch-report] Please provide the correct build number and try again.')
    process.exit(1)
  }

  // --resume: skip phases 1-2, go straight to phases 3-4
  if (resume) {
    const runDir = resolve(resume)
    if (!existsSync(join(runDir, 'task.json'))) {
      console.error(`[ci-batch-report] Resume directory invalid or task.json missing: ${runDir}`)
      process.exit(1)
    }
    await resumePhases(runDir)
    return
  }

  const timestamp = buildTimestamp()
  const runDir = resolveSkillRunDir('ci-batch-report', `${version}-${timestamp}`)

  const dotenv = loadDotenv(join(repoRoot, '.env'))
  const config = mergeConfig(process.env, dotenv)

  const defaultJobsFile = join(repoRoot, 'skills/ci-batch-report/jobs.json')
  const jobsFilePath = jobsFile ? resolve(jobsFile) : defaultJobsFile

  if (!existsSync(jobsFilePath)) {
    console.error(`[ci-batch-report] Error: jobs configuration file not found: ${jobsFilePath}`)
    if (jobsFile) {
      console.error('[ci-batch-report] The file specified with --jobs-file does not exist.')
    } else {
      console.error('[ci-batch-report] Please create jobs.json at that path.')
      console.error('[ci-batch-report] Use skills/ci-batch-report/jobs.example.json as a reference.')
    }
    process.exit(1)
  }

  // Phase 1: Load & Resolve Builds
  const jobResults = await phase1(version, jobsFilePath, config)

  if (shouldStopForNotFoundJobs(jobResults, skipNotFound)) {
    const notFoundJobs = jobResults.filter(j => j.status === 'not_found')
    console.error(`[ci-batch-report] STOPPED: ${notFoundJobs.length} job(s) not found for version ${version}:`)
    for (const job of notFoundJobs) {
      console.error(`  - ${job.group} / ${job.jobName}`)
    }
    console.error('[ci-batch-report] The version string may be wrong, or those jobs have not run yet.')
    console.error('[ci-batch-report] Re-run with --skip-not-found to proceed with available jobs.')
    process.exit(1)
  }

  // Write task.json
  const taskJson = {
    phase: 'phase1_complete',
    version,
    generated_at: new Date().toISOString(),
    jobs: jobResults,
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(taskJson, null, 2) + '\n', 'utf8')

  // --dry-run: print resolved jobs and exit
  if (dryRun) {
    console.log('[ci-batch-report] Dry run — resolved jobs:')
    for (const job of jobResults) {
      console.log(`  ${job.group} / ${job.jobName}: build=${job.buildNumber} status=${job.status}`)
    }
    process.exit(0)
  }

  // Phase 2: Spawn Subagents
  await phase2(jobResults, runDir)

  // Phases 3-4 are reached only in non-orchestrator mode (e.g. testing)
  await resumePhases(runDir)
}

if (isMainModule(import.meta.url)) {
  main().catch(err => {
    console.error('[ci-batch-report] Fatal error:', err.message)
    process.exit(1)
  })
}
