#!/usr/bin/env node
// run-eval.mjs — CLI entry point for the eval harness.
//
// Usage:
//   node lib/eval-harness/run-eval.mjs --adapter <name> [--cases <path>] [--out <dir>]
//
// Adapters: qa-plan-orchestrator (default)
// Cases file: JSON array of CaseDef objects { id, fixture, suite?, expected_verdict?, tags? }
// Out dir: defaults to output/eval-harness/<adapter>/<timestamp>

import { mkdir, readFile, rm } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { runBatch } from './runBatch.mjs'
import { writeReport } from './reporter.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

const HELP_TEXT = `Usage: node lib/eval-harness/run-eval.mjs --adapter <name> [options]

Adapters: qa-plan-orchestrator (default), qa-browser-test

Options:
  --cases <path>             Path to cases JSON file (defaults to adapter's defaultCasesPath)
  --out <dir>                Output directory (default: output/eval-harness/<adapter>/<timestamp>)
  --concurrency <n>          Parallel case limit (default: 2)
  --judge-mode <stub|dispatch>  LLM judge mode (default: stub)
  --no-cleanup               Keep per-case run dirs after completion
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
    else if (argv[i] === '--no-cleanup') args.noCleanup = true
    else if (argv[i] === '--help') args.help = true
  }
  return args
}

async function loadAdapter(name) {
  const map = {
    'qa-plan-orchestrator': join(REPO_ROOT, 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs'),
    'qa-browser-test': join(REPO_ROOT, 'skills/qa-browser-test/benchmarks/adapter.mjs'),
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

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (args.help) {
    process.stdout.write(HELP_TEXT)
    process.exit(0)
  }

  const adapterName = args.adapter || 'qa-plan-orchestrator'
  const concurrency = args.concurrency || 2

  process.stderr.write(`[eval] adapter: ${adapterName}\n`)

  const { adapter, defaultCasesPath } = await loadAdapter(adapterName)

  let caseDefs
  if (args.cases) {
    caseDefs = await loadCases(resolve(args.cases))
  } else {
    const fallback = defaultCasesPath ?? join(REPO_ROOT, `skills/${adapterName}/benchmarks/cases.json`)
    caseDefs = await loadCases(fallback)
  }

  process.stderr.write(`[eval] running ${caseDefs.length} case(s) at concurrency=${concurrency}\n`)

  const runRoot = mkdtempSync(join(tmpdir(), 'eval-run-'))
  let report
  try {
    report = await runBatch(adapter, caseDefs, {
      concurrency,
      runRoot,
      judgeMode: args.judgeMode || 'stub',
      cleanup: !args.noCleanup,
    })
  } finally {
    if (!args.noCleanup) await rm(runRoot, { recursive: true, force: true })
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const outDir = args.out
    ? resolve(args.out)
    : join(REPO_ROOT, 'output', 'eval-harness', adapterName, timestamp)
  await mkdir(outDir, { recursive: true })

  const { jsonPath, mdPath, htmlPath } = await writeReport(report, { outDir })
  process.stdout.write(`eval_report.json: ${jsonPath}\n`)
  process.stdout.write(`eval_report.md:   ${mdPath}\n`)
  process.stdout.write(`eval_report.html: ${htmlPath}\n`)

  const agg = report.aggregate
  process.stderr.write(`[eval] pass_rate=${(agg.pass_rate * 100).toFixed(1)}% fpq=${agg.first_pass_quality_mean?.toFixed(3) ?? 'n/a'}\n`)

  process.exit(report.aggregate.pass_rate < 1 ? 1 : 0)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => { process.stderr.write(`[eval] fatal: ${e.message}\n`); process.exit(2) })
}
