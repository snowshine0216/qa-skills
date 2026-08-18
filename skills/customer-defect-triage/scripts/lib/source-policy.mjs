import { evaluateSupportOnly } from './support-only.mjs'
import { validateSupportActorApproval } from './source-approvals.mjs'
import { hasAllowedSourceScope } from './source-scope.mjs'

export const SOURCE_MEMBERSHIP_REASONS = Object.freeze([
  'escalated', 'untouched_unscheduled', 'not_triage_eligible', 'not_customer_defect',
])
const [ESCALATED, UNTOUCHED_UNSCHEDULED, NOT_TRIAGE_ELIGIBLE, NOT_CUSTOMER_DEFECT] = SOURCE_MEMBERSHIP_REASONS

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

const isUnscheduled = ({ issue, policy }) => {
  if (!hasRequiredIssueShapes({ issue, policy })) return false
  const release = fieldValue(issue, policy.releaseField)
  return release == null || release.name === 'Unscheduled'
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
  const supportApproval = activePolicy.validatedSupportApproval ?? validateSupportActorApproval({
    registry: activePolicy.supportActorRegistry, approval: activePolicy.supportApproval,
  })
  const supportOnly = evaluateSupportOnly({ comments, approval: supportApproval })
  const inTriage = customerDefect && (escalated || (unscheduled && supportOnly))
  return Object.freeze({
    customerDefect, escalated, unscheduled, supportOnly, inTriage,
    reason: membershipReason({ customerDefect, escalated, unscheduled, supportOnly }),
  })
}
