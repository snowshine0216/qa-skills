// Source receipt (R02): binds definition, pages, history coverage and limits.
const fieldCoverage = (fields, issues) => Object.fromEntries(fields.map(field => {
  const acquired = issues.filter(issue => Object.hasOwn(issue.fields ?? issue, field)).length
  return [field, { acquired, missing: issues.length - acquired }]
}))

function historyCoverage(histories) {
  const status = histories.length === 0 ? 'not-required' :
    histories.every(history => history.status === 'complete') ? 'complete' : 'partial'
  return { status, issues: histories.map(history => ({ issueId: history.issueId, key: history.key, status: history.status,
    entryCount: history.entries.length })) }
}

// Binds the events this run saved (or withheld) to the receipt, so no saved
// event lacks a receipt that accounts for it.
const contentSafety = unsafe => ({ status: unsafe.length === 0 ? 'clean' : 'withheld', unsafe })

export function sourceReceipt({ boundDefinition, runId, asOf, overlapCursor, search, histories, status, conflicts, events, unsafe }) {
  const history = historyCoverage(histories)
  return { schema: 'qa-progress/v1', type: 'source-receipt', runId, definition: boundDefinition, asOf,
    transport: { extractedAt: asOf }, overlapCursor: overlapCursor ?? null, status,
    search: { status: search.status, terminalReached: search.terminalReached, pages: search.pages,
      searchCap: search.searchCap ?? null, omissions: search.omissions ?? [], error: search.error ?? null },
    history, fieldCoverage: fieldCoverage(boundDefinition.fieldsRequested, search.issues),
    conflicts: conflicts.map(conflict => conflict.sourceKey), events, contentSafety: contentSafety(unsafe),
    completeness: { permissions: 'not-proven',
      history: history.status === 'partial' ? 'incomplete' : 'complete-for-required-issues',
      note: 'A complete current read is not proof of complete permissions or history.' } }
}
