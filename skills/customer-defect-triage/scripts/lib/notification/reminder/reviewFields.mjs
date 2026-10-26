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
  const aiProposed = row.disposition === 'accepted'
  const facts = attentionFacts(view, row).facts
  const proposal = facts.find((fact) => fact.title === 'AI proposal')?.value
  const schedulingExplanation = aiProposed ? `AI proposed · ${proposal ?? 'Accepted proposal'}`
    : `Human review · ${proposal ?? 'No accepted AI proposal; human scheduling review required'}`
  return plainReminderValue({ issueKey: view.issueKey, summary: view.summary,
    jiraUrl: view.jiraUrl, schedulingKind: aiProposed ? 'ai-proposed' : 'human-review',
    schedulingExplanation, label: issueKindLabel(row), title: attentionTitle(view),
    facts })
}
