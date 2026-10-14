// Phase 1 of a unit commit (atomicUnitCommit.mjs's commitUnitLocked): produce the ONE
// validated canonical result.json the rest of the commit reads, by promoting the fenced
// attempt for the current generation (if there is one) and then reading + admitting
// canonical. Relocated from commitUnitLocked, which is the only caller.
//
// Everything here runs BEFORE the commit's first real write, so a rejection leaves the run
// dir byte-stable. The one exception is the atomic canonical promotion, which is itself
// gated on the attempt validating first — see promoteFencedAttempt.
import { readdir, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { unitResultPath, attemptResultPath, selectPromotableAttempt } from './unitContainer.mjs'
import { assessCommitResult, checkComponentAwareResult, throwIfRejected } from './commitResultValidation.mjs'
import { preflightBehavioralCandidates } from '../exploration/behavioralCandidateEvidence.mjs'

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

// buildExecutionRequests creates attempts/<gen>/scratch/ before every managed dispatch.
// Managed serial and parallel requests now both book attempts/<gen>/result.json, while
// legacy direct callers may still book canonical. A generation counts as present only
// when its result.json exists; a scratch-only, not-yet-run attempt is never promotable.
// commitBatch.mjs's classifyUnpromoted applies the same exact existence predicate.
async function presentAttemptGenerations({ runDir, kind, unitId, containerDir }) {
  const entryNames = await readdir(join(containerDir, 'attempts')).catch(() => [])
  return parseAttemptGenerations(entryNames)
    .filter((n) => existsSync(attemptResultPath(runDir, kind, unitId, n)))
}

// Fenced promote: promote ONLY the current generation to canonical. A run with no attempts/
// falls through to canonical unchanged for legacy direct/manual callers;
// reason 'current_generation_absent' or 'no_attempts' leaves canonical as-is, and
// resolveCanonicalResult's read below surfaces RESULT_INVALID if canonical is also missing.
//
// Review follow-up (fix A4 review): the ATTEMPT's own result is validated BEFORE it is
// promoted to canonical. A bad-evidence attempt must never mutate the canonical file before
// its own rejection. The validated in-memory document remains authoritative after its
// atomic promotion; rereading canonical would let an abandoned writer substitute stale
// bytes between promotion and admission. This also hardens the pre-existing RESULT_INVALID
// check for free in this one branch (a promotable-but-structurally-invalid attempt now
// rejects before promotion too) — the non-promoted branches (no attempts / stale generation)
// are untouched and still read+validate canonical exactly as before.
async function promoteFencedAttempt({
  runDir, kind, unitId, generation, containerDir, outputPath, sessionOwnerDir,
}) {
  const canonicalPath = unitResultPath(containerDir)
  const currentAttemptPath = attemptResultPath(runDir, kind, unitId, generation)
  if (outputPath === canonicalPath) return null
  if (outputPath !== undefined && outputPath !== currentAttemptPath) {
    const error = new Error(
      `BOOKED_OUTPUT_PATH_MISMATCH: ${kind} ${unitId} generation ${generation} booked unsupported output ${outputPath}`,
    )
    error.code = 'BOOKED_OUTPUT_PATH_MISMATCH'
    throw error
  }
  const presentGenerations = await presentAttemptGenerations({ runDir, kind, unitId, containerDir })
  const decision = selectPromotableAttempt({ presentGenerations, currentGeneration: generation })
  if (outputPath === currentAttemptPath && !decision.promote) {
    const error = new Error(
      `BOOKED_OUTPUT_MISSING: ${kind} ${unitId} generation ${generation} booked ${currentAttemptPath}, but it is absent`,
    )
    error.code = 'BOOKED_OUTPUT_MISSING'
    throw error
  }
  if (!decision.promote) return null

  const src = attemptResultPath(runDir, kind, unitId, decision.generation)
  const attemptResult = await readJson(src, null)
  const attemptCheck = assessCommitResult(attemptResult, kind)
  if (!attemptCheck.isValid) throwResultInvalid(src)
  if (attemptCheck.hasComponents) throwIfRejected(checkComponentAwareResult(attemptResult))
  const preflight = await preflightBehavioralCandidates({
    runDir, kind, unitId, generation, containerDir, admittedPath: src,
    result: attemptResult, sessionOwnerDir,
  })
  const admittedStat = await stat(src)
  await writeJsonAtomic(unitResultPath(containerDir), attemptResult)
  return {
    result: attemptResult,
    admittedPath: src,
    admittedCompletedAt: new Date(admittedStat.mtimeMs).toISOString(),
    ...preflight,
  }
}

/**
 * Promote-and-admit: returns the admitted result plus the two facts the rest of
 * the commit derives from it — whether it carries component evidence, and the object-level
 * status an object commit mirrors onto the manifest and its object_end event (`undefined`
 * for a scenario, which has no such concept).
 *
 * Validated BEFORE any of the commit's own writes — a rejection here leaves the run dir
 * byte-stable (no manifest, meta, event, or usage write for this commit attempt).
 */
export async function resolveCanonicalResult({
  runDir, kind, unitId, generation, containerDir, outputPath, sessionOwnerDir,
}) {
  const promoted = await promoteFencedAttempt({
    runDir, kind, unitId, generation, containerDir, outputPath, sessionOwnerDir,
  })

  const canonicalPath = unitResultPath(containerDir)
  const result = promoted?.result ?? await readJson(canonicalPath, null)
  const { hasComponents, isValid } = assessCommitResult(result, kind)
  if (!isValid) throwResultInvalid(canonicalPath)

  const componentCheck = hasComponents ? checkComponentAwareResult(result) : null
  if (componentCheck) throwIfRejected(componentCheck)

  const preflight = promoted ?? await preflightBehavioralCandidates({
    runDir, kind, unitId, generation, containerDir, admittedPath: canonicalPath,
    result, sessionOwnerDir,
  })

  const admitted = promoted ? {
    admittedPath: promoted.admittedPath,
    admittedCompletedAt: promoted.admittedCompletedAt,
  } : {
    admittedPath: canonicalPath,
    admittedCompletedAt: new Date((await stat(canonicalPath)).mtimeMs).toISOString(),
  }

  return {
    result,
    hasComponents,
    objectStatus: kind === 'object' ? (hasComponents ? componentCheck.status : result.status) : undefined,
    behavioralAuthority: preflight.behavioralAuthority,
    behavioralEvidence: preflight.behavioralEvidence,
    ...admitted,
  }
}
