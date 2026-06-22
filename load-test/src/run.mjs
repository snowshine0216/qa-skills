// Entry point: compose login → staged pool → metrics → report.
// Modes: `stress` (run configured stages) | `pilot` (step-up capacity probe).
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadConfig, redactConfig } from './config.mjs'
import { login } from './auth.mjs'
import { makeIntakeRequester } from './intake.mjs'
import { makeFlowRequester } from './flow.mjs'
import { runStages } from './pool.mjs'
import { planPilotStages, findKnee } from './pilot.mjs'
import { summarize } from './metrics.mjs'
import { writeReport, formatMarkdown } from './report.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

export const parseArgs = (argv) => {
  const out = { mode: 'stress', dryRun: false, once: false, configPath: join(REPO_ROOT, 'load-test/config.json'), runId: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') out.dryRun = true
    else if (a === '--once') out.once = true
    else if (a === '--mode') out.mode = argv[++i]
    else if (a === '--config') out.configPath = resolve(argv[++i])
    else if (a === '--run-id') out.runId = argv[++i]
  }
  return out
}

const stagesFor = (mode, config) => {
  if (mode === 'pilot') {
    if (!config.pilot) throw new Error('pilot mode requires a "pilot" block in config')
    return planPilotStages(config.pilot.levels, config.pilot.holdSec)
  }
  return config.stages
}

const buildRequester = (mode, config, session, reauth) =>
  mode === 'flow'
    ? makeFlowRequester({
        session,
        baseUrl: config.baseUrl,
        dossierId: config.dossierId,
        projectId: config.projectId,
        applicationId: config.applicationId,
        intakeTemplate: config.template,
        timeoutMs: config.requestTimeoutMs,
        now: Date.now,
      })
    : makeIntakeRequester({
        session,
        baseUrl: config.baseUrl,
        template: config.template,
        reauth,
        timeoutMs: config.requestTimeoutMs,
        now: Date.now,
      })

const summarizeByApi = (samples) => {
  const apis = [...new Set(samples.map((s) => s.api).filter(Boolean))]
  if (apis.length === 0) return null
  // Single-pass span (avoid Math.min/max spread on large arrays — stack overflow).
  let minTs = Infinity
  let maxTs = -Infinity
  for (const s of samples) {
    const ts = s.ts ?? 0
    if (ts < minTs) minTs = ts
    if (ts > maxTs) maxTs = ts
  }
  const span = maxTs - minTs
  return Object.fromEntries(apis.map((api) => [api, summarize(samples.filter((s) => s.api === api), Math.max(span, 1))]))
}

const makeProgressLogger = () => {
  let last = 0
  let n = 0
  let errs = 0
  const start = Date.now()
  return (s) => {
    n++
    if (!s.ok) errs++
    const now = Date.now()
    if (now - last >= 2000) {
      last = now
      const el = ((now - start) / 1000).toFixed(0)
      process.stdout.write(`  [${el}s] requests=${n} errors=${errs} (${((errs / n) * 100).toFixed(1)}%)\n`)
    }
  }
}

const main = async () => {
  const args = parseArgs(process.argv.slice(2))
  const raw = JSON.parse(readFileSync(args.configPath, 'utf8'))
  const config = loadConfig(raw, process.env)
  const stages = stagesFor(args.mode, config)
  const runId = args.runId || `${args.mode}-${new Date().toISOString().replace(/[:.]/g, '-')}`
  const runDir = join(REPO_ROOT, 'output/load-test', runId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'config.resolved.json'), JSON.stringify(redactConfig({ ...config, stages }), null, 2))

  console.log(`load-test mode=${args.mode} runId=${runId}`)
  console.log(`target=${config.baseUrl}/api/autoExpert/intake`)
  console.log(`stages=${JSON.stringify(stages)}`)
  if (args.dryRun) {
    console.log('dry-run: no requests sent.')
    return 0
  }

  const doLogin = () => login(config.baseUrl, config.loginPath, config.creds)
  const session = config.session ?? (await doLogin())
  const reauth = config.creds ? doLogin : undefined
  console.log(config.session ? 'using static session from env' : 'logged in')
  const requester = buildRequester(args.mode, config, session, reauth)

  if (args.once) {
    console.log('pilot: running 1 case...')
    const result = await requester()
    const samples = Array.isArray(result) ? result : [result]
    for (const s of samples) console.log(`  ${(s.api ?? 'intake').padEnd(9)} status=${s.status} ok=${s.ok} ms=${Math.round(s.ms)}`)
    const good = samples.every((s) => s.ok)
    console.log(good ? '\npilot OK ✅' : '\npilot had failures ⚠️')
    return good ? 0 : 3
  }

  console.log('starting load...')
  const startedAt = new Date().toISOString()
  const wallStart = performance.now()
  const result = await runStages({
    stages,
    breaker: config.breaker,
    makeRequest: requester,
    onSample: makeProgressLogger(),
  })
  const wallMs = performance.now() - wallStart
  const overall = summarize(result.samples, wallMs)
  const knee = args.mode === 'pilot' ? findKnee(result.perStage, config.pilot.maxErrorRate) : null
  const perApi = summarizeByApi(result.samples)

  const report = {
    runId,
    mode: args.mode,
    baseUrl: config.baseUrl,
    startedAt,
    finishedAt: new Date().toISOString(),
    aborted: result.aborted,
    reason: result.reason,
    overall,
    perStage: result.perStage,
    perApi,
    knee,
  }
  writeReport(runDir, report)
  console.log('\n' + formatMarkdown(report))
  console.log(`\nreport written to ${runDir}`)
  return result.aborted ? 2 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('load-test failed:', err.message)
      process.exit(1)
    })
}
