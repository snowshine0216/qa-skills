import { buildTriageRow } from '../../view/row.mjs'
import { attentionFacts, attentionTitle } from '../attention-fields.mjs'
import { issueKindLabel } from '../../view/issue-kind.mjs'

// A separate notification purpose: source text is plain, never a mention identity.
export const plainReminderText = (value) => typeof value === 'string'
  ? value.replace(/<[^>]*>/g, '').replaceAll('@', '＠') : value
export const plainReminderValue = (value) => {
  if (Array.isArray(value)) return value.map(plainReminderValue)
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, plainReminderValue(item)]),
  )
  return plainReminderText(value)
}
export const reviewFieldsOf = (row, jiraBaseUrl) => {
  const view = buildTriageRow(row, jiraBaseUrl)
  return plainReminderValue({ issueKey: view.issueKey, summary: view.summary,
    jiraUrl: view.jiraUrl, label: issueKindLabel(row), title: attentionTitle(view),
    facts: attentionFacts(view, row).facts })
}
