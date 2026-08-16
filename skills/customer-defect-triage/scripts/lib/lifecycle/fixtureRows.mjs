import { reduceLifecycle } from './generation.mjs'
import { deriveRecentAssignment } from './recentAssignment.mjs'
import { mapCommand, mapReceipt, mapSourceHistory } from './historyMap.mjs'

const cosmeticOnly = (item) => {
  const history = item.sourceHistory ?? []
  return history.length > 0 && history.every((event) => event.kind === 'cosmetic-text')
    && !(item.commands ?? []).length
}

const escalatedOf = (item) => item.escalation?.value === 'Yes' || item.escalated === true

const cite = (item) => item.journalEventId
  ?? item.expected?.journalEventIds?.[0]
  ?? item.sourceHistory?.[0]?.eventId
  ?? item.commands?.[0]?.eventId
  ?? null

const issueRow = (issue, parent) => {
  const enteredAt = issue.lastMeaningfulProgressAt ?? '2026-08-01T00:00:00.000Z'
  return {
    issueKey: issue.issueKey,
    sourceHistory: [{ issueKey: issue.issueKey, createdAt: enteredAt, enteredAt, inTriage: true }],
    now: parent.now, processedBy: issue.processedBy ?? [], assignment: issue.assignment ?? null,
    escalated: issue.escalation?.value === 'Yes', unscheduled: issue.unscheduled === true,
    disposition: issue.proposal?.disposition ?? null, inTriage: true,
    noProgress14Days: Boolean(issue.lastMeaningfulProgressAt) || issue.expectedSummary === 'No progress ≥14 days',
    lastMeaningfulProgressAt: issue.lastMeaningfulProgressAt ?? enteredAt,
    journalEventId: issue.journalEventId,
  }
}

const attachOverlay = (row) => ({
  ...row,
  recentAssignment: deriveRecentAssignment({
    row, command: row.command, receipts: row.receipts, now: row.now,
  }),
})

const caseRow = (item, fixture) => {
  const sourceHistory = mapSourceHistory(item)
  const now = item.now ?? fixture.now
  const lifecycle = sourceHistory.length
    ? reduceLifecycle({
      sourceHistory, observations: item.observations ?? [], commands: item.commands ?? [], now,
    })
    : null
  const command = (item.commands ?? []).map(mapCommand).at(-1) ?? null
  const open = lifecycle
    ? lifecycle.enteredAt != null && lifecycle.exitedAt == null
    : Boolean(item.issueKey) && !cosmeticOnly(item)
  return attachOverlay({
    issueKey: item.issueKey, sourceHistory, observations: item.observations ?? [],
    commands: item.commands ?? [], now, processedBy: item.processedBy ?? [],
    assignment: item.assignment ?? null, escalated: escalatedOf(item),
    unscheduled: item.unscheduled === true,
    disposition: item.disposition ?? item.proposal?.disposition ?? null,
    inTriage: cosmeticOnly(item) ? false : open,
    noProgress14Days: lifecycle?.noProgress14Days === true,
    generationId: lifecycle?.generationId ?? null,
    lifecycleGeneration: lifecycle?.lifecycleGeneration ?? null,
    generationTotal: lifecycle?.generations?.length ?? 0,
    enteredAt: lifecycle?.enteredAt ?? null, exitedAt: lifecycle?.exitedAt ?? null,
    lastMeaningfulProgressAt: lifecycle?.lastMeaningfulProgressAt ?? item.lastMeaningfulProgressAt ?? null,
    command, receipts: (item.receipts ?? []).map(mapReceipt), journalEventId: cite(item),
  })
}

const hasCaseRow = (item) => Boolean(item.issueKey)
  || (item.sourceHistory ?? []).length > 0
  || (item.commands ?? []).length > 0

export const rowsFromFixture = (fixture) => (fixture.cases ?? []).flatMap((item) => {
  if (Array.isArray(item.issues) && item.issues.length) return item.issues.map((issue) => issueRow(issue, item))
  return hasCaseRow(item) ? [caseRow(item, fixture)] : []
})
