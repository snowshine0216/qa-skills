// Jira issue key extraction for the seen-key registry. Pure. Over-collection is safe:
// jira-github-reader only keeps keys that really carry an AI label.
const KEY = /\b([A-Z][A-Z0-9]{1,9})-(\d+)\b(?!_\d)/g
const NOT_PROJECTS = new Set(['UTC', 'GMT', 'ISO', 'SHA', 'UTF', 'RFC', 'TC'])

export const extractJiraKeys = (text) =>
  [...new Set([...String(text ?? '').matchAll(KEY)].filter((m) => !NOT_PROJECTS.has(m[1])).map((m) => `${m[1]}-${m[2]}`))].sort()
