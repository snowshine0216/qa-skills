import { processorsOf } from './processed.mjs'
import { correctnessOf } from './summaryCards.mjs'
import { inWindow } from './window.mjs'

const ASSIGNMENT_SOURCES = new Set(['Human assigned', 'Human reassigned', 'assignment', 'reassignment'])
const PROPOSAL_DISPOSITIONS = new Set(['accepted', 'human_review_required'])

const isAssignment = (item) => item?.eventType === 'assignment'
  || ASSIGNMENT_SOURCES.has(item?.movementType)
  || ASSIGNMENT_SOURCES.has(item?.source)

const nameOf = (row, accountId, fallback, roster) =>
  row?.identityNames?.[accountId]
  ?? fallback
  ?? row?.processedBy?.find((item) => (item?.accountId ?? item) === accountId)?.displayName
  ?? roster?.find((item) => item.accountId === accountId)?.displayName
  ?? accountId

const shortReviewOf = (row, item) => {
  const note = [item?.assignmentNote, row?.assignmentCommand?.assignmentNote, row?.assignmentNote]
    .find((value) => String(value ?? '').trim())
  if (note) return String(note).trim()
  const excerpt = row?.latestComment?.excerpt
  return String(excerpt ?? '').trim() || null
}

const processorTimed = (processor, row, window) => {
  if (processor.lastProcessedAt || processor.firstProcessedAt) {
    return inWindow(processor.lastProcessedAt, window) || inWindow(processor.firstProcessedAt, window)
  }
  return inWindow(row.lastMeaningfulProgressAt, window)
}

const freezeRow = (row) => Object.freeze({
  processor: Object.freeze({ ...row.processor }),
  issueKey: row.issueKey,
  summary: row.summary ?? null,
  shortReview: row.shortReview,
  firstProcessedAt: row.firstProcessedAt ?? null,
  lastProcessedAt: row.lastProcessedAt ?? null,
})

const byProcessorThenIssue = (left, right) =>
  left.processor.displayName.localeCompare(right.processor.displayName)
  || String(left.issueKey).localeCompare(String(right.issueKey))

const rowByKey = (rows) => new Map((rows ?? []).map((row) => [row.issueKey, row]))

const selectedOf = (item, row) => {
  const accountId = item?.selected?.accountId
    ?? item?.selectedAccountId
    ?? item?.currentAssignee?.accountId
    ?? row?.assignmentCommand?.selectedAccountId
  if (!accountId) return null
  const displayName = item?.selected?.displayName
    ?? item?.currentAssignee?.displayName
    ?? nameOf(row, accountId, null, null)
  return { accountId, displayName }
}

const fromProcessors = (rows, window, roster) => (rows ?? []).flatMap((row) =>
  processorsOf(row).filter((processor) => processorTimed(processor, row, window)).map((processor) => ({
    processor: {
      accountId: processor.accountId,
      displayName: nameOf(row, processor.accountId, processor.displayName, roster),
    },
    issueKey: row.issueKey,
    summary: row.summary ?? null,
    shortReview: shortReviewOf(row),
    firstProcessedAt: processor.firstProcessedAt ?? null,
    lastProcessedAt: processor.lastProcessedAt ?? null,
  })))

const fromAssignments = (items, rows, window, roster) => {
  const byIssue = rowByKey(rows)
  return (items ?? []).filter((item) => isAssignment(item) && inWindow(item.at, window)).flatMap((item) => {
    const row = byIssue.get(item.issueKey)
    const selected = selectedOf(item, row)
    if (!selected) return []
    return [{
      processor: {
        accountId: selected.accountId,
        displayName: nameOf(row, selected.accountId, selected.displayName, roster),
      },
      issueKey: item.issueKey,
      summary: row?.summary ?? null,
      shortReview: shortReviewOf(row, item),
      firstProcessedAt: item.at,
      lastProcessedAt: item.at,
    }]
  })
}

const mergeProcessing = (rows) => {
  const merged = new Map()
  for (const row of rows) {
    const key = `${row.processor.accountId}\0${row.issueKey}`
    const prior = merged.get(key)
    if (!prior) {
      merged.set(key, row)
      continue
    }
    merged.set(key, {
      ...prior,
      shortReview: prior.shortReview || row.shortReview,
      firstProcessedAt: prior.firstProcessedAt ?? row.firstProcessedAt,
      lastProcessedAt: prior.lastProcessedAt ?? row.lastProcessedAt,
    })
  }
  return [...merged.values()]
}

export const buildProcessingGrid = ({ rows, window, movements, journal, roster } = {}) =>
  Object.freeze(mergeProcessing([
    ...fromProcessors(rows, window, roster),
    ...fromAssignments([...(movements ?? []), ...(journal ?? [])], rows, window, roster),
  ]).toSorted(byProcessorThenIssue).map(freezeRow))

const proposedOf = (row) => row.decision?.proposedQePOC ?? row.proposedQePOC ?? null

const vsProcessedByOf = (row) => {
  const value = correctnessOf(row)
  if (value === true) return 'correct'
  if (value === false) return 'incorrect'
  return (row.decision?.disposition ?? row.disposition) === 'accepted' ? 'pending' : '—'
}

const vsAssignToOf = (row, assignedId) => {
  const proposed = proposedOf(row)?.accountId
  if (!assignedId || !proposed) return '—'
  return assignedId === proposed ? 'same' : 'different'
}

const assignedIdOf = (row, journal) => row.assignmentCommand?.selectedAccountId
  ?? journal.find((item) => item.issueKey === row.issueKey && isAssignment(item))?.selectedAccountId
  ?? journal.find((item) => item.issueKey === row.issueKey && isAssignment(item))?.selected?.accountId
  ?? null

const proposalWhyOf = (row) => row.proposalWhy?.sentence ?? row.proposal?.why ?? row.abstentionReason ?? null

const proposalInWindow = (row, window, assignments) =>
  inWindow(row.lastMeaningfulProgressAt, window)
  || processorsOf(row).some((processor) => processorTimed(processor, row, window))
  || assignments.some((item) => item.issueKey === row.issueKey && inWindow(item.at, window))

export const buildProposalGrid = ({ rows, window, journal } = {}) => {
  const assignments = (journal ?? []).filter(isAssignment)
  return Object.freeze((rows ?? [])
    .filter((row) => PROPOSAL_DISPOSITIONS.has(row.decision?.disposition ?? row.disposition))
    .filter((row) => proposalInWindow(row, window, assignments))
    .map((row) => {
      const proposed = proposedOf(row)
      return Object.freeze({
        issueKey: row.issueKey,
        proposed: proposed
          ? Object.freeze({
            accountId: proposed.accountId,
            displayName: nameOf(row, proposed.accountId, proposed.displayName),
          })
          : null,
        confidence: row.proposalConfidence ?? row.decision?.proposalConfidence ?? null,
        why: proposalWhyOf(row),
        disposition: row.decision?.disposition ?? row.disposition,
        vsProcessedBy: vsProcessedByOf(row),
        vsAssignTo: vsAssignToOf(row, assignedIdOf(row, assignments)),
      })
    }))
}
