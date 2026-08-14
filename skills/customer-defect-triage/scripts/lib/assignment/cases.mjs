import { createAssignmentCommand, hashAssignmentPayload, repairAssignmentComment, resumeAssignmentCommand } from './command.mjs'
import { ASSIGNMENT_MARKER, RECOVERY_MARKER, findValidMarker, normalizeOverrideReason } from './comment.mjs'
import { deadLeaseCase, liveLeaseCase } from './caseLease.mjs'
import {
  crashAfterCommentCase, deadOwnerUnresolvedWriteCase, serializePublicCase, staleFenceWriteCase,
} from './caseWrite.mjs'
import {
  FP, FRESH, PCHEN, YAOLLI, bad, commandOf, depsFor, fake, issue, loaded, marker, ok, payload,
  projections, request,
} from './harness.mjs'

const hashCase = () => {
  const first = hashAssignmentPayload(payload())
  return first === hashAssignmentPayload(payload())
    && first !== hashAssignmentPayload(payload({ selectedAccountId: PCHEN }))
    ? ok('hashed', { payloadHash: first }) : bad('hashed')
}

const conflictCase = async () => {
  const deps = depsFor(fake())
  await createAssignmentCommand(request(), projections(), deps)
  const conflict = await createAssignmentCommand(
    request({ selectedAccountId: PCHEN, overrideReason: 'capacity' }), projections(), deps,
  )
  return conflict.status === 409 ? ok('conflict') : bad('conflict')
}

const resumeCase = async () => {
  const seed = commandOf({ commandId: 'cmd-1' })
  const deps = depsFor(fake({ comments: [marker(seed)] }))
  const first = await createAssignmentCommand(request(), projections(), deps)
  const second = await createAssignmentCommand(request(), projections(), deps)
  return second.payloadHash === first.payloadHash && second.status !== 409 ? ok('resumed') : bad('resumed')
}

const pendingAssignee = { kind: 'assignee', accountId: YAOLLI, observedRevision: FRESH }
const run = (command, jira, extra = {}) => resumeAssignmentCommand(command, { ...depsFor(jira), ...extra })

const handlers = {
  'immutable-request-hash': hashCase,
  'same-id-conflict': conflictCase,
  'same-id-resume': resumeCase,
  'different-id-serialize': serializePublicCase,
  'lease-heartbeat-live': liveLeaseCase,
  'lease-dead-process': deadLeaseCase,
  'lease-stale-fence': staleFenceWriteCase,
  'crash-after-comment-post': crashAfterCommentCase,
  'dead-owner-unresolved-write': deadOwnerUnresolvedWriteCase,
  'flush-before-write': async () => {
    const jira = fake({ reread: issue('jira-prior-assignee') })
    await run(commandOf(), jira)
    return jira.writes.flushedBeforeAssignee > 0 ? ok('flush') : bad('flush')
  },
  'stale-source': async () => {
    const jira = fake({ reread: issue('jira-prior-assignee', FRESH) })
    const result = await run(commandOf(), jira)
    return result.status === 409 && jira.writes.assignee === 0 ? ok('stale') : bad('stale')
  },
  'assign-idempotent': async () => {
    const seed = commandOf()
    const jira = fake({ comments: [marker(seed)] })
    await run(seed, jira)
    return jira.writes.assignee === 0 && jira.writes.comment === 0 ? ok('idempotent') : bad('idempotent')
  },
  'marker-validation': () => {
    const seed = commandOf()
    const found = findValidMarker({
      comments: [{ id: 'x', author: { accountId: 'jira-service-account' }, body: ASSIGNMENT_MARKER }, marker(seed)],
      command: seed, serviceAccountId: 'jira-service-account',
    })
    return found?.id === 'c-1' ? ok('marker') : bad('marker')
  },
  'definitive-partial': async () => {
    const result = await run(
      { ...commandOf(), receipts: [pendingAssignee] },
      fake({ addCommentError: Object.assign(new Error('no'), { status: 400 }) }),
    )
    return result.state === 'assigned_comment_pending' ? ok(result.state) : bad(result.state)
  },
  'uncertain-partial': async () => {
    const first = await run(
      { ...commandOf(), receipts: [pendingAssignee] }, fake({ commentUncertain: true }),
    )
    const retry = fake({ comments: [] })
    await run(first, retry)
    return retry.writes.comment === 0 ? ok('uncertain') : bad('uncertain', { duplicateCommentWriteCount: 1 })
  },
  'two-hydration-terminal': async () => {
    const result = await run({
      ...commandOf(), state: 'assigned_comment_pending', commentOutcome: 'outcome_uncertain',
      requestedAt: '2026-08-14T11:00:00.000Z', deadlineAt: '2026-08-14T11:30:00.000Z',
      hydrations: [{ at: '2026-08-14T11:31:00.000Z', complete: true, markerFound: false }],
      receipts: [pendingAssignee],
    }, fake({ comments: [] }), { now: () => '2026-08-14T11:32:30.000Z', reconciliationIntervalMs: 60_000 })
    return result.state === 'assigned_comment_unconfirmed' ? ok(result.state) : bad(result.state)
  },
  'explicit-recovery': async () => {
    const seed = commandOf({
      commandId: 'cmd-repair-src', state: 'assigned_comment_unconfirmed',
      resumable: false, currentAssignee: YAOLLI,
    })
    const jira = fake({ comments: [] })
    const deps = depsFor(jira)
    deps.store.put(seed)
    const repaired = await repairAssignmentComment({
      commandId: seed.commandId, recoveryCommandId: 'cmd-repair-1',
      operatorAccountId: PCHEN, directoryVersion: loaded().version,
    }, deps)
    return repaired.completed && jira.writes.assignee === 0 && jira.writes.comment === 1
      ? ok('repair') : bad('repair')
  },
  'late-original': async () => {
    const seed = commandOf()
    const result = await run({
      ...seed, state: 'assigned_comment_unconfirmed', resumable: false, receipts: [pendingAssignee],
    }, fake({ comments: [
      marker(seed, RECOVERY_MARKER, { id: 'recovery-1', supersedesCommandId: seed.commandId }),
      marker(seed, ASSIGNMENT_MARKER, { id: 'late-original' }),
    ] }))
    return result.logicalMovementCount === 1 && result.health === 'late_original_after_recovery'
      ? ok('late')
      : bad('late', { duplicateLogicalMovementCount: result.logicalMovementCount > 1 ? 1 : 0 })
  },
  'reassignment-origin': async () => {
    const deps = depsFor(fake({ reread: issue(PCHEN, FRESH) }))
    deps.store.put({ ...commandOf({ commandId: 'cmd-1' }), state: 'completed', completed: true })
    const result = await createAssignmentCommand(request({
      commandId: 'cmd-reassign', actionKind: 'reassign', selectedAccountId: PCHEN,
      expectedSourceRevision: FRESH, priorCommandId: 'cmd-1', originProposalDecisionRef: FP,
      overrideReason: 'capacity', proposalDecisionFingerprint: null,
    }), { ...projections(), sourceRevision: FRESH }, deps)
    return result.originProposalDecisionRef === FP ? ok('reassign') : bad('reassign')
  },
  'override-enum': () => {
    try {
      normalizeOverrideReason({ selectedAccountId: PCHEN, originAccountId: YAOLLI, overrideReason: 'capacity' })
      normalizeOverrideReason({ selectedAccountId: YAOLLI, originAccountId: YAOLLI, overrideReason: null })
      return ok('override')
    } catch {
      return bad('override')
    }
  },
  'reread-only-success': async () => {
    const seed = commandOf()
    const result = await run(seed, fake({ comments: [marker(seed)] }))
    return result.completed && result.currentAssignee === YAOLLI ? ok('completed') : bad('completed')
  },
  'http-204-not-success': async () => {
    const result = await run(commandOf(), fake({ reread: issue('jira-prior-assignee') }))
    if (result.completed) return bad(result.state, { unreconciledSuccessCount: 1 })
    return result.state === 'assignment_reconciliation_required' ? ok(result.state) : bad(result.state)
  },
}

export const runAssignmentCase = async (item) => {
  const handler = handlers[item.kind]
  if (!handler) return bad(item.kind)
  try {
    return await handler()
  } catch {
    return bad(item.kind)
  }
}
