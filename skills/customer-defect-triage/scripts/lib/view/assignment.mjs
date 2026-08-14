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

export const assignmentCommandOf = (row) => {
  const command = row?.assignmentCommand
  if (!command) return null
  return Object.freeze({
    selectedAccountId: command.selectedAccountId ?? null,
    state: command.state ?? null,
    actionKind: command.actionKind ?? null,
    recordedOperator: command.recordedOperator ?? null,
    completedAt: command.completedAt ?? null,
    overrideReason: command.overrideReason ?? null,
  })
}
