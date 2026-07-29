// The prune decision — PURE. Decides; never unlinks.
//
// Plan decision 10 rejected the archive-management UI and the soft-cap banner
// and kept exactly one deletion path: an operator typing a run id. "Never
// auto-delete" is enforced by there being NO REAPER — no timer, no threshold, no
// background sweep — rather than by a confirmation dialog someone can click
// through. Keeping the decision pure and separate from the unlink is the same
// idea one level down: the module that decides cannot be the module that
// destroys.
//
// TWO PROTECTED CASES, and one that follows from them.
//
//   IS_LATEST      publish.sh, qa-summary and parseQaPlan all resolve through the
//                  `latest` pointer. Deleting what it names leaves a dangling
//                  pointer that reads as a hard error at every one of them.
//   UNFINALIZED    the run is either LIVE (the median run is ~1.6 h and pauses at
//                  every SPAWN_MANIFEST, so a quiet directory is the normal state
//                  of a healthy run) or ABANDONED (in which case it IS the
//                  evidence this tool exists to surface). Both are refusals, and
//                  telling them apart needs a staleness clock this pure decision
//                  deliberately does not read.
//   LATEST_UNKNOWN no pointer, so the tool cannot PROVE the target is not the
//                  latest. Conservative by construction and free in practice: the
//                  only features on disk without a pointer are the ones whose
//                  runs never finalized, so every run in them is already refused.

export const PRUNE_REFUSAL = Object.freeze({
  NOT_FOUND: 'not_found',
  UNFINALIZED: 'unfinalized',
  IS_LATEST: 'is_latest',
  LATEST_UNKNOWN: 'latest_unknown',
  LATEST_MALFORMED: 'latest_malformed',
})

// A `latest` pointer is written as exactly `${runId}\n`, so any INTERIOR
// whitespace means the file is not what it claims to be.
//
// This refusal exists because of a real deletion. `readLatestPointer` only
// trims, so a pointer repaired with `>>` instead of `>` reads back as
// `"r2\nr1"`, which equals no run id — and the `latest === target` guard then
// let `prune --run-id r2` delete the very run the pointer named. The
// LATEST_UNKNOWN message tells operators to "restore the pointer", which is
// precisely the moment that typo happens.
//
// Refusing rather than taking the first line, deliberately: prune is the only
// destructive path in the tool, and a malformed pointer means the tool cannot
// PROVE which run is protected. Guessing correctly 99 times does not pay for
// deleting a baseline once.
const MALFORMED_POINTER_RE = /\s/

const text = (value) => String(value ?? '').trim()

function refuse(refusal, reason) {
  return { allowed: false, refusal, reason, runId: null, runDir: null }
}

/**
 * Pure: may this run directory be removed?
 *
 * `runs` is `listRuns()`'s shape — `{ runId, runDir, finalizedAt }` — so the
 * caller reads the disk once and this function reads nothing.
 *
 * Check order matters: UNFINALIZED is tested before the pointer checks so a run
 * that is both unfinalized and unpointed reports the run-specific fact rather
 * than the feature-wide one. The operator can act on the first; the second only
 * tells them the tool is being careful.
 */
export function planPrune({ runs = [], latestRunId = '', runId = '' } = {}) {
  const targetId = text(runId)
  const known = Array.isArray(runs) ? runs.filter((row) => row && typeof row === 'object') : []
  const target = known.find((row) => text(row.runId) === targetId && targetId !== '')

  if (!target) {
    return refuse(
      PRUNE_REFUSAL.NOT_FOUND,
      `no run directory named ${JSON.stringify(targetId)} exists for this feature; `
      + `on disk: ${known.map((row) => row.runId).join(', ') || '(none)'}`,
    )
  }

  if (!text(target.finalizedAt)) {
    return refuse(
      PRUNE_REFUSAL.UNFINALIZED,
      `${target.runId} never finalized, so it is either still in flight or abandoned — `
      + 'an abandoned run is the finding, not the debris',
    )
  }

  const latest = text(latestRunId)
  if (!latest) {
    return refuse(
      PRUNE_REFUSAL.LATEST_UNKNOWN,
      `this feature has no latest pointer, so ${target.runId} cannot be shown NOT to be the latest run; `
      + 'restore the pointer before pruning',
    )
  }

  if (MALFORMED_POINTER_RE.test(latest)) {
    return refuse(
      PRUNE_REFUSAL.LATEST_MALFORMED,
      `this feature's latest pointer holds ${JSON.stringify(latest)}, which is not a single run id, `
      + `so ${target.runId} cannot be shown NOT to be the latest run; rewrite the pointer with a single id`,
    )
  }

  if (latest === target.runId) {
    return refuse(
      PRUNE_REFUSAL.IS_LATEST,
      `${target.runId} is what the latest pointer names, and publish.sh, qa-summary and parseQaPlan all resolve through it`,
    )
  }

  return { allowed: true, refusal: null, reason: null, runId: target.runId, runDir: target.runDir ?? null }
}
