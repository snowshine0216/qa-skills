import { dirname, join } from 'node:path'
import { createJourneyJournal } from '../../../../../tools/knowledge-dashboard/lib/journeyJournal.mjs'
import { createEvaluationPromotionApplyAttempt } from './evaluationPromotionApplyAttempt.mjs'
import {
  createEvaluationPromotionApplyClaim,
  evaluationPromotionApplyIdentity,
} from './evaluationPromotionApplyClaim.mjs'
import { createEvaluationPromotionWorktreeFence } from './evaluationPromotionApplyFence.mjs'
import {
  ensureRealDirectory,
  publishGovernedTarget,
  readTargetDigest,
  syncDirectory,
} from './evaluationPromotionApplyFile.mjs'
import {
  EvaluationPromotionApplyError,
  inspectEvaluationPromotionApplyTarget,
  revalidateEvaluationPromotionEvidence,
} from './evaluationPromotionApplyIo.mjs'

const classified = (code, message, details = {}, retryable = false) => (
  new EvaluationPromotionApplyError(code, message, details, retryable)
)
const persistenceError = error => error instanceof EvaluationPromotionApplyError
  ? error
  : classified('APPLY_PERSISTENCE_FAILED', 'Evaluation promotion apply persistence failed', {
    reason: error.message,
  }, true)
const resultFor = (prepared, attemptId, status) => Object.freeze({
  status, attempt_id: attemptId, target_file: prepared.target_file,
  resulting_digest: prepared.resulting_digest,
})
const writeConflict = (observed, prepared, expected = prepared.original_digest) => classified(
  'APPLY_WRITE_CONFLICT', 'Governed target digest matches neither recorded apply state', {
    observed_digest: observed, base_digest: expected,
    resulting_digest: prepared.resulting_digest,
  }, false,
)
const activityFor = (prepared, attemptId) => Object.freeze({
  event_id: `journey:evaluation-promotion-apply:${attemptId}`,
  type: 'evaluation.promotion.applied-to-worktree', actor: 'evaluation-promotion-apply',
  summary: `Evaluation promotion ${prepared.promotion_id} applied to worktree`,
  attempt_id: attemptId, artifact_id: prepared.promotion_id,
  artifact_digest: prepared.resulting_digest, evidence_refs: [attemptId],
  application_state: 'applied-to-worktree',
})

const loserError = collision => {
  if (collision.state === 'live') {
    return classified('APPLY_IN_PROGRESS', 'Evaluation promotion apply is already in progress', {
      attempt_id: collision.safeOwner?.attempt_id ?? null, owner: collision.safeOwner,
    }, true)
  }
  return classified('APPLY_CLAIM_OWNER_UNVERIFIABLE', 'Evaluation promotion apply claim owner cannot be safely verified', {
    owner: collision.safeOwner, malformed: collision.malformed ?? false,
  }, false)
}

const acquireOrReconcile = async ({ claim, attempt, prepared }) => {
  for (let count = 0; count < 3; count += 1) {
    const collision = await claim.acquire()
    if (collision.acquired) return Object.freeze({ lease: collision, reconciled: null })
    if (collision.malformed) throw loserError(collision)
    if (collision.state === 'unverifiable') throw loserError(collision)
    const events = await attempt.read()
    const observed = await readTargetDigest(prepared)
    const expected = events[0]?.before_file_digest ?? collision.owner?.before_file_digest ?? prepared.original_digest
    if (![expected, prepared.resulting_digest].includes(observed)) {
      throw writeConflict(observed, prepared, expected)
    }
    if (collision.state === 'stale') {
      if (!await collision.reclaim()) continue
      continue
    }
    if (observed === prepared.resulting_digest) {
      return Object.freeze({
        lease: null,
        reconciled: resultFor(prepared, events[0]?.attempt_id ?? collision.safeOwner?.attempt_id ?? claim.identity.attempt_id, 'already-applied'),
      })
    }
    throw loserError(collision)
  }
  throw classified('APPLY_IN_PROGRESS', 'Evaluation promotion apply ownership changed during recovery', {
    attempt_id: claim.identity.attempt_id,
  }, true)
}

const runOwnedProtocol = async ({
  prepared, lease, attempt, journal, afterBoundary, markComplete, revalidateTarget,
}) => {
  const initialEvents = await attempt.read()
  let events = initialEvents
  if (events.some(event => event.phase === 'complete')) markComplete()
  if (events.length === 0) {
    events = await attempt.append('prepared', lease)
    await afterBoundary('prepared')
  }
  const expected = events[0].before_file_digest
  const observedAtStart = await readTargetDigest(prepared)
  if (![expected, prepared.resulting_digest].includes(observedAtStart)) {
    throw writeConflict(observedAtStart, prepared, expected)
  }
  const publishedNow = observedAtStart === expected
    ? await publishGovernedTarget({ prepared, expectedDigest: expected, lease, afterBoundary, revalidateTarget })
    : false
  const observedAfter = await readTargetDigest(prepared)
  if (observedAfter !== prepared.resulting_digest) throw writeConflict(observedAfter, prepared)
  if (!events.some(event => event.phase === 'worktree-written')) {
    if (!publishedNow) {
      await lease.assertOwned()
      await syncDirectory(dirname(prepared.target_file))
      await afterBoundary('target-directory-fsynced')
    }
    events = await attempt.append('worktree-written', lease)
    await afterBoundary('worktree-written')
  }
  await lease.assertOwned()
  await journal.append(activityFor(prepared, attempt.identity.attempt_id))
  await afterBoundary('activity-appended')
  if (!events.some(event => event.phase === 'complete')) {
    await attempt.append('complete', lease)
    markComplete()
    await afterBoundary('complete')
  }
  return resultFor(
    prepared, attempt.identity.attempt_id,
    observedAtStart === prepared.resulting_digest ? 'already-applied' : 'applied-to-worktree',
  )
}

const assertOtherTarget = async ({ prepared, otherTarget }) => {
  const observed = await readTargetDigest({
    target_file: otherTarget.path,
    canonical_target_root: prepared.canonical_target_root,
  })
  if (observed !== otherTarget.digest) {
    throw classified('APPLY_WRITE_CONFLICT', 'Other governed suite changed after apply preparation', {
      observed_digest: observed, base_digest: otherTarget.digest,
    })
  }
}

const assertTargetIdentity = async ({ prepared, targetIdentity, otherTarget }) => {
  const observed = await inspectEvaluationPromotionApplyTarget(targetIdentity.root)
  if (observed.canonical !== targetIdentity.root || observed.branch !== targetIdentity.branch
    || observed.head !== targetIdentity.head || observed.gitDir !== targetIdentity.gitDir
    || prepared.canonical_target_root !== targetIdentity.root
    || prepared.branch !== observed.branch || prepared.target_file !== targetIdentity.path
    || join(observed.canonical, targetIdentity.relative) !== targetIdentity.path) {
    throw classified('APPLY_TARGET_UNSAFE', 'Worktree identity changed after apply preparation')
  }
  await readTargetDigest(prepared)
  await assertOtherTarget({ prepared, otherTarget })
}

const executeFencedProtocol = async ({ prepared, stateRoot, targetIdentity, otherTarget }, {
  claimOptions, attemptOptions, journeyOptions, worktreeLease,
  afterBoundary = async () => {},
} = {}) => {
  let lease = null
  let releaseNeeded = false
  let releaseBoundaryObserved = false
  let result
  let error
  try {
    const journalRoot = await ensureRealDirectory(join(stateRoot, 'journal'))
    const journal = createJourneyJournal(journalRoot, journeyOptions)
    await journal.preflight()
    const claim = await createEvaluationPromotionApplyClaim({ stateRoot, prepared }, claimOptions)
    const attempt = await createEvaluationPromotionApplyAttempt({ stateRoot, prepared }, attemptOptions)
    const acquired = await acquireOrReconcile({ claim, attempt, prepared })
    if (acquired.reconciled) return acquired.reconciled
    lease = acquired.lease
    const protocolLease = Object.freeze({
      owner: lease.owner,
      assertOwned: async () => {
        await lease.assertOwned()
        await worktreeLease.assertOwned()
      },
    })
    await afterBoundary('claim-published')
    try {
      result = await runOwnedProtocol({
        prepared, lease: protocolLease, attempt, journal, afterBoundary,
        revalidateTarget: () => assertTargetIdentity({ prepared, targetIdentity, otherTarget }),
        markComplete: () => { releaseNeeded = true },
      })
    } catch (caught) {
      error = persistenceError(caught)
      if (error.code === 'APPLY_WRITE_CONFLICT') releaseNeeded = true
    }
  } catch (caught) {
    error = persistenceError(caught)
  } finally {
    if (lease && releaseNeeded) {
      try {
        const released = await lease.release()
        if (!released) throw new Error('Apply claim token no longer owns the claim')
        releaseBoundaryObserved = true
        await afterBoundary('claim-removal')
      } catch (caught) {
        try { await lease.release() } catch { /* the original cleanup failure remains authoritative */ }
        if (!error) error = persistenceError(caught)
      }
    }
  }
  if (error) throw error
  if (releaseNeeded && !releaseBoundaryObserved) {
    throw classified('APPLY_PERSISTENCE_FAILED', 'Evaluation promotion apply claim removal was not observed', {}, true)
  }
  return result
}

export const executeEvaluationPromotionApply = async (context, {
  fenceOptions, ...protocolOptions
} = {}) => {
  const attemptId = evaluationPromotionApplyIdentity(context.prepared).attempt_id
  const fence = await createEvaluationPromotionWorktreeFence({
    targetIdentity: context.targetIdentity, attemptId,
  }, fenceOptions)
  const lease = await fence.acquire()
  let result
  let error
  try {
    await lease.assertOwned()
    await assertTargetIdentity(context)
    await protocolOptions.afterBoundary?.('before-state-effects')
    await revalidateEvaluationPromotionEvidence(context)
    await assertTargetIdentity(context)
    result = await executeFencedProtocol(context, { ...protocolOptions, worktreeLease: lease })
  } catch (caught) { error = caught }
  try {
    if (!await lease.release()) throw persistenceError(new Error('Worktree mutation fence token no longer owns the lock'))
  } catch (caught) {
    if (!error) error = persistenceError(caught)
  }
  if (error) throw error
  return result
}
