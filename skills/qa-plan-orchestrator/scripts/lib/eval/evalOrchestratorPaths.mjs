// Shared path/id constants for the eval orchestrator (Batch 4 extraction from
// run-eval-orchestrator.mjs). Single source of truth so every split-out module computes
// REPO_ROOT/SKILL_ROOT identically instead of re-deriving it from its own file location.
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// This module lives in scripts/lib/ — one directory deeper than the original
// run-eval-orchestrator.mjs (scripts/), hence the extra '..' to reach the same SKILL_ROOT.
const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
export const SKILL_ROOT = resolve(MODULE_DIR, '..', '..', '..')
export const REPO_ROOT = resolve(SKILL_ROOT, '..', '..')
export const DEFAULT_RESULTS_ROOT = join(REPO_ROOT, 'output', 'eval-harness', 'qa-plan-orchestrator')
export const DEFAULT_RUNS_ROOT = join(DEFAULT_RESULTS_ROOT, '_isolated-runs')
export const CASE_RUNNER_AGENT_NAME = 'qa-plan-eval-case-runner'
export const DEFAULT_PARALLEL_DISPATCH_THRESHOLD_MS = 2000
export const DEFAULT_AGENT_WAIT_TIMEOUT_MS = 30 * 60 * 1000
export const STATE_FILE = '.orchestrator-state.json'
export const CASE_STAGE_ID = 'phase_under_test'
export const CASE_RUNNER_AGENT_PATH = join(REPO_ROOT, '.github', 'agents', `${CASE_RUNNER_AGENT_NAME}.agent.md`)
export const LEGACY_EVAL_PATH = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'run-eval.mjs')
export const LEGACY_CASES_PATH = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'legacy-cases.json')

export function isPresentString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export function nowRunId() {
  return `run-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`
}
