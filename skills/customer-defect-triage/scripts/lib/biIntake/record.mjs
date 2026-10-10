import { affectedCustomersText } from '../view/presentation.mjs'
import { sanitizeV2SourceRecord } from '../source-store.mjs'
import { normalizeSourceRecordV2 } from '../source-record.mjs'
import { hourRow } from '../deploy/hourRow.mjs'
import { decideIngestEligibility, processedByOf } from '../operations/ingest.mjs'
import { tagIngestProgress } from '../operations/ingestProgress.mjs'
import { withNoProgressComment } from '../lifecycle/noProgressComment.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { redactRecord } from '../redact-sensitive.mjs'
import { sha256 } from '../sha256.mjs'
import { assessBiScope } from './scope.mjs'
import { biMembership } from './lifecycle.mjs'

export function admitsBiIssue(issue, sourceConfig, policy) {
  const fields = issue.fields ?? {}
  return fields.project?.key === 'BI' && /^BI-\d+$/.test(issue.key)
    && policy.issueTypes.includes(fields.issuetype?.name)
    && fields.status?.statusCategory?.key !== 'done'
    && Boolean(affectedCustomersText(fields[sourceConfig.requiredFields.affectedCustomers.fieldId])?.trim())
}

export function biRecord({ bundle, sourceConfig, rosterPolicy, ownershipFields, policy, now }) {
  const source = normalizeSourceRecordV2({ ...bundle, catalog: sourceConfig.requiredFields,
    policy: { ...sourceConfig, sourcePolicyVersion: policy.policyVersion } })
  if (sanitizeV2SourceRecord(source).quarantine.required) {
    throw new Error('BI source metadata requires quarantine')
  }
  const scopeAssessment = assessBiScope({ bundle, ownershipFields, policy, sourceConfig })
  const membership = biMembership({ bundle, sourceConfig })
  const processedBy = processedByOf({ record: source, rosterPolicy, now })
  const decision = decideIngestEligibility({ membership, processedBy })
  const managed = scopeAssessment.verdict === 'in-scope'
  const progress = tagIngestProgress({ issueKey: source.issueKey, sourceRevision: source.sourceRevision,
    fingerprint: sha256(`${source.issueKey}:${source.sourceRevision}`), membership, processedBy,
    ...decision,
  }, { projects: LIVE_SOURCE_PROJECTS, record: source, bundle, staleKeys: new Set(), now })
  const tagged = withNoProgressComment(progress, { bundle, sourceConfig: { ...sourceConfig, projects: ['BI'] }, asOf: now })
  const operational = hourRow(tagged, bundle, now)
  const row = {
    ...operational,
    issueType: bundle.issue.fields.issuetype.name, customerIssueKind: policy.issueKinds[bundle.issue.fields.issuetype.name], scopeAssessment,
    operationalMember: managed,
    liveViewMember: managed && (decision.eligible || membership.escalated),
    inTriage: managed && (decision.eligible || membership.escalated),
    needsAttention: managed && decision.eligible && operational.needsAttention,
    noProgressComment: managed ? tagged.noProgressComment : { ...tagged.noProgressComment, state: 'ineligible', reason: 'scope-not-managed' },
  }
  return redactRecord({
    schemaVersion: 'customer-defect-triage/bi-record/v1', issueKey: source.issueKey,
    project: 'BI', issueType: row.issueType, customerIssueKind: row.customerIssueKind,
    sourceRevision: source.sourceRevision, scopeAssessment, source, row,
  }).record
}
