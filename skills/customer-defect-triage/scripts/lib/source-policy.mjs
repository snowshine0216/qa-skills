import { evaluateSupportOnly } from './support-only.mjs'
import { validateSupportActorApproval } from './source-approvals.mjs'
import { hasAllowedSourceScope, hasLiveSourceScope } from './source-scope.mjs'

export const SOURCE_MEMBERSHIP_REASONS = Object.freeze([
  'escalated', 'untouched_unscheduled', 'not_triage_eligible', 'not_customer_defect',
])
const [ESCALATED, UNTOUCHED_UNSCHEDULED, NOT_TRIAGE_ELIGIBLE, NOT_CUSTOMER_DEFECT] = SOURCE_MEMBERSHIP_REASONS

export const LIVE_UNSCHEDULED_RELEASE_NAMES = Object.freeze(['Urgent Research'])
export const LIVE_UNSCHEDULED_EXCLUDE_LABELS = Object.freeze([
  'lizhu_Q3', 'yaoli_Q3', 'shuanwang_Q3', 'sxiong_Q3', 'pchen_Q3', 'xuyin_Q3',
  'xuezhang_Q3', 'bizhu_Q3', 'bxu_Q3', 'yatong_Q3', 'miyan_Q3', 'yihu_Q3',
])

export const liveOverlayMembershipFields = (projects) => hasLiveSourceScope(projects)
  ? {
    extraUnscheduledReleaseNames: LIVE_UNSCHEDULED_RELEASE_NAMES,
    excludeUnscheduledLabels: LIVE_UNSCHEDULED_EXCLUDE_LABELS,
  }
  : {}

const fieldValue = (issue, fieldId) => issue?.fields?.[fieldId]
const hasField = (issue, fieldId) => Object.hasOwn(issue?.fields ?? {}, fieldId)

const hasRequiredPolicy = (policy) => typeof policy?.issueType === 'string' &&
  hasAllowedSourceScope(policy.projects) &&
  ['affectedCustomersField', 'executiveEscalationField', 'releaseField']
    .every((key) => typeof policy[key] === 'string' && policy[key])

const hasRequiredIssueShapes = ({ issue, policy }) => {
  const fields = issue?.fields ?? {}
  return fields.issuetype?.name && typeof fields.status?.statusCategory?.key === 'string' &&
    typeof fields.project?.key === 'string' &&
    [policy.affectedCustomersField, policy.executiveEscalationField, policy.releaseField]
      .every((fieldId) => hasField(issue, fieldId)) &&
    fieldValue(issue, policy.executiveEscalationField) !== undefined &&
    fieldValue(issue, policy.releaseField) !== undefined
}

const isCustomerDefect = ({ issue, policy }) => {
  const fields = issue?.fields ?? {}
  return hasRequiredPolicy(policy) && hasRequiredIssueShapes({ issue, policy }) &&
    fields.issuetype?.name === policy.issueType &&
    fields.status?.statusCategory?.key !== 'done' &&
    fieldValue(issue, policy.affectedCustomersField) != null &&
    fieldValue(issue, policy.affectedCustomersField) !== '' &&
    policy.projects.includes(fields.project?.key)
}

const isEscalated = ({ issue, policy }) =>
  hasRequiredIssueShapes({ issue, policy }) && fieldValue(issue, policy.executiveEscalationField)?.value === 'Yes'

const extraUnscheduledNames = (policy) =>
  Array.isArray(policy?.extraUnscheduledReleaseNames) ? policy.extraUnscheduledReleaseNames : []

const excludeUnscheduledLabels = (policy) =>
  Array.isArray(policy?.excludeUnscheduledLabels) ? policy.excludeUnscheduledLabels : []

export const labelNamesOf = (labels) => (Array.isArray(labels) ? labels : [])
  .map((item) => typeof item === 'string' ? item : item?.name)
  .filter((name) => typeof name === 'string' && name)

export const hasUnscheduledOverlayExcludeLabel = (
  labels, excludeLabels = LIVE_UNSCHEDULED_EXCLUDE_LABELS,
) => {
  const names = new Set(labelNamesOf(labels))
  return excludeLabels.some((label) => names.has(label))
}

const isUnscheduled = ({ issue, policy }) => {
  if (!hasRequiredIssueShapes({ issue, policy })) return false
  const release = fieldValue(issue, policy.releaseField)
  if (release == null || release.name === 'Unscheduled') return true
  return extraUnscheduledNames(policy).includes(release.name)
}

const overlayExcluded = ({ unscheduled, escalated, issue, policy }) => {
  if (!unscheduled || escalated) return false
  const exclude = excludeUnscheduledLabels(policy)
  return exclude.length > 0 && hasUnscheduledOverlayExcludeLabel(issue?.fields?.labels, exclude)
}

export const isLiveUnscheduledOverlayExcluded = (row) => {
  if (row?.escalated === true) return false
  if (row?.unscheduledOverlayExcluded === true) return true
  return row?.unscheduled === true && hasUnscheduledOverlayExcludeLabel(row?.labels)
}

const membershipReason = ({ customerDefect, escalated, unscheduled, supportOnly }) => {
  if (!customerDefect) return NOT_CUSTOMER_DEFECT
  if (escalated) return ESCALATED
  if (unscheduled && supportOnly) return UNTOUCHED_UNSCHEDULED
  return NOT_TRIAGE_ELIGIBLE
}

export const evaluateSourceMembership = ({ issue, comments, policy }) => {
  const activePolicy = policy ?? {}
  const customerDefect = isCustomerDefect({ issue, policy: activePolicy })
  const escalated = isEscalated({ issue, policy: activePolicy })
  const unscheduled = isUnscheduled({ issue, policy: activePolicy })
  const unscheduledOverlayExcluded = overlayExcluded({
    unscheduled, escalated, issue, policy: activePolicy,
  })
  const supportApproval = activePolicy.validatedSupportApproval ?? validateSupportActorApproval({
    registry: activePolicy.supportActorRegistry, approval: activePolicy.supportApproval,
  })
  const supportOnly = evaluateSupportOnly({ comments, approval: supportApproval })
  const overlayUnscheduled = unscheduled && !unscheduledOverlayExcluded
  const inTriage = customerDefect && (escalated || (overlayUnscheduled && supportOnly))
  return Object.freeze({
    customerDefect, escalated, unscheduled, supportOnly, inTriage, unscheduledOverlayExcluded,
    reason: membershipReason({
      customerDefect, escalated, unscheduled: overlayUnscheduled, supportOnly,
    }),
  })
}
