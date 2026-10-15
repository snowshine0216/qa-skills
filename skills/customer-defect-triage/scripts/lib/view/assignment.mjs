import { deriveRecentAssignment } from '../lifecycle/recentAssignment.mjs'
import { isStoryIssue } from './issue-kind.mjs'
import { isOperationalMember } from '../source/sourceMembership.mjs'
import { needsAttention, rowHumanLookedIn } from './attention.mjs'
import { AI_PROPOSED, ESCALATED, MOVED_OUT, NEEDS_REVIEW, NOT_ACTIVE } from './constants.mjs'
import { processorsOf } from './processed.mjs'

export const overlayOf = (row) => row?.recentAssignment ?? deriveRecentAssignment({
  row, command: row?.command, receipts: row?.receipts, now: row?.now,
})

export const primaryCategory = (row) => {
  if (row?.escalated) return ESCALATED
  if (!row?.unscheduled) return null
  if (row?.disposition === 'accepted') return AI_PROPOSED
  return rowHumanLookedIn(row) ? NOT_ACTIVE : NEEDS_REVIEW
}

export const isLiveRow = (row) => {
  const overlay = overlayOf(row)
  if (overlay?.visible) return true
  return row?.inTriage !== false && (primaryCategory(row) != null || row?.inTriage === true)
}

export const membershipLabel = (row) => {
  if (row?.movedOutOfScope) return MOVED_OUT
  return row?.inTriage === false && !overlayOf(row)?.visible ? NOT_ACTIVE : null
}

export const categoryOf = (row) => {
  if (row?.movedOutOfScope) return MOVED_OUT
  return overlayOf(row)?.presentation ?? primaryCategory(row) ?? NOT_ACTIVE
}

export const recentStateOf = (row) => overlayOf(row)?.visible ? overlayOf(row).presentation : null

export const POLICY_EXCEPTION = 'qe_poc_not_applicable_policy_exception'

export const assignmentPolicyOf = (row) => {
  if (row?.assignmentPolicy?.allowed === false) return Object.freeze({ ...row.assignmentPolicy })
  if (row?.movedOutOfScope) {
    return Object.freeze({
      allowed: false,
      code: 'moved_out_of_scope',
      reason: 'Moved out of the source projects — assignment is unavailable',
    })
  }
  if (!isOperationalMember(row)) {
    return Object.freeze({
      allowed: false,
      code: 'not_operational_member',
      reason: 'Assignment is unavailable for presentation-only candidates',
    })
  }
  if (membershipLabel(row) === NOT_ACTIVE && !needsAttention(row)) {
    return Object.freeze({
      allowed: false,
      code: 'not_active_triage',
      reason: 'Not active triage — ordinary assignment is unavailable',
    })
  }
  if (row?.escalated === true || row?.disposition === POLICY_EXCEPTION) {
    return Object.freeze({
      allowed: false,
      code: POLICY_EXCEPTION,
      reason: 'Escalated — no human or AI assign',
    })
  }
  if (isStoryIssue(row)) {
    return Object.freeze({
      allowed: false,
      code: 'story_channel_only',
      reason: 'Story — send to the channel only',
    })
  }
  if (processorsOf(row).length > 0) {
    return Object.freeze({
      allowed: false,
      code: 'rostered_qe_already_processed',
      reason: 'Rostered QE already processed — not proposal eligible',
    })
  }
  if (rowHumanLookedIn(row) && row?.disposition !== 'accepted') {
    return Object.freeze({
      allowed: false,
      code: 'human_already_processed',
      reason: 'Human already processed — assign not needed',
    })
  }
  return Object.freeze({ allowed: true, code: null, reason: null })
}

const originRefOf = (row, command) => command?.originProposalDecisionRef
  ?? row?.originProposalDecisionRef
  ?? row?.originProposalDecisionId
  ?? null

export const assignmentCommandOf = (row) => {
  const command = row?.assignmentCommand ?? row?.command
  if (!command) return null
  return Object.freeze({
    selectedAccountId: command.selectedAccountId ?? row?.currentAssignee?.accountId ?? null,
    state: command.state ?? null,
    actionKind: command.actionKind ?? null,
    commandId: command.commandId ?? row?.command?.commandId ?? null,
    originProposalDecisionRef: originRefOf(row, command),
    recordedOperator: command.recordedOperator ?? null,
    completedAt: command.completedAt ?? row?.command?.completedAt ?? null,
    overrideReason: command.overrideReason ?? null,
    assignmentReason: command.assignmentReason ?? null,
    assignmentNote: command.assignmentNote ?? null,
  })
}
