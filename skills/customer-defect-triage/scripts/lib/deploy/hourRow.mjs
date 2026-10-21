import { hourLifecycle } from './hourLifecycle.mjs'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { needsAttention, supportSnowLinkExcerpt } from '../view/attention.mjs'
import { mentionDisplayNames, affectedCustomersText, latestStatusText } from '../view/presentation.mjs'

const FIELD = {
  affectedCustomers: 'customfield_10355',
  latestStatus: 'customfield_10050',
}

const slimAuthor = (user) => user ? {
  accountId: user.accountId ?? null,
  displayName: user.displayName ?? null,
  accountType: user.accountType ?? null,
} : null

const excerptOf = (body) => {
  const text = adfToText(body).replace(/\s+/g, ' ').trim()
  if (!text) return null
  return text.length > 240 ? `${text.slice(0, 240)}` : text
}

const hourComment = (comment) => {
  const author = slimAuthor(comment.author)
  const excerpt = supportSnowLinkExcerpt(author, excerptOf(comment.body))
  return {
    author,
    created: comment.created ?? null,
    ...(excerpt ? { excerpt } : {}),
  }
}

export const latestCommentOf = (comments = []) => {
  const ordered = [...comments].filter((row) => row?.created).toSorted(
    (left, right) => Date.parse(left.created) - Date.parse(right.created),
  )
  const last = ordered.at(-1)
  if (!last) return null
  return {
    excerpt: excerptOf(last.body),
    authorDisplayName: last.author?.displayName ?? null,
    taggedDisplayNames: mentionDisplayNames(last.body),
    at: last.created ?? last.updated ?? null,
  }
}

const identityNamesOf = ({ issue, comments = [], changelog = [] }) => {
  const names = {}
  const remember = (user) => {
    if (user?.accountId && user.displayName) names[user.accountId] = user.displayName
  }
  remember(issue.fields?.assignee)
  remember(issue.fields?.reporter)
  for (const comment of comments) remember(comment.author)
  for (const history of changelog) remember(history.author)
  return names
}

function hourProgressFields(ingested, fields, comments, latestComment) {
  return {
    processedBy: ingested.processedBy ?? [],
    processingEvidenceStatus: 'complete',
    lastMeaningfulProgressAt: ingested.lastMeaningfulProgressAt
      ?? ingested.sourceRevision ?? fields.updated ?? null,
    eligible: ingested.eligible === true,
    alreadyProcessed: ingested.alreadyProcessed === true,
    noProgress14Days: ingested.noProgress14Days === true,
    stale14d: ingested.stale14d === true,
    noProgressComment: ingested.noProgressComment ?? null,
    needsAttention: ingested.membership?.unscheduledOverlayExcluded === true
      ? false
      : needsAttention({
        escalated: ingested.membership?.escalated === true,
        processedBy: ingested.processedBy ?? [],
        comments,
        latestComment,
      }),
  }
}

function hourMembershipFields(ingested) {
  return {
    sourceMembership: ingested.sourceMembership ?? null,
    operationalMember: ingested.operationalMember,
    liveViewMember: ingested.liveViewMember,
  }
}

export function hourRow(ingested, bundle, now) {
  const issue = bundle.issue
  const fields = issue.fields ?? {}
  const comments = (bundle.comments ?? []).map(hourComment)
  const latestComment = latestCommentOf(bundle.comments ?? [])
  const assignee = fields.assignee
  return {
    issueKey: ingested.issueKey,
    originIssueKey: ingested.issueKey,
    currentIssueKey: ingested.issueKey,
    movedOutOfScope: false,
    project: { key: fields.project?.key ?? null, name: fields.project?.name ?? null },
    projectName: fields.project?.name ?? null,
    company: null,
    summary: fields.summary ?? null,
    issueType: fields.issuetype?.name ?? null,
    inTriage: ingested.eligible === true || ingested.membership?.escalated === true,
    escalated: ingested.membership?.escalated === true,
    unscheduled: ingested.membership?.unscheduled === true,
    supportOnly: ingested.membership?.supportOnly === true,
    membershipReason: ingested.membership?.reason ?? null,
    disposition: ingested.decision?.disposition ?? null,
    proposedQePOC: ingested.decision?.proposedQePOC ?? null,
    proposalConfidence: ingested.decision?.proposalConfidence ?? null,
    abstentionReason: ingested.decision?.abstentionReason ?? null,
    priority: fields.priority ?? null,
    status: fields.status ?? null,
    currentAssignee: assignee?.accountId
      ? { accountId: assignee.accountId, displayName: assignee.displayName ?? null }
      : null,
    assignmentCommand: null,
    identityNames: identityNamesOf(bundle),
    affectedCustomers: affectedCustomersText(fields[FIELD.affectedCustomers]),
    latestStatus: latestStatusText(fields[FIELD.latestStatus]),
    latestComment,
    comments,
    createdAt: fields.created ?? null,
    updatedAt: fields.updated ?? null,
    labels: fields.labels ?? [],
    unscheduledOverlayExcluded: ingested.membership?.unscheduledOverlayExcluded === true,
    now,
    command: null,
    receipts: [],
    sourceRevision: ingested.sourceRevision ?? fields.updated ?? null,
    issueFingerprint: ingested.fingerprint,
    ...hourProgressFields(ingested, fields, comments, latestComment),
    ...hourMembershipFields(ingested),
    ...hourLifecycle(ingested, bundle, now),
  }
}
