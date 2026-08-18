#!/usr/bin/env node
// run-eval.mjs — CLI entry point for the eval harness.
//
// Usage:
//   node lib/eval-harness/run-eval.mjs --adapter <name> [--cases <path>] [--out <dir>]
//
// Adapters: qa-plan-orchestrator (default)
// Cases file: JSON array of CaseDef objects { id, fixture, suite?, expected_verdict?, tags? }
// Out dir: defaults to output/eval-harness/<adapter>/<runId>

import { mkdir, readFile } from 'node:fs/promises'
import { validateCaseDef } from './schema.mjs'
import { join, resolve, dirname, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cpus } from 'node:os'
import { runBatch } from './runBatch.mjs'
import { writeReport } from './reporter.mjs'
import { sanitizeEnv } from './isolation.mjs'
import { isMainModule } from '../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../run-trace/paths.mjs'

const CODE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

const HELP_TEXT = `Usage: node lib/eval-harness/run-eval.mjs --adapter <name> [options]

Adapters: qa-plan-orchestrator (default), qa-browser-test, retrieval-self-citation

Options:
  --cases <path>             Path to cases JSON file (defaults to adapter's defaultCasesPath)
  --out <dir>                Output directory (default: output/eval-harness/<adapter>/<runId>)
  --concurrency <n>          Parallel case limit (default: cpu_count-1, env: EVAL_CONCURRENCY)
  --judge-mode <stub|dispatch>  LLM judge mode (default: stub; auto-dispatch when ENABLE_LLM_GRADER=true)
  --cleanup                  Remove per-case run dirs after completion (default: keep)
  --no-cleanup               Deprecated; accepted for backward compatibility but has no effect
  --help                     Show this help
`

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--adapter') args.adapter = argv[++i]
    else if (argv[i] === '--cases') args.cases = argv[++i]
    else if (argv[i] === '--out') args.out = argv[++i]
    else if (argv[i] === '--concurrency') args.concurrency = Number(argv[++i])
    else if (argv[i] === '--judge-mode') args.judgeMode = argv[++i]
    else if (argv[i] === '--no-cleanup') args.noCleanup = true  // kept for backward compat (now a no-op)
    else if (argv[i] === '--cleanup') args.cleanup = true
    else if (argv[i] === '--help') args.help = true
  }
  return args
}

async function loadAdapter(name) {
  const map = {
    'qa-plan-orchestrator': join(CODE_ROOT, 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs'),
    'qa-browser-test': join(CODE_ROOT, 'skills/qa-browser-test/benchmarks/adapter.mjs'),
    // S10 finding #8, scored. Lives in lib/ rather than under a skill because
    // it measures a property of the retrieval layer itself, not of one skill's
    // output, and because it is this harness's first consumer.
    'retrieval-self-citation': join(CODE_ROOT, 'lib/eval-harness/adapters/retrievalSelfCitation.mjs'),
  }
  const path = map[name]
  if (!path) throw new Error(`unknown adapter: ${name}. Known: ${Object.keys(map).join(', ')}`)
  const mod = await import(path)
  return { adapter: mod.adapter, defaultCasesPath: mod.defaultCasesPath ?? null }
}

async function loadCases(casesPath) {
  const raw = await readFile(casesPath, 'utf8')
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed) ? parsed : parsed.cases ?? []
}

// Exit with code 1 when any verdict diverged from its expected_verdict (a regression),
// NOT when pass_rate < 1 (expected failures like NEG-* cases would always trigger that).
export function shouldFailExit(aggregate) {
  return aggregate.unexpected_count > 0
}

export function resolveJudgeMode(args = {}, env = process.env) {
  if (args.judgeMode) return args.judgeMode
  return env.ENABLE_LLM_GRADER === 'true' ? 'dispatch' : 'stub'
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (args.help) {
    process.stdout.write(HELP_TEXT)
    process.exit(0)
  }

  const adapterName = args.adapter || 'qa-plan-orchestrator'
  const envConcurrency = process.env.EVAL_CONCURRENCY ? Number(process.env.EVAL_CONCURRENCY) : null
  const concurrency = args.concurrency || envConcurrency || Math.max(1, cpus().length - 1)

  process.stderr.write(`[eval] adapter: ${adapterName}\n`)

  const { adapter, defaultCasesPath } = await loadAdapter(adapterName)

  let caseDefs
  if (args.cases) {
    caseDefs = await loadCases(resolve(args.cases))
  } else {
    const fallback = defaultCasesPath ?? join(CODE_ROOT, `skills/${adapterName}/benchmarks/cases.json`)
    caseDefs = await loadCases(fallback)
  }

  for (const def of caseDefs) {
    const { ok, errors } = validateCaseDef(def)
    if (!ok) process.stderr.write(`[eval] warn: invalid case "${def?.id ?? '?'}": ${errors.join('; ')}\n`)
  }

  caseDefs = caseDefs.map(def =>
    def.fixture && !isAbsolute(def.fixture)
      ? { ...def, fixture: join(CODE_ROOT, def.fixture) }
      : def
  )

  process.stderr.write(`[eval] running ${caseDefs.length} case(s) at concurrency=${concurrency}\n`)

  const durableRoot = join(resolveMainRepoRoot({ env: process.env }), 'output', 'eval-harness')
  const runId = `run-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`
  const report = await runBatch(adapter, caseDefs, {
    concurrency,
    runRoot: durableRoot,
    runId,
    judgeMode: resolveJudgeMode(args, process.env),
    cleanup: args.cleanup === true,
    env: sanitizeEnv(process.env),
  })

  const outDir = args.out
    ? resolve(args.out)
    : join(durableRoot, adapterName, report.runId)
  await mkdir(outDir, { recursive: true })

  const { jsonPath, mdPath, htmlPath } = await writeReport(report, { outDir })
  process.stdout.write(`eval_report.json: ${jsonPath}\n`)
  process.stdout.write(`eval_report.md:   ${mdPath}\n`)
  process.stdout.write(`eval_report.html: ${htmlPath}\n`)

  const agg = report.aggregate
  process.stderr.write(`[eval] pass_rate=${(agg.pass_rate * 100).toFixed(1)}% fpq=${agg.first_pass_quality_mean?.toFixed(3) ?? 'n/a'}\n`)

  process.exit(shouldFailExit(report.aggregate) ? 1 : 0)
}

if (isMainModule(import.meta.url)) {
  main().catch((e) => { process.stderr.write(`[eval] fatal: ${e.message}\n`); process.exit(2) })
}
