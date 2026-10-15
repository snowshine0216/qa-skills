import { affectedCustomersText } from '../view/presentation.mjs'
import { othersRow, scopeText } from '../biIntake/others.mjs'

const named = (value) => (value && typeof value === 'object' ? value.name ?? value.key : value) ?? null

const copy = (value) => scopeText(named(value) ?? value) || null

export const scopeNotice = (row, jiraBaseUrl) => {
  const comment = row.latestComment
  return Object.freeze({
    ...othersRow(row, jiraBaseUrl),
    company: copy(row.company),
    affectedCustomers: copy(affectedCustomersText(row.affectedCustomers) ?? row.affectedCustomers),
    priority: copy(row.priority),
    status: copy(row.status),
    latestStatus: copy(row.latestStatus),
    assigneeName: copy(row.currentAssignee?.displayName),
    latestComment: comment?.excerpt || comment?.authorDisplayName || comment?.at
      ? Object.freeze({
        excerpt: copy(comment.excerpt),
        authorDisplayName: copy(comment.authorDisplayName ?? comment.author),
        at: comment.at ?? null,
      })
      : null,
    lastUpdate: row.updatedAt ?? row.lastUpdate?.at ?? null,
    escalated: row.escalated === true,
  })
}
