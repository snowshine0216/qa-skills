import { CURRENT_CALENDAR_POLICY } from '../series/calendarPolicy.mjs'

export const CALENDAR_POLICY_CAPTION = 'Report-build calendar is same-month YY.MM. Chart inclusion is independent of Defect Release assignment. A changed chart after calendar migration is a policy change, not a newly discovered quality trend.'

const failureOf = ({ source, status, reason } = {}) => ({ source, status, reason })

export function projectHealth({ pointer, current, sourceFailures } = {}) {
  return {
    snapshotId: pointer?.snapshotId ?? current?.snapshotId ?? null,
    reviewRevision: Number.isFinite(pointer?.reviewRevision)
      ? pointer.reviewRevision
      : (current?.reviewRevision ?? 0),
    refreshStatus: current?.refreshStatus ?? pointer?.refreshStatus ?? null,
    fullRefreshComplete: current?.fullRefreshComplete === true,
    lastSuccessfulRefreshAt: current?.publishedAt ?? pointer?.publishedAt ?? null,
    calendarPolicyVersion: CURRENT_CALENDAR_POLICY,
    calendarPolicyCaption: CALENDAR_POLICY_CAPTION,
    sourceFailures: Array.isArray(sourceFailures) ? sourceFailures.map(failureOf) : [],
  }
}
