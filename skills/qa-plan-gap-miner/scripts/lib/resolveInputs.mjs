// Pure: derive the canonical paths object from issueKey + repoRoot. No fs I/O.
// AC-P0-1. See OQ-6 in plan §0 — re-runs every invocation; no caching.
import { join } from 'node:path'

export function resolveInputs(issueKey, repoRoot) {
  if (typeof issueKey !== 'string' || !issueKey) {
    throw new Error('resolveInputs: issueKey must be a non-empty string')
  }
  if (typeof repoRoot !== 'string' || !repoRoot) {
    throw new Error('resolveInputs: repoRoot must be a non-empty string')
  }
  return {
    issueKey,
    planPath: join(repoRoot, 'output', 'qa-plan-orchestrator', issueKey, 'qa_plan_final.md'),
    defectsPath: join(repoRoot, 'output', 'defects-analysis', issueKey, `${issueKey}_REPORT_FINAL.md`),
    ledgerPath: join(repoRoot, 'output', 'qa-plan-orchestrator', issueKey, `coverage_ledger_${issueKey}.md`),
    knowledgeDir: join(repoRoot, 'knowledge', 'cross_functional'),
    runDir: join(repoRoot, 'output', 'qa-plan-gap-miner', issueKey),
  }
}
