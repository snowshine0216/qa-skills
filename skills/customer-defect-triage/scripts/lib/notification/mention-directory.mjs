import { createMentionEntity } from '../../../../../lib/teams/mentions.mjs'
import { canonicalJson } from '../canonical-json.mjs'
import { LIVE_CONFIDENCE_THRESHOLD } from '../proposal/precision.mjs'
import { sha256 } from '../sha256.mjs'
import { isChannelOnlyIssue } from '../view/issue-kind.mjs'
import { cssLeadName } from './css-lead.mjs'
import { projectLeadName } from './project-lead.mjs'

export const MENTION_SCHEMA = 'customer-defect-triage/teams-mention-directory/v1'

const hasText = (value) => typeof value === 'string' && value.length > 0

const entryFields = ({ accountId, displayName, corpEmail }) => ({
  accountId, displayName, corpEmail,
})

const validEntry = (row) => Boolean(row)
  && hasText(row.accountId)
  && hasText(row.displayName)
  && hasText(row.corpEmail)

export const mentionDirectoryVersion = (entries) => sha256(canonicalJson(
  (entries ?? []).map(entryFields),
))

const entriesOf = (directory) => directory?.entries ?? []

export const mentionApprovalMatches = (directory, approval) =>
  approval == null
  || (approval.decision === 'approved' && approval.version === directory?.version)

export const validateMentionDirectory = (document) => {
  const entries = document?.entries
  if (document?.schemaVersion !== MENTION_SCHEMA || !Array.isArray(entries)
    || entries.length === 0 || !entries.every(validEntry)
    || new Set(entries.map((row) => row.accountId)).size !== entries.length) {
    throw new Error('Teams mention directory is invalid')
  }
  const version = mentionDirectoryVersion(entries)
  if (document.version !== version) {
    throw new Error('Teams mention directory version does not match entries')
  }
  return Object.freeze({
    schemaVersion: document.schemaVersion,
    version,
    entries: Object.freeze(entries.map((row) => Object.freeze(entryFields(row)))),
  })
}

export const lookupMentionEntry = (directory, { accountId, displayName } = {}) =>
  entriesOf(directory).find((row) => row.accountId === accountId)
  ?? entriesOf(directory).find((row) => row.displayName === displayName)
  ?? null

const proposedAccountId = (row) => row?.proposedQePOC?.accountId ?? (
  typeof row?.proposedQePOC === 'string' ? row.proposedQePOC : null
)

const shouldMentionProposed = (row) => row?.disposition === 'accepted'
  && Number(row?.proposalConfidence) >= LIVE_CONFIDENCE_THRESHOLD
  && Boolean(proposedAccountId(row))

const mentionIdsFor = (row) => {
  const lead = cssLeadName(row?.currentAssignee)
  const ids = []
  if (lead) ids.push({ displayName: lead })
  if (shouldMentionProposed(row)) ids.push({ accountId: proposedAccountId(row) })
  return ids
}

const requiredLeadEntry = ({ row, directory, approval }) => {
  const name = projectLeadName(row)
  if (!name || row?.issueType === 'Story' || row?.customerIssueKind === 'enhancement') return null
  let validated
  try { validated = validateMentionDirectory(directory) }
  catch { return { complete: false, reason: 'invalid_mention_directory', mentions: Object.freeze([]) } }
  if (approval?.decision !== 'approved' || approval.version !== validated.version) {
    return { complete: false, reason: 'project_lead_approval_required', mentions: Object.freeze([]) }
  }
  const lead = lookupMentionEntry(validated, { displayName: name })
  if (!lead) return { complete: false, reason: 'project_lead_missing_from_directory', mentions: Object.freeze([]) }
  const targets = [{ accountId: lead.accountId }, ...(shouldMentionProposed(row)
    ? [{ accountId: proposedAccountId(row) }] : [])]
  const mentions = collapseEntries(validated, targets)
    .map((entry) => createMentionEntity(entry.corpEmail, entry.displayName))
  return { complete: true, reason: null, mentions: Object.freeze(mentions) }
}

const collapseEntries = (directory, targets) => {
  const seen = new Set()
  const entries = []
  for (const target of targets) {
    const entry = lookupMentionEntry(directory, target)
    if (!entry?.corpEmail || seen.has(entry.accountId)) continue
    seen.add(entry.accountId)
    entries.push(entry)
  }
  return entries
}

export const resolveAttentionMentionRouting = ({ row, directory, approval } = {}) => {
  const required = requiredLeadEntry({ row, directory, approval })
  if (required) return Object.freeze({ ...required, required: true })
  if (isChannelOnlyIssue(row) || !mentionApprovalMatches(directory, approval)) {
    return Object.freeze({ complete: true, reason: null, required: false, mentions: Object.freeze([]) })
  }
  const mentions = collapseEntries(directory, mentionIdsFor(row)).map((entry) =>
    createMentionEntity(entry.corpEmail, entry.displayName))
  return Object.freeze({ complete: true, reason: null, required: false, mentions: Object.freeze(mentions) })
}

export const resolveAttentionMentions = (options = {}) =>
  resolveAttentionMentionRouting(options).mentions
