#!/usr/bin/env node
// run-eval-harness.mjs — qa-plan-orchestrator entry point for the shared eval harness.
//
// Thin wrapper: passes --adapter qa-plan-orchestrator to lib/eval-harness/run-eval.mjs
// so the skill can be run from its own directory without knowing the lib path.
//
// Usage:
//   node benchmarks/qa-plan-v2/run-eval-harness.mjs [options]
//   node benchmarks/qa-plan-v2/run-eval-harness.mjs --cases benchmarks/qa-plan-v2/cases.json
//   node benchmarks/qa-plan-v2/run-eval-harness.mjs --judge-mode dispatch
//
// All options are forwarded to run-eval.mjs (--cases, --out, --concurrency, --judge-mode, --no-cleanup, --help).

import { spawnSync } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..')
const RUN_EVAL = resolve(REPO_ROOT, 'lib/eval-harness/run-eval.mjs')

const forwardedArgs = process.argv.slice(2)

const result = spawnSync(
  process.execPath,
  [RUN_EVAL, '--adapter', 'qa-plan-orchestrator', ...forwardedArgs],
  { cwd: REPO_ROOT, stdio: 'inherit', env: process.env },
)

process.exit(result.status ?? 1)
