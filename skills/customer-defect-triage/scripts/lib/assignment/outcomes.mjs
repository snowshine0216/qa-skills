const REQUIRED = Object.freeze([
  'at', 'issueKey', 'actorAccountId', 'selectedAccountId', 'assignmentReason', 'commandId',
])

const requireFields = (entry) => {
  for (const key of REQUIRED) {
    if (entry?.[key] == null || entry[key] === '') {
      throw new Error(`Outcome ${key} is required`)
    }
  }
}

const freezeEntry = (entry) => Object.freeze({
  at: entry.at,
  issueKey: entry.issueKey,
  actorAccountId: entry.actorAccountId,
  selectedAccountId: entry.selectedAccountId,
  assignmentReason: entry.assignmentReason,
  assignmentNote: entry.assignmentNote ?? null,
  proposal: entry.proposal ?? null,
  commandId: entry.commandId,
})

export const appendOutcome = (journal, entry) => {
  requireFields(entry)
  return Object.freeze([...(journal ?? []), freezeEntry(entry)])
}
