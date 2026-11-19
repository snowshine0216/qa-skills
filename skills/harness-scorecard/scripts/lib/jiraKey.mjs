// The strict Jira key rule is shared with lib/qa-plans (reader issue lint); it lives in
// lib/jira/jiraKey.mjs. Re-exported here so the scorecard's readers keep their import path.
export { JIRA_KEY, firstJiraKey, isJiraKey } from '../../../../lib/jira/jiraKey.mjs'
