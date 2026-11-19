// Jira keys, strictly. Pure. A key is a 2+ character project, a dash and a number (`BCIN-10864`).
// Run-local ids are never keys: I-xx (issue), B-xx (blocker), X-xx (exclusion) fail the 2+
// character rule, and TC-xx (test case) and DC-xx (defect candidate) are refused by prefix.
export const JIRA_KEY = /^[A-Z][A-Z0-9_]+-\d+$/
const RUN_LOCAL = /^(?:TC|DC)-/
const TOKEN = /\b[A-Z][A-Z0-9_]+-\d+\b/g

export const isJiraKey = (s) => typeof s === 'string' && JIRA_KEY.test(s) && !RUN_LOCAL.test(s)

// The first whole-word Jira key in free text (a `- Jira:` line, a table cell), or null.
export const firstJiraKey = (text) => (String(text ?? '').match(TOKEN) ?? []).find(isJiraKey) ?? null
