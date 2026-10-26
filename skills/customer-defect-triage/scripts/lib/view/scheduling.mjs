import { deriveRecentAssignment } from '../lifecycle/recentAssignment.mjs'
import { isOperationalMember, isLiveViewMember } from '../source/sourceMembership.mjs'
import { isLiveUnscheduledOverlayExcluded } from '../source-policy.mjs'
import { needsAttention } from './attention.mjs'
import { processorsOf } from './processed.mjs'

const isStaleOnly = (row) => (row.noProgress14Days === true || row.stale14d === true)
  && row.escalated !== true && row.unscheduled !== true
const hasAssignmentOverlay = (row) => (row.recentAssignment ?? deriveRecentAssignment({
  row, command: row.command, receipts: row.receipts, now: row.now,
})).excludeFromActiveSummaries === true

export const isLiveTriageMember = (row) => isLiveViewMember(row, (item) => !isStaleOnly(item))

// One actionable population for dashboard counts, dashboard rows and reminders.
export const needsSchedulingAttention = (row) => isOperationalMember(row)
  && isLiveTriageMember(row)
  && !isLiveUnscheduledOverlayExcluded(row) && row.movedOutOfScope !== true
  && row.status?.statusCategory?.key !== 'done'
  && (!row.scopeAssessment || row.scopeAssessment.verdict === 'in-scope')
  && !hasAssignmentOverlay(row) && processorsOf(row).length === 0
  && needsAttention(row)
