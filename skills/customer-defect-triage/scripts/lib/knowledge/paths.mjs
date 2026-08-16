import { join } from 'node:path'
import { fail, isClosureRevision, isIssueKey } from './identity.mjs'

export const RECORD_BASENAME = 'closed_defect_record.json'
export const SUMMARY_BASENAME = 'closed-defect.md'
export const EVENTS_BASENAME = 'knowledge-events.jsonl'

export const issueDir = (outputRoot, issueKey) => {
  if (!isIssueKey(issueKey)) fail('ISSUE_KEY_MISMATCH')
  return join(outputRoot, 'issues', issueKey)
}

export const closuresDir = (outputRoot, issueKey) => join(issueDir(outputRoot, issueKey), 'closures')

export const closureDir = (outputRoot, issueKey, closureRevision) => {
  if (!isClosureRevision(closureRevision)) fail('MISSING_CLOSURE_REVISION')
  return join(closuresDir(outputRoot, issueKey), closureRevision)
}

export const recordFile = (outputRoot, issueKey, closureRevision) => (
  join(closureDir(outputRoot, issueKey, closureRevision), RECORD_BASENAME)
)

export const summaryFile = (outputRoot, issueKey, closureRevision) => (
  join(closureDir(outputRoot, issueKey, closureRevision), SUMMARY_BASENAME)
)

export const eventsFile = (outputRoot, issueKey) => join(issueDir(outputRoot, issueKey), EVENTS_BASENAME)

export const relativeRecordPath = (issueKey, closureRevision) => (
  `issues/${issueKey}/closures/${closureRevision}/${RECORD_BASENAME}`
)
