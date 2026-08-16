import { sha256 } from '../sha256.mjs'
import { canonicalJson } from '../canonical-json.mjs'
import { findEligibleCandidate } from '../owner/rosterPolicy.mjs'
import { freezeOperatorSnapshot, repairOperatorCommand, resumeOperatorCommand } from '../operator/snapshot.mjs'
import { normalizeOverrideReason, originAccountId } from './comment.mjs'
import { withIssueLease } from './lease.mjs'
import { executeAssignmentWrites } from './mutation.mjs'
import { applyRepairComment } from './recovery.mjs'

const PAYLOAD_KEYS = Object.freeze([
  'issueKey', 'actionKind', 'selectedAccountId', 'expectedSourceRevision',
  'rosterPolicyVersion', 'operatorAccountId', 'directoryVersion', 'overrideReason',
  'proposalDecisionFingerprint', 'priorCommandId', 'originProposalDecisionRef',
])

export const hashAssignmentPayload = (payload) => sha256(canonicalJson(
  Object.fromEntries(PAYLOAD_KEYS.map((key) => [key, payload[key] ?? null])),
))

const clock = (deps) => (deps?.now ?? (() => new Date().toISOString()))()

const persist = (command, deps) => {
  deps.store?.put(command)
  return command
}

const bindPayload = (request, projections, snapshot, overrideReason, origin) => {
  const reassign = request.actionKind === 'reassign'
  const fingerprint = request.proposalDecisionFingerprint ?? projections.proposalDecision?.fingerprint ?? null
  return {
    issueKey: request.issueKey,
    actionKind: request.actionKind ?? 'assign',
    selectedAccountId: request.selectedAccountId,
    expectedSourceRevision: request.expectedSourceRevision,
    rosterPolicyVersion: request.rosterPolicyVersion,
    operatorAccountId: snapshot.accountId,
    directoryVersion: snapshot.directoryVersion,
    overrideReason,
    proposalDecisionFingerprint: reassign ? null : fingerprint,
    priorCommandId: reassign ? request.priorCommandId ?? null : null,
    originProposalDecisionRef: reassign ? origin.originProposalDecisionRef : null,
    originAccountId: origin.originAccountId ?? null,
  }
}

const requireEligible = (request, projections, deps) => {
  if (!deps.rosterPolicy) return
  const eligible = findEligibleCandidate(
    deps.rosterPolicy, request.selectedAccountId, clock(deps),
    { project: projections.project, issueKey: request.issueKey },
  )
  if (!eligible) throw new Error('Selected account is not roster-eligible')
}

const resolveOrigin = (request, projections, deps) => {
  if (request.actionKind !== 'reassign') {
    return {
      originAccountId: originAccountId(projections.proposalDecision),
      originProposalDecisionRef: request.proposalDecisionFingerprint
        ?? projections.proposalDecision?.fingerprint ?? null,
    }
  }
  const prior = deps.store?.get(request.priorCommandId)
  if (!prior?.completed) throw new Error('Reassignment requires a completed prior command')
  return {
    originAccountId: prior.originAccountId ?? null,
    originProposalDecisionRef: prior.originProposalDecisionRef ?? request.originProposalDecisionRef ?? null,
  }
}

const requestedCommand = (request, payload, snapshot, deps) => {
  const now = clock(deps)
  return {
    commandId: request.commandId,
    payloadHash: hashAssignmentPayload(payload),
    actionKind: payload.actionKind,
    state: 'requested',
    issueKey: request.issueKey,
    selectedAccountId: request.selectedAccountId,
    expectedSourceRevision: request.expectedSourceRevision,
    rosterPolicyVersion: payload.rosterPolicyVersion,
    overrideReason: payload.overrideReason,
    proposalDecisionFingerprint: payload.proposalDecisionFingerprint,
    originProposalDecisionRef: payload.originProposalDecisionRef ?? payload.proposalDecisionFingerprint,
    originAccountId: payload.originAccountId ?? null,
    priorCommandId: payload.priorCommandId,
    assignmentReason: request.assignmentReason ?? null,
    assignmentNote: request.assignmentNote ?? null,
    mentionNames: request.mentionNames ?? null,
    operatorSnapshot: snapshot,
    completed: false,
    resumable: true,
    assignmentCommand: { selectedAccountId: request.selectedAccountId },
    currentAssignee: null,
    receipts: [],
    requestedAt: now,
    deadlineAt: new Date(Date.parse(now) + (deps.commandDeadlineMs ?? 60_000)).toISOString(),
  }
}

const recordOutcome = (request, snapshot, origin, command, deps) => {
  if (typeof deps.appendOutcome !== 'function' || !request.assignmentReason) return
  deps.appendOutcome({
    at: command.requestedAt,
    issueKey: request.issueKey,
    actorAccountId: snapshot.accountId,
    selectedAccountId: request.selectedAccountId,
    assignmentReason: request.assignmentReason,
    assignmentNote: request.assignmentNote ?? null,
    proposal: origin.originAccountId ?? null,
    commandId: request.commandId,
  })
}

export const resumeAssignmentCommand = async (command, deps = {}) => {
  if (deps.accountId && command.operatorSnapshot
    && deps.accountId !== command.operatorSnapshot.accountId) {
    throw new Error('Same-command operator substitution is rejected')
  }
  return withIssueLease(command, deps, (leased) => executeAssignmentWrites(command, leased))
}

export const createAssignmentCommand = async (request, projections, deps) => {
  const snapshot = freezeOperatorSnapshot({
    directory: deps.directory,
    approval: deps.approval,
    directoryBytes: deps.directoryBytes,
    accountId: request.operatorAccountId,
    directoryVersion: request.directoryVersion,
  })
  const origin = resolveOrigin(request, projections, deps)
  const overrideReason = normalizeOverrideReason({
    selectedAccountId: request.selectedAccountId,
    originAccountId: origin.originAccountId,
    overrideReason: request.overrideReason,
  })
  requireEligible(request, projections, deps)
  const payload = bindPayload(request, projections, snapshot, overrideReason, origin)
  const payloadHash = hashAssignmentPayload(payload)
  const existing = deps.store?.get(request.commandId)
  if (existing) {
    if (existing.payloadHash !== payloadHash) {
      return {
        commandId: request.commandId, payloadHash: existing.payloadHash,
        status: 409, state: 'conflict', completed: false,
      }
    }
    return resumeAssignmentCommand(existing, deps)
  }
  const command = persist(requestedCommand(request, payload, snapshot, deps), deps)
  recordOutcome(request, snapshot, origin, command, deps)
  return resumeAssignmentCommand(command, deps)
}

export const repairAssignmentComment = async (request, deps) => {
  const original = deps.store?.get(request.commandId)
  if (!original) throw new Error('Assignment command not found')
  if (request.accountId) {
    resumeOperatorCommand({ [request.commandId]: original }, {
      commandId: request.commandId, accountId: request.accountId,
    })
  }
  const repaired = repairOperatorCommand({ [request.commandId]: original }, {
    commandId: request.commandId,
    directory: deps.directory,
    approval: deps.approval,
    directoryBytes: deps.directoryBytes,
    accountId: request.operatorAccountId,
    directoryVersion: request.directoryVersion,
  })
  const next = await withIssueLease(original, deps, (leased) =>
    applyRepairComment(original, repaired.record.repair, request, leased))
  return persist(next, deps)
}
