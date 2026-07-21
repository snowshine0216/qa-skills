import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { mergeConfig, loadDotenv, getJenkinsConfig } from '../../../lib/env.mjs'
import { resolveSkillRunDir } from '../../../lib/output.mjs'
import { validateAndFixReport } from '../../../lib/validate-report.mjs'
import { fetchViewJobs } from './fetch-view-jobs.mjs'
import { downloadJobImages } from './download-job-images.mjs'
import { buildSpawnManifest } from './build-spawn-manifest.mjs'
import { loadVerdicts, loadConsoleVerdicts, buildReport } from './consolidate-report.mjs'
import { createTask, updateJob } from './task-tracker.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

const repoRoot = new URL('../../../', import.meta.url).pathname
const scriptDir = new URL('.', import.meta.url).pathname

// Pure: parse CLI arguments
export function parseArgs(argv) {
  const args = argv.slice(2)
  const result = { view: null, ciLabel: null, dryRun: false, resume: null }

  let i = 0
  while (i < args.length) {
    const arg = args[i]
    if (arg === '--view') {
      if (i + 1 >= args.length) throw new Error('--view requires a value')
      result.view = args[++i]
    } else if (arg === '--ci') {
      if (i + 1 >= args.length) throw new Error('--ci requires a value')
      result.ciLabel = args[++i]
    } else if (arg === '--dry-run') {
      result.dryRun = true
    } else if (arg === '--resume') {
      if (i + 1 >= args.length) throw new Error('--resume requires a value')
      result.resume = args[++i]
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
    i++
  }

  return result
}

// Pure: build a timestamp string (format: 20260401T123456)
function buildTimestamp() {
  return new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)
}

// Pure: sanitize view name for use as directory component
function sanitizeViewName(name) {
  return String(name).replace(/[^a-zA-Z0-9_-]/g, '_')
}

// Effect: write task.json to runDir
function writeTaskJson(runDir, task) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2) + '\n', 'utf8')
}

// Effect: phases 1-3 — fetch jobs, download images, emit spawn manifest
async function runPhases123(view, ciLabel, dryRun, config) {
  // Phase 1: fetch failing jobs from Jenkins view
  const { allGreen, failingJobs } = await fetchViewJobs(view, ciLabel, config)

  if (dryRun) {
    console.log('[android-jobs-analyze] Dry run — failing jobs:')
    if (allGreen) {
      console.log('  (none — view is all green)')
    } else {
      for (const job of failingJobs) {
        console.log(`  ${job.jobName}: build=${job.buildNumber} status=${job.status}`)
      }
    }
    process.exit(0)
  }

  const timestamp = buildTimestamp()
  const runKey = `${sanitizeViewName(view)}-${timestamp}`
  const runDir = resolveSkillRunDir('android-jobs-analyze', runKey)

  // Write phase 1 run.json and initial task.json
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    phase: 'phase1_complete',
    view,
    ciLabel,
    generated_at: new Date().toISOString(),
    jobs: failingJobs,
  }, null, 2) + '\n', 'utf8')
  let task = createTask(view, ciLabel, failingJobs)
  writeTaskJson(runDir, task)

  if (allGreen) {
    const report = buildReport([], [], { view, ciLabel, runDir, timestamp })
    const reportPath = join(runDir, 'consolidated-report.md')
    writeFileSync(reportPath, report, 'utf8')
    console.log(`[android-jobs-analyze] All green — no failing jobs in view "${view}"`)
    console.log(`[android-jobs-analyze] Done. Report: ${reportPath}`)
    process.exit(0)
  }

  // Phase 2: download images for each failing job
  const jobAnalyses = []
  for (const job of failingJobs) {
    task = updateJob(task, job.jobName, { status: 'pending' })
    writeTaskJson(runDir, task)
    const { entry } = await downloadJobImages(job, runDir, config, ciLabel)
    jobAnalyses.push(entry)
    task = updateJob(task, job.jobName, {
      status: entry.noImages ? 'no_images' : 'downloaded',
      image_pairs: entry.imagePairs?.length ?? 0,
    })
    writeTaskJson(runDir, task)
  }

  // Phase 3: build spawn manifest
  const manifest = buildSpawnManifest(jobAnalyses, runDir)
  const manifestPath = join(runDir, 'spawn-manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  // Update run.json with phase 1-2-3 complete marker (after manifest is written)
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    phase: 'phases_1_2_3_complete',
    view,
    ciLabel,
    generated_at: new Date().toISOString(),
    jobs: jobAnalyses,
  }, null, 2) + '\n', 'utf8')

  task = updateJob(task, null, { status: 'awaiting_agents' })
  writeTaskJson(runDir, task)
  console.log(`[android-jobs-analyze] task.json: ${task.summary.total_jobs} job(s), ${task.summary.verdicts_expected} verdict(s) expected`)

  const absoluteScriptDir = resolve(scriptDir)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  console.log(`SPAWN_RESUME_CMD: bash ${absoluteScriptDir}/run.sh --resume ${runDir}`)
  process.exit(0)
}

// Effect: phase 4-5 — consolidate verdicts into final report
async function resumePhases(runDir) {
  const runJsonPath = join(runDir, 'run.json')
  if (!existsSync(runJsonPath)) {
    console.error(`[android-jobs-analyze] run.json not found in: ${runDir}`)
    process.exit(1)
  }

  const runJson = JSON.parse(readFileSync(runJsonPath, 'utf8'))
  if (runJson.phase !== 'phases_1_2_3_complete') {
    console.error('[android-jobs-analyze] Phases 1-3 not fully completed. Re-run without --resume to restart.')
    process.exit(1)
  }

  const { view, ciLabel, jobs: jobAnalyses } = runJson
  const timestamp = buildTimestamp()

  console.log(`[android-jobs-analyze] Consolidating ${jobAnalyses.length} job(s)`)

  const verdicts = loadVerdicts(runDir, jobAnalyses)
  const noImagesJobs = jobAnalyses.filter(j => j.noImages)
  const consoleVerdicts = loadConsoleVerdicts(runDir, noImagesJobs)
  const report = buildReport(verdicts, noImagesJobs, { view, ciLabel, runDir, timestamp }, consoleVerdicts)

  const reportPath = join(runDir, 'consolidated-report.md')
  writeFileSync(reportPath, report, 'utf8')

  // Mark task done
  const taskJsonPath = join(runDir, 'task.json')
  if (existsSync(taskJsonPath)) {
    const currentTask = JSON.parse(readFileSync(taskJsonPath, 'utf8'))
    const doneTask = updateJob(currentTask, null, { status: 'done', completed_at: new Date().toISOString() })
    writeFileSync(taskJsonPath, JSON.stringify(doneTask, null, 2) + '\n', 'utf8')
  }

  // Phase 5: validate and auto-fix markdown format
  const { fixed, iterations, remaining } = validateAndFixReport(reportPath)
  if (fixed) {
    console.log(`[android-jobs-analyze] Phase 5: Report formatting fixed in ${iterations} iteration(s)`)
  }
  if (remaining.length > 0) {
    console.warn(`[android-jobs-analyze] Phase 5: ${remaining.length} formatting issue(s) not auto-fixable — review manually`)
    for (const r of remaining) console.warn(`  - ${r}`)
  }

  console.log(`[android-jobs-analyze] Done. Report: ${reportPath}`)
}

// Main
async function main() {
  let parsed
  try {
    parsed = parseArgs(process.argv)
  } catch (err) {
    console.error(`[android-jobs-analyze] ${err.message}`)
    process.exit(1)
  }

  const { view, ciLabel: argCiLabel, dryRun, resume } = parsed

  if (resume) {
    const runDir = resolve(resume)
    await resumePhases(runDir)
    return
  }

  if (!view) {
    console.error('[android-jobs-analyze] Error: --view is required.')
    console.error('[android-jobs-analyze] Usage: bash skills/android-jobs-analyze/scripts/run.sh --view "VIEW_NAME"')
    process.exit(1)
  }

  const dotenv = loadDotenv(join(repoRoot, '.env'))
  const config = mergeConfig(process.env, dotenv)

  const ciLabel = argCiLabel ?? config.JENKINS_DEFAULT_CI ?? null
  if (!ciLabel) {
    console.error('[android-jobs-analyze] Missing --ci flag. Set JENKINS_DEFAULT_CI=android_ci in .env or pass --ci android_ci')
    process.exit(1)
  }

  await runPhases123(view, ciLabel, dryRun, config)
}

if (isMainModule(import.meta.url)) {
  main().catch(err => {
    console.error('[android-jobs-analyze] Fatal error:', err.message)
    process.exit(1)
  })
}
