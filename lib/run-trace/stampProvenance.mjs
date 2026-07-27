// Provenance stamping applied to a run.json object — the I/O-reading half of
// provenance.mjs. Kept separate so the shaping stays pure and table-testable.
//
// Both ends are stamped (phase0 and phase7) because VERSION is a range, not a
// point: it bumps several times a day and non-monotonically, and BCIN-8194's
// 08:46 -> 13:23 run straddled three bumps on 2026-07-24 alone.
//
// Neither function throws. Provenance is metadata about a run; failing to read
// VERSION must degrade the stamp to null, never fail the run that carries it.
import { basename, dirname } from 'node:path'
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
export function describeManagedRun(runDir) {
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
export function pointLatestAtRun(runDir) {
  const managed = describeManagedRun(runDir)
  if (!managed) return null
  writeLatestPointer(managed)
  return managed
}
