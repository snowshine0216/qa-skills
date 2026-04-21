#!/usr/bin/env node
// run-eval.mjs — CLI entry point for the eval harness.
//
// Usage:
//   node lib/eval-harness/run-eval.mjs --adapter <name> [--cases <path>] [--out <dir>]
//
// Adapters: qa-plan-orchestrator (default)
// Cases file: JSON array of CaseDef objects { id, fixture, suite?, expected_verdict?, tags? }
// Out dir: defaults to output/eval-harness/<adapter>/<timestamp>

import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { runBatch } from './runBatch.mjs'
import { writeReport } from './reporter.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--adapter') args.adapter = argv[++i]
    else if (argv[i] === '--cases') args.cases = argv[++i]
    else if (argv[i] === '--out') args.out = argv[++i]
    else if (argv[i] === '--concurrency') args.concurrency = Number(argv[++i])
    else if (argv[i] === '--no-cleanup') args.noCleanup = true
  }
  return args
}

async function loadAdapter(name) {
  const map = {
    'qa-plan-orchestrator': join(REPO_ROOT, 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs'),
  }
  const path = map[name]
  if (!path) throw new Error(`unknown adapter: ${name}. Known: ${Object.keys(map).join(', ')}`)
  const mod = await import(path)
  return mod.adapter
}

async function loadCases(casesPath) {
  const raw = await readFile(casesPath, 'utf8')
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed) ? parsed : parsed.cases ?? []
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const adapterName = args.adapter || 'qa-plan-orchestrator'
  const concurrency = args.concurrency || 2

  process.stderr.write(`[eval] adapter: ${adapterName}\n`)

  const adapter = await loadAdapter(adapterName)

  let caseDefs
  if (args.cases) {
    caseDefs = await loadCases(resolve(args.cases))
  } else {
    const defaultCases = join(REPO_ROOT, `skills/${adapterName}/benchmarks/qa-plan-v2/cases.json`)
    caseDefs = await loadCases(defaultCases)
  }

  process.stderr.write(`[eval] running ${caseDefs.length} case(s) at concurrency=${concurrency}\n`)

  const runRoot = mkdtempSync(join(tmpdir(), 'eval-run-'))
  const report = await runBatch(adapter, caseDefs, {
    concurrency,
    runRoot,
    judgeMode: 'stub',
    cleanup: !args.noCleanup,
  })

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const outDir = args.out
    ? resolve(args.out)
    : join(REPO_ROOT, 'output', 'eval-harness', adapterName, timestamp)
  await mkdir(outDir, { recursive: true })

  const { jsonPath, mdPath } = await writeReport(report, { outDir })
  process.stdout.write(`eval_report.json: ${jsonPath}\n`)
  process.stdout.write(`eval_report.md:   ${mdPath}\n`)

  const agg = report.aggregate
  process.stderr.write(`[eval] pass_rate=${(agg.pass_rate * 100).toFixed(1)}% fpq=${agg.first_pass_quality_mean?.toFixed(3) ?? 'n/a'}\n`)

  process.exit(report.aggregate.pass_rate < 1 ? 1 : 0)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => { process.stderr.write(`[eval] fatal: ${e.message}\n`); process.exit(2) })
}
