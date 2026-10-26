import sourceConfig from '../../../config/jira-source.json' with { type: 'json' }
import authorPolicy from '../../../config/comment-author-policy.json' with { type: 'json' }
import { classifyAuthor } from '../author-kind.mjs'
import { evaluateSourceMembership, liveOverlayMembershipFields } from '../source-policy.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { biMembership } from '../biIntake/lifecycle.mjs'
import { decideIngestEligibility } from '../operations/ingest.mjs'
import { processorsOf } from '../proposal/generations.mjs'
import { reduceLifecycle } from '../lifecycle/generation.mjs'
import { hydratedSourceHistory } from '../lifecycle/hydratedHistory.mjs'
import { commentProgressObservations } from '../lifecycle/progress.mjs'
import { isOpenCustomerScope } from '../lifecycle/customerScope.mjs'

const policy = { issueType: sourceConfig.issueType, projects: LIVE_SOURCE_PROJECTS,
  affectedCustomersField: sourceConfig.requiredFields.affectedCustomers.fieldId,
  executiveEscalationField: sourceConfig.requiredFields.executiveEscalation.fieldId,
  releaseField: sourceConfig.requiredFields.release.fieldId, ...liveOverlayMembershipFields(LIVE_SOURCE_PROJECTS) }

const customerMembershipAt = (bundle) => {
  const fields = bundle.issue.fields
  return isOpenCustomerScope({ project: fields.project, issueType: fields.issuetype?.name,
    affectedCustomers: fields[policy.affectedCustomersField], status: fields.status })
}

const membershipAt = (ingested) => (bundle, at) => {
  const fields = bundle.issue.fields
  const bi = fields.project?.key === 'BI'
  const membership = bi ? biMembership({ bundle, sourceConfig })
    : evaluateSourceMembership({ issue: bundle.issue, comments: bundle.comments, policy })
  const processedBy = processorsOf({ ...ingested, asOfCutoff: at })
  const decision = decideIngestEligibility({ membership, processedBy })
  const open = fields.status?.statusCategory?.key !== 'done'
  const customer = customerMembershipAt(bundle)
  return open && customer && membership.customerDefect && (decision.eligible || membership.escalated)
}

export const hourLifecycle = (ingested, bundle, now) => {
  const sourceHistory = hydratedSourceHistory({ bundle, catalog: sourceConfig.requiredFields,
    membershipAt: membershipAt(ingested) })
  const observations = commentProgressObservations(bundle.comments, author => classifyAuthor(author, authorPolicy))
  const lifecycle = reduceLifecycle({ sourceHistory, observations, now })
  const noProgressSourceHistory = hydratedSourceHistory({ bundle, catalog: sourceConfig.requiredFields,
    membershipAt: customerMembershipAt })
  const customerLifecycle = reduceLifecycle({ sourceHistory: noProgressSourceHistory, observations, now })
  return { sourceHistory, observations, ...lifecycle, noProgressSourceHistory,
    noProgress14Days: customerLifecycle.noProgress14Days }
}
