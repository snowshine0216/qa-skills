import { scopeText } from '../biIntake/others.mjs'

const textBlock = (text) => ({ type: 'TextBlock', text: scopeText(text), wrap: true })

export const scopeCard = (notice) => Object.freeze({
  body: [textBlock(`${notice.issueKey} · ${notice.issueType}`),
    textBlock(notice.summary), textBlock(`Scope Verdict: ${notice.scopeVerdict}`),
    textBlock(notice.scopeReason)],
  actions: [{ type: 'Action.OpenUrl', title: 'View in Jira', url: notice.jiraUrl }],
  mentions: [],
})
