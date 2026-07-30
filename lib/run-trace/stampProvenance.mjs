// Provenance stamping applied to a run.json object — the I/O-reading half of
// provenance.mjs. Kept separate so the shaping stays pure and table-testable.
//
// Both ends are stamped (phase0 and phase7) because VERSION is a range, not a
// point: it bumps several times a day and non-monotonically, and BCIN-8194's
// 08:46 -> 13:23 run straddled three bumps on 2026-07-24 alone.
//
// Neither function throws. Provenance is metadata about a run; failing to read
// VERSION must degrade the stamp to null, never fail the run that carries it.
import { basename, dirname, isAbsolute, resolve } from 'node:path'
import { buildFinalizeProvenance, buildStartProvenance } from './provenance.mjs'
import { readGitSha, readVersion, collectFlags } from './repoFacts.mjs'
import { writeLatestPointer } from './runRegistry.mjs'

export function stampStartProvenance(run, { mainRoot, argv = [], flags } = {}) {
  const stamped = buildStartProvenance({
    version: readVersion(mainRoot),
    gitSha: readGitSha(mainRoot),
    flags: flags ?? collectFlags(argv),
  })
  return Object.assign(run, stamped)
}

export function stampFinalizeProvenance(run, { mainRoot } = {}) {
  const stamped = buildFinalizeProvenance({
    versionAtStart: run?.version_at_start ?? null,
    version: readVersion(mainRoot),
  })
  return Object.assign(run, stamped)
}

// A run dir is `<main>/output/<skill>/<feature>/runs/<run-id>`. Anything else —
// an FQPO_RUN_DIR override, a pre-migration flat directory, an eval sandbox —
// is not a managed run and must not claim the feature's `latest` pointer.
//
// A RELATIVE path is one of those "anything else" cases. Decomposition is path
// algebra: same input, same answer, no cwd — so there is nothing here to resolve
// a relative path against, and the walk would report `dirname('output')` === '.'
// as the main root. That is not a root but the absence of one dressed as an
// answer, and every layout consumer rejects it as INVALID_LAYOUT_ROOT three
// frames down, naming the derived '.' rather than the path that produced it.
//
// Resolving instead of refusing would make this function's answer depend on the
// caller's cwd, which is exactly what a decomposition must not do. Callers that
// touch the disk resolve first — collectRunInputs and pointLatestAtRun both do.
export function describeManagedRun(runDir) {
  return describeRunLayout(runDir).managed
}

const MANAGED_LAYOUT = '<main-root>/output/<skill>/<feature>/runs/<run-id>'

/**
 * `{ managed, reason }` — the decomposition AND, when it fails, why.
 *
 * describeManagedRun is a thin adapter over this, so the two views cannot
 * disagree about one directory. That matters because the null answer is acted
 * on by SKIPPING work — `pointLatestAtRun` skips the pointer, `generateRunReport`
 * skips the durable record — and a skip with no reason attached is
 * indistinguishable from a skip that was intended. The relative-path bug reached
 * production as a missing durable record rather than a crash for exactly that
 * reason.
 *
 * THE THREE REASONS ARE KEPT APART because they call for different responses. A
 * relative path is a caller mistake to fix at the call site. A directory whose
 * parent is not `runs/` is a pre-migration flat run to migrate. A directory with
 * no `output/` above it is an FQPO_RUN_DIR override or an eval sandbox, working
 * exactly as intended — the one case where the skip needs no action at all.
 *
 * Every reason names the DIRECTORY as well as the rule, because a reason read out
 * of a log three frames from its call site must identify the input to change.
 * Still pure, still cwd-free: see describeManagedRun's own header.
 */
export function describeRunLayout(runDir) {
  const unmanaged = (mismatch) => ({
    managed: null,
    reason: `${runDir} is not a managed run directory (${MANAGED_LAYOUT}): ${mismatch}.`,
  })

  if (!isAbsolute(String(runDir ?? ''))) {
    return unmanaged('the path is relative, so there is no root to derive — resolve it before decomposing')
  }
  const runId = basename(runDir)
  const runsRoot = dirname(runDir)
  if (basename(runsRoot) !== 'runs') return unmanaged("its parent directory is not named 'runs'")
  const featureRoot = dirname(runsRoot)
  const skillRoot = dirname(featureRoot)
  const outputRoot = dirname(skillRoot)
  if (basename(outputRoot) !== 'output') return unmanaged("there is no 'output' directory above its runs/ parent")
  return {
    managed: { runId, feature: basename(featureRoot), skill: basename(skillRoot), mainRoot: dirname(outputRoot) },
    reason: null,
  }
}

// Called only at finalize — that is the whole contract of the pointer. A run
// that never finalizes never becomes `latest`, so a read consumer can never
// land on a half-written plan.
//
// Resolved here rather than pushed onto describeManagedRun, which must stay a
// cwd-free decomposition. This function already writes to disk, so cwd is
// legitimately part of its input — and without the resolve a relative runDir
// would decompose to null and skip the pointer SILENTLY, which reads as "this
// run was an FQPO_RUN_DIR override" rather than "the path was relative".
export function pointLatestAtRun(runDir) {
  const managed = describeManagedRun(resolve(String(runDir ?? '')))
  if (!managed) return null
  writeLatestPointer(managed)
  return managed
}
