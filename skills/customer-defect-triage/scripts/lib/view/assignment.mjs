import { deriveRecentAssignment } from '../lifecycle/recentAssignment.mjs'
import { AI_PROPOSED, ESCALATED, NEEDS_REVIEW, NOT_ACTIVE } from './constants.mjs'

export const overlayOf = (row) => row?.recentAssignment ?? deriveRecentAssignment({
  row, command: row?.command, receipts: row?.receipts, now: row?.now,
})

export const primaryCategory = (row) => {
  if (row?.escalated) return ESCALATED
  if (!row?.unscheduled) return null
  return row?.disposition === 'accepted' ? AI_PROPOSED : NEEDS_REVIEW
}

export const isLiveRow = (row) => {
  const overlay = overlayOf(row)
  if (overlay?.visible) return true
  return row?.inTriage !== false && (primaryCategory(row) != null || row?.inTriage === true)
}

export const membershipLabel = (row) =>
  row?.inTriage === false && !overlayOf(row)?.visible ? NOT_ACTIVE : null

export const categoryOf = (row) =>
  overlayOf(row)?.presentation ?? primaryCategory(row) ?? NOT_ACTIVE

export const recentStateOf = (row) => overlayOf(row)?.visible ? overlayOf(row).presentation : null

export const POLICY_EXCEPTION = 'qe_poc_not_applicable_policy_exception'

export const assignmentPolicyOf = (row) => {
  if (membershipLabel(row) === NOT_ACTIVE) {
    return Object.freeze({
      allowed: false,
      code: 'not_active_triage',
      reason: 'Not active triage — ordinary assignment is unavailable',
    })
  }
  if ((row?.escalated === true && row?.unscheduled === true)
    || row?.disposition === POLICY_EXCEPTION) {
    return Object.freeze({
      allowed: false,
      code: POLICY_EXCEPTION,
      reason: 'Policy exception — ordinary assignment is unavailable',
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
  })
}
