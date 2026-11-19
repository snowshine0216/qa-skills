import { expect, it } from 'vitest'
import * as shared from '../../../../lib/jira/jiraKey.mjs'
import { JIRA_KEY, firstJiraKey, isJiraKey } from '../lib/jiraKey.mjs'

// The strict key rule lives in lib/jira/jiraKey.mjs; this path re-exports it unchanged.
it('re-exports the shared strict Jira key rule', () => {
  expect(JIRA_KEY).toBe(shared.JIRA_KEY)
  expect(isJiraKey).toBe(shared.isJiraKey)
  expect(firstJiraKey).toBe(shared.firstJiraKey)
})
