import { reduceLifecycle } from './generation.mjs'
import { toEpochMs } from './identity.mjs'

const RECONCILIATION = 'Assignment reconciliation'
const ASSIGNED = 'Recently human assigned'
const REASSIGNED = 'Recently human reassigned'
const HOUR_24 = 24 * 60 * 60 * 1000

const hidden = (generationId) => Object.freeze({
  presentation: null, visible: false, excludeFromActiveSummaries: false, generationId,
})

const overlay = (presentation, generationId) => Object.freeze({
  presentation, visible: true, excludeFromActiveSummaries: true, generationId,
})

const isEscalated = (row) =>
  row?.escalated === true || row?.issue?.fields?.customfield_10126?.value === 'Yes'

const writesOf = (command) => ({
  assignee: command?.remoteWrites?.assignee === true || command?.observedAssignee === true,
  serviceComment: command?.remoteWrites?.serviceComment === true || command?.observedComment === true,
})

const isUnresolved = (command) => command != null && command.unresolved !== false &&
  command.state !== 'completed' && command.state !== 'confirmed'

const predicateExited = (row, command) =>
  row?.inTriage === false || row?.supportOnly === false || command?.causesPredicateExit === true

const lifecycleOf = (row) => Array.isArray(row?.sourceHistory)
  ? reduceLifecycle({
      sourceHistory: row.sourceHistory, observations: row.observations ?? [],
      commands: row.commands ?? [], now: row.now,
    })
  : null

const currentGeneration = (row) => row?.generationId ?? lifecycleOf(row)?.generationId ?? null

const commandTime = (command) =>
  toEpochMs(command?.completedAt) ?? toEpochMs(command?.startedAt) ?? toEpochMs(command?.at)

const rowEnteredAt = (row) => toEpochMs(row?.enteredAt) ?? toEpochMs(lifecycleOf(row)?.enteredAt)

const rowLifecycleGeneration = (row) =>
  row?.lifecycleGeneration ?? lifecycleOf(row)?.lifecycleGeneration ?? null

const sameGeneration = (row, command) => {
  const current = currentGeneration(row)
  const owned = command?.generationId ?? null
  if (owned != null) return owned === current
  const at = commandTime(command)
  const enteredAt = rowEnteredAt(row)
  if (at != null && enteredAt != null && at < enteredAt) return false
  const rowGen = rowLifecycleGeneration(row)
  const commandGen = command?.lifecycleGeneration ?? null
  if (commandGen != null) return rowGen == null || rowGen === commandGen
  return at != null || (rowGen ?? 1) <= 1
}

const included = (receipts, commandId, channel) => (Array.isArray(receipts) ? receipts : []).some((receipt) =>
  receipt?.channel === channel && receipt.status === 'success' &&
  (receipt.kind == null || receipt.kind === 'inclusion') &&
  (commandId == null || receipt.commandId == null || receipt.commandId === commandId))

const bothReceipts = (receipts, commandId) =>
  included(receipts, commandId, 'teams') && included(receipts, commandId, 'feishu')

const completedAndAgedOut = (command, receipts, now) => {
  const doneAt = toEpochMs(command?.completedAt)
  const clock = toEpochMs(now)
  return doneAt != null && clock != null && clock >= doneAt + HOUR_24 &&
    bothReceipts(receipts, command?.commandId)
}

const isComplete = (command, writes) => command?.state === 'completed' || command?.state === 'confirmed' ||
  (writes.assignee && writes.serviceComment)

const completedPresentation = (command) => command?.actionKind === 'reassign' ? REASSIGNED : ASSIGNED

export const deriveRecentAssignment = ({ row, command, receipts = [], now } = {}) => {
  const generationId = currentGeneration(row)
  if (!command || !sameGeneration(row, command) || isEscalated(row)) return hidden(generationId)
  const writes = writesOf(command)
  const eitherWrite = writes.assignee || writes.serviceComment
  if (isUnresolved(command) && (eitherWrite || predicateExited(row, command))) {
    return overlay(RECONCILIATION, generationId)
  }
  if (isComplete(command, writes)) {
    return completedAndAgedOut(command, receipts, now)
      ? hidden(generationId)
      : overlay(completedPresentation(command), generationId)
  }
  return eitherWrite ? overlay(RECONCILIATION, generationId) : hidden(generationId)
}
