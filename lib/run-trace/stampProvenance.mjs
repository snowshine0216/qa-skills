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
  if (!isAbsolute(String(runDir ?? ''))) return null
  const runId = basename(runDir)
  const runsRoot = dirname(runDir)
  if (basename(runsRoot) !== 'runs') return null
  const featureRoot = dirname(runsRoot)
  const skillRoot = dirname(featureRoot)
  const outputRoot = dirname(skillRoot)
  if (basename(outputRoot) !== 'output') return null
  return { runId, feature: basename(featureRoot), skill: basename(skillRoot), mainRoot: dirname(outputRoot) }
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
