// Phase 1 of a unit commit (atomicUnitCommit.mjs's commitUnitLocked): produce the ONE
// validated canonical result.json the rest of the commit reads, by promoting the fenced
// attempt for the current generation (if there is one) and then reading + admitting
// canonical. Relocated from commitUnitLocked, which is the only caller.
//
// Everything here runs BEFORE the commit's first real write, so a rejection leaves the run
// dir byte-stable. The one exception is the promote copyFile, which is itself gated on the
// attempt validating first — see promoteFencedAttempt.
import { readdir, copyFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { unitResultPath, attemptResultPath, selectPromotableAttempt } from './unitContainer.mjs'
import { assessCommitResult, checkComponentAwareResult, throwIfRejected } from './commitResultValidation.mjs'

// Effect boundary: the commit's structural rejection, raised identically for a promotable
// attempt and for canonical. Both call sites built this Error by hand before, which is the
// kind of duplication that lets the two rejections drift apart in wording or `.code`.
function throwResultInvalid(path) {
  const err = new Error(`RESULT_INVALID: ${path} missing required status`)
  err.code = 'RESULT_INVALID'
  throw err
}

// Pure: the attempts/ directory listing reduced to candidate generation numbers. Anything
// that is not a positive integer is dropped — that covers `scratch/`, a stray `.DS_Store`
// (macOS drops one into every folder Finder visits; see unitContainer.mjs's listUnitDirNames
// for the same class of bug), `0`, and `1.5` alike. Presence of an actual result.json is a
// separate, I/O-bound question answered by presentAttemptGenerations.
export function parseAttemptGenerations(entryNames) {
  return entryNames.map(Number).filter((n) => Number.isInteger(n) && n >= 1)
}

// Bug fix (checklist-3 Task 3 / A8 scratch isolation regression, commit 02745767):
// buildExecutionRequests unconditionally mkdirs attempts/<gen>/scratch/ for EVERY
// dispatch, serial included — but the serial executor's manifest still points
// output_file at the CANONICAL result.json, never the attempt dir. That leaves a
// bare attempts/<gen>/ containing only scratch/, no result.json. A generation only
// counts as "present" when attempts/<gen>/result.json actually exists on disk — a
// scratch-only, not-yet-run attempt dir must never be promoted. Same guard
// commitBatch.mjs's classifyUnpromoted already applies via this identical
// attemptResultPath + existsSync check.
async function presentAttemptGenerations({ runDir, kind, unitId, containerDir }) {
  const entryNames = await readdir(join(containerDir, 'attempts')).catch(() => [])
  return parseAttemptGenerations(entryNames)
    .filter((n) => existsSync(attemptResultPath(runDir, kind, unitId, n)))
}

// Fenced promote: promote ONLY the current generation to canonical. A run with no attempts/
// falls through to the canonical path unchanged (back-compat with the serial executor);
// reason 'current_generation_absent' or 'no_attempts' leaves canonical as-is, and
// resolveCanonicalResult's read below surfaces RESULT_INVALID if canonical is also missing.
//
// Review follow-up (fix A4 review): the ATTEMPT's own result is validated BEFORE it is
// promoted to canonical. Previously copyFile ran unconditionally here, and only the
// (now-canonical) copy was read + validated further down — so a parallel-lane bad-evidence
// result mutated the canonical file an instant before its own rejection, visible to any
// other lane reading canonical in that window. Reading + checking pre-copy means a rejected
// attempt never touches canonical at all. This also hardens the pre-existing RESULT_INVALID
// check for free in this one branch (a promotable-but-structurally-invalid attempt now
// rejects before copyFile too) — the non-promoted branches (no attempts / stale generation)
// are untouched and still read+validate canonical exactly as before.
async function promoteFencedAttempt({ runDir, kind, unitId, generation, containerDir }) {
  const presentGenerations = await presentAttemptGenerations({ runDir, kind, unitId, containerDir })
  const decision = selectPromotableAttempt({ presentGenerations, currentGeneration: generation })
  if (!decision.promote) return

  const src = attemptResultPath(runDir, kind, unitId, decision.generation)
  const attemptResult = await readJson(src, null)
  const attemptCheck = assessCommitResult(attemptResult, kind)
  if (!attemptCheck.isValid) throwResultInvalid(src)
  if (attemptCheck.hasComponents) throwIfRejected(checkComponentAwareResult(attemptResult))
  await copyFile(src, unitResultPath(containerDir))
}

/**
 * Promote-then-read: returns the admitted canonical result plus the two facts the rest of
 * the commit derives from it — whether it carries component evidence, and the object-level
 * status an object commit mirrors onto the manifest and its object_end event (`undefined`
 * for a scenario, which has no such concept).
 *
 * Validated BEFORE any of the commit's own writes — a rejection here leaves the run dir
 * byte-stable (no manifest, meta, event, or usage write for this commit attempt).
 */
export async function resolveCanonicalResult({ runDir, kind, unitId, generation, containerDir }) {
  await promoteFencedAttempt({ runDir, kind, unitId, generation, containerDir })

  const canonicalPath = unitResultPath(containerDir)
  const result = await readJson(canonicalPath, null)
  const { hasComponents, isValid } = assessCommitResult(result, kind)
  if (!isValid) throwResultInvalid(canonicalPath)

  const componentCheck = hasComponents ? checkComponentAwareResult(result) : null
  if (componentCheck) throwIfRejected(componentCheck)

  return {
    result,
    hasComponents,
    objectStatus: kind === 'object' ? (hasComponents ? componentCheck.status : result.status) : undefined,
  }
}
