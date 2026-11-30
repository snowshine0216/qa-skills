// Per-assignee auto-close: an auto-mode pass whose Jira assignee is on this list is closed without
// DEFECT_VERIFY_AUTO_CLOSE=true. The default list is xuyin's own account; DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES
// (comma-separated Jira account ids) replaces it, and an empty value turns the per-assignee close off. Pure.

/** Jira account id of xuyin (Xue Yin), the default auto-close assignee. */
export const DEFAULT_AUTO_CLOSE_ASSIGNEES = Object.freeze(['5c6689ca27daf22edc5dc5be'])

/** env → the account ids whose passed defects close directly. */
export const autoCloseAssigneesOf = (env) => {
  const raw = env?.DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES
  if (typeof raw !== 'string') return DEFAULT_AUTO_CLOSE_ASSIGNEES
  return raw.split(',').map((id) => id.trim()).filter((id) => id !== '')
}

/** A raw Jira issue + env → true when the issue's assignee is on the auto-close list. */
export const assigneeAutoCloses = (issue, env) => {
  const accountId = issue?.fields?.assignee?.accountId
  return typeof accountId === 'string' && autoCloseAssigneesOf(env).includes(accountId)
}
