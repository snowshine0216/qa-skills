// Pure: derive comparison-mode paths object from two plan paths + repoRoot. No fs I/O.
// Used by --compare-plans mode. Mirrors resolveInputs.mjs for the single-feature mode.
import { basename, extname, join } from 'node:path'

const ORCH_RE = /\/output\/qa-plan-orchestrator\/([^/]+)\//
const LABEL_SAFE_RE = /[^A-Za-z0-9._-]+/g

function labelForPath(planPath) {
  const m = planPath.match(ORCH_RE)
  if (m) return m[1]
  const base = basename(planPath)
  const stripped = base.replace(extname(base), '')
  return stripped || base
}

function slugify(label) {
  return label.replace(LABEL_SAFE_RE, '-')
}

export function resolvePlanPair(planAPath, planBPath, repoRoot) {
  if (typeof planAPath !== 'string' || !planAPath) {
    throw new Error('resolvePlanPair: planAPath must be a non-empty string')
  }
  if (typeof planBPath !== 'string' || !planBPath) {
    throw new Error('resolvePlanPair: planBPath must be a non-empty string')
  }
  if (typeof repoRoot !== 'string' || !repoRoot) {
    throw new Error('resolvePlanPair: repoRoot must be a non-empty string')
  }
  const labelA = labelForPath(planAPath)
  const labelB = labelForPath(planBPath)
  const runDirName = `${slugify(labelA)}__vs__${slugify(labelB)}`
  return {
    mode: 'compare-plans',
    planAPath,
    planBPath,
    labelA,
    labelB,
    runDir: join(repoRoot, 'output', 'qa-plan-gap-miner', 'compare', runDirName),
  }
}
