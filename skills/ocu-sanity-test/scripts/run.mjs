import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateConfig, redact } from './lib/config.mjs'
import { createRunState, withConfigVars } from './lib/state.mjs'
import { validateManifest } from './lib/manifest.mjs'
import { executeStep } from './lib/runner.mjs'
import { runCommand } from './lib/agentBrowser.mjs'
import { buildFailureContext } from './lib/failure.mjs'
import { KNOWN_HANDLERS } from './lib/handlers/index.mjs'
import { HANDLERS } from './lib/handlers/registry.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT_ROOT = join(resolveMainRepoRoot({ env: process.env }), 'output', 'ocu-sanity-test')
const BASE_PARTS = ['part1-dashboard', 'part2-report', 'part3-web', 'part4-mobile']
const CATCH_ERROR_PART = 'part5-unpublish-cube-error'

export function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--resume') out.resume = true
    else if (argv[i] === '--part') out.part = argv[++i]
    else if (argv[i] === '--from-step') out.fromStep = argv[++i]
    else if (argv[i] === '--run-id') out.runId = argv[++i]
    else if (argv[i] === '--CatchErrorDetect' || argv[i] === '--catch-error-detect') out.CatchErrorDetect = true
    else if (argv[i] === '--p5-dashboard-url') out.p5DashboardUrl = argv[++i]
  }
  return out
}

export function resolvePartsToRun(opts) {
  const partsToRun = opts.part ? opts.part.split(',') : [...BASE_PARTS]
  if (opts.CatchErrorDetect && !opts.resume && !partsToRun.includes(CATCH_ERROR_PART)) {
    partsToRun.push(CATCH_ERROR_PART)
  }
  return { partsToRun, resumePart: opts.fromStep ? partsToRun[0] : null }
}

function shouldSkipStep(step, config) {
  return step.handler === 'detectCatchErrorIntake' && !config.flags.CatchErrorDetect
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const { partsToRun, resumePart } = resolvePartsToRun(opts)
  const config = validateConfig(
    {
      ...process.env,
      ...(opts.CatchErrorDetect ? { CatchErrorDetect: '1' } : {}),
      ...(opts.p5DashboardUrl ? { OCU_P5_DASHBOARD_URL: opts.p5DashboardUrl } : {}),
    },
    { partsToRun },
  ) // throws the reminder if anything missing (mode- and parts-aware)

  if (opts.fromStep && !opts.part) throw new Error('--from-step requires --part')
  if (opts.resume && !opts.runId) throw new Error('--resume requires --run-id <id>')

  let baseState
  let runDir
  if (opts.resume) {
    runDir = join(OUTPUT_ROOT, opts.runId)
    baseState = JSON.parse(readFileSync(join(runDir, 'state.json'), 'utf8'))
  } else {
    baseState = createRunState(new Date())
    runDir = join(OUTPUT_ROOT, baseState.runId)
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ runId: baseState.runId, suffix: baseState.suffix, config: redact(config) }, null, 2))
    writeFileSync(join(runDir, 'state.json'), JSON.stringify(baseState, null, 2))
  }

  const state = withConfigVars(baseState, config)
  // OIDC login is interactive — the operator must see the identity-provider window — so oidc mode
  // always runs headed regardless of OCU_HEADED.
  const headed = process.env.OCU_HEADED === '1' || config.authMode === 'oidc'
  const downloadDir = join(runDir, 'downloads')
  mkdirSync(downloadDir, { recursive: true })

  // A fresh (non-resume) run owns the browser: close any stale daemon so the
  // first `open` launches in the requested headed/headless mode. The default
  // viewport (1280x577) clips modal dialog footers below the fold — e.g. the
  // "Blank Dashboard" button in the New Dashboard dialog — so pre-launch the
  // daemon and force a taller viewport that the whole run inherits.
  if (!opts.resume) {
    runCommand(['close', '--all'])
    runCommand(['open', 'about:blank', ...(headed ? ['--headed'] : [])])
    runCommand(['set', 'viewport', '1440', '1000'])
  }

  const results = []

  for (const part of partsToRun) {
    if (config.flags.CatchErrorDetect) runCommand(['network', 'requests', '--clear'])
    const manifestPath = join(SKILL_DIR, 'scenarios', `${part}.json`)
    const manifest = validateManifest(JSON.parse(readFileSync(manifestPath, 'utf8')), KNOWN_HANDLERS)
    mkdirSync(join(runDir, 'parts', part, 'screenshots'), { recursive: true })

    let skipping = opts.resume && opts.fromStep && part === resumePart
    const ctx = { state, part, runDir, downloadDir, config, handlers: HANDLERS, runCommand, headed }

    for (const step of manifest.steps) {
      if (skipping) {
        if (step.id === opts.fromStep) skipping = false
        else continue
      }
      if (shouldSkipStep(step, config)) continue
      const r = await executeStep(step, ctx)
      results.push({ part, ...r })
      if (r.status === 'fail') {
        const failurePath = join(runDir, `failure-${part}-${step.id}.json`)
        const ctxObj = buildFailureContext({ part, step, expected: r.expected, actual: r.actual, screenshot: step.screenshot ?? null })
        writeFileSync(failurePath, JSON.stringify({ ...ctxObj, ts: new Date().toISOString() }, null, 2))
        writeFileSync(join(runDir, 'result.json'), JSON.stringify(results, null, 2))
        // Leave browser daemon ALIVE for the orchestrator to inspect/resume.
        console.error(`STEP FAILED: ${part}/${step.id} → ${failurePath}`)
        process.exit(2)
      }
    }
    if (skipping) throw new Error(`--from-step ${opts.fromStep} not found in part ${part}`)
  }

  writeFileSync(join(runDir, 'result.json'), JSON.stringify(results, null, 2))
  writeFileSync(join(runDir, 'report.md'), renderReport(state, results))
  // happy-path end: tidy the run's objects, then close the browser.
  await HANDLERS.cleanupRunObjects({}, { state, runDir, downloadDir, runCommand })
  runCommand(['close', '--all'])
  console.log(`OCU sanity PASSED: ${results.length} steps. Report: ${join(runDir, 'report.md')}`)
}

function renderReport(state, results) {
  const rows = results.map((r) => `| ${r.part} | ${r.stepId} | ${r.status} |`).join('\n')
  const detections = results
    .filter((r) => r.detection)
    .map((r) => `| ${r.part} | ${r.detection.label} | ${r.detection.detected ? 'detected' : 'not detected'} | ${r.detection.statusCode ?? ''} |`)
    .join('\n')
  const detectionSection = detections ? `\n## CatchErrorDetect\n\n| Part | Label | Intake | Status |\n|---|---|---|---|\n${detections}\n` : ''
  const evidence = results
    .filter((r) => r.screenshot)
    .map((r) => `- ${r.part}/${r.stepId}: parts/${r.part}/screenshots/${r.screenshot}`)
    .join('\n')
  const evidenceSection = evidence ? `\n## Evidence\n\n${evidence}\n` : ''
  return `# OCU Sanity Test — ${state.runId}\n\n| Part | Step | Status |\n|---|---|---|\n${rows}\n${detectionSection}${evidenceSection}`
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
