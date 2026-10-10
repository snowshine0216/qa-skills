import { evaluateSupportOnly } from '../support-only.mjs'
import { validateSupportActorApproval } from '../source-approvals.mjs'
import { LIVE_UNSCHEDULED_RELEASE_NAMES, hasUnscheduledOverlayExcludeLabel } from '../source-policy.mjs'

export function biMembership({ bundle, sourceConfig }) {
  const fields = bundle.issue.fields
  const releaseId = sourceConfig.requiredFields.release.fieldId
  const escalationId = sourceConfig.requiredFields.executiveEscalation.fieldId
  const complete = Object.hasOwn(fields, releaseId) && Object.hasOwn(fields, escalationId)
    && fields[releaseId] !== undefined && fields[escalationId] !== undefined
  const escalated = complete && fields[escalationId]?.value === 'Yes'
  const release = fields[releaseId]
  const unscheduled = complete && (release == null || release.name === 'Unscheduled'
    || LIVE_UNSCHEDULED_RELEASE_NAMES.includes(release.name))
  const unscheduledOverlayExcluded = unscheduled && !escalated
    && hasUnscheduledOverlayExcludeLabel(fields.labels)
  const supportOnly = evaluateSupportOnly({
    comments: bundle.comments,
    approval: validateSupportActorApproval({
      registry: sourceConfig.supportActorRegistry, approval: sourceConfig.supportApproval,
    }),
  })
  return {
    customerDefect: true, escalated, unscheduled, unscheduledOverlayExcluded, supportOnly,
    inTriage: escalated || (unscheduled && !unscheduledOverlayExcluded && supportOnly),
    reason: escalated ? 'escalated' : unscheduled && supportOnly
      ? 'untouched_unscheduled' : 'not_triage_eligible',
  }
}
