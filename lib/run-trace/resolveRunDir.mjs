// Composition: main root + registry + resolution decision -> one run directory.
//
// This is the single seam every writer goes through (run.sh via cli/resolveRunDir.mjs,
// node via runStateIO.resolveDefaultRunDir), and the single seam every reader
// goes through (publish.sh, qa-summary) via resolveLatestRunDir.
//
// Synchronous for the reason given in runRegistry.mjs: one implementation of
// the rules, callable from the synchronous phase-dispatch path.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { resolveMainRepoRoot } from './paths.mjs'
import { isManagedCheckout } from './managedCheckout.mjs'
import { featureRootFor, runDirFor, runsRootFor } from './layout.mjs'
import { listRuns, mintRunDir, readLatestPointer } from './runRegistry.mjs'
import { decideRunResolution, formatRefusal } from './runResolution.mjs'

export class RunResolutionError extends Error {
  constructor(message, code) {
    super(message)
    this.name = 'RunResolutionError'
    this.code = code
  }
}

function resolveOverride(env, overrideEnvVar) {
  if (!overrideEnvVar) return ''
  return String(env?.[overrideEnvVar] || '').trim()
}

export function resolveRunDir({
  skill,
  feature,
  resume = false,
  runId = '',
  policy = 'strict',
  mainRoot,
  env = process.env,
  overrideEnvVar = '',
  now = () => new Date().toISOString(),
  newRunKey = randomUUID,
} = {}) {
  // An explicit run dir names a directory outright, so it can neither collide
  // with nor clobber a managed run — the refusal rules do not apply to it.
  const override = resolveOverride(env, overrideEnvVar)
  if (override) {
    const runDir = resolve(override)
    mkdirSync(runDir, { recursive: true })
    return { action: 'override', runDir, runId: '', mainRoot: mainRoot || '' }
  }

  const root = mainRoot || resolveMainRepoRoot({ env })
  if (isManagedCheckout(root)) {
    throw new Error(
      `MAIN_ROOT_MANAGED_CHECKOUT: ${root} is a managed clone, not the primary checkout. ` +
      'Set QA_SKILLS_MAIN_ROOT to the primary Git checkout.'
    )
  }
  const runsRoot = runsRootFor(root, skill, feature)
  const { runs, error: listError } = listRuns({ runsRoot })
  const decision = decideRunResolution({ runs, listError, resume, runId, policy })

  if (decision.action === 'refuse') {
    throw new RunResolutionError(formatRefusal(decision, { skill, feature }), decision.code)
  }

  if (decision.action === 'reuse') {
    const runDir = runDirFor(root, skill, feature, decision.runId)
    mkdirSync(runDir, { recursive: true })
    return { action: 'reuse', runDir, runId: decision.runId, mainRoot: root }
  }

  const minted = mintRunDir({ runsRoot, startedAt: now(), runKey: newRunKey() })
  return { action: 'mint', runDir: minted.runDir, runId: minted.runId, mainRoot: root }
}

function newestFinalized(runs) {
  const finalized = runs.filter((run) => run.finalizedAt)
  return finalized.length ? finalized[finalized.length - 1] : null
}

// READ path, given an output root directly. Consumers that already compute
// `<repo>/output/qa-plan-orchestrator` for their own reasons (qa-summary's
// configurable `planner_run_root`, publish.sh) call this so only the LEAF
// resolution changes and their root logic stays theirs.
//
// Never mints, never refuses: a consumer asking "where is this feature's plan"
// gets an answer or an empty string, never an exception.
//
// The flat fallback keeps those consumers working against a tree that has not
// been migrated yet; it stops matching on its own once migration runs.
//
// THE ONE PLACE listRuns's `error` IS DELIBERATELY DROPPED, here and in
// resolveLatestRunDir below. The contract with publish.sh and qa-summary's
// resolvePlannerArtifact is one path on stdout, with no channel to report a
// fault on, and both already fall back further when the answer is empty. The
// cost is bounded and visible: a blinded read ends in "plan not found" at the
// consumer, not in a clean board or a forked run. Widening it means changing
// this function's return shape and both consumers' — a separate change, and one
// with a real argument on the other side.
export function resolveLatestRunDirIn({ outputRoot, feature }) {
  const featureRoot = join(outputRoot, feature)
  const runsRoot = join(featureRoot, 'runs')
  const { runs } = listRuns({ runsRoot })

  let pointer = ''
  try {
    pointer = readFileSync(join(featureRoot, 'latest'), 'utf8').trim()
  } catch {
    pointer = ''
  }
  if (pointer && runs.some((run) => run.runId === pointer)) return join(runsRoot, pointer)

  const fallback = newestFinalized(runs) || (runs.length ? runs[runs.length - 1] : null)
  if (fallback) return fallback.runDir

  return existsSync(featureRoot) ? featureRoot : ''
}

// Same read contract, and the same deliberate drop of listRuns's error — see
// resolveLatestRunDirIn above.
export function resolveLatestRunDir({ skill, feature, mainRoot, env = process.env } = {}) {
  const root = mainRoot || resolveMainRepoRoot({ env })
  const { runs } = listRuns({ runsRoot: runsRootFor(root, skill, feature) })

  const pointer = readLatestPointer({ mainRoot: root, skill, feature })
  if (pointer && runs.some((run) => run.runId === pointer)) {
    return runDirFor(root, skill, feature, pointer)
  }

  const fallback = newestFinalized(runs) || (runs.length ? runs[runs.length - 1] : null)
  if (fallback) return fallback.runDir

  const flat = featureRootFor(root, skill, feature)
  return existsSync(flat) ? flat : ''
}
