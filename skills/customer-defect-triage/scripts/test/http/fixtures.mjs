import directory from '../../../config/operator-directory.json' with { type: 'json' }
import {
  JIRA_BASE, acceptedRow, escalatedRow, journalEvent, movement, nonTriageProcessed,
  operatorDirectory, projection, sourceRow,
} from '../view/fixtures.mjs'

export const snapshot = (overrides = {}) => {
  const rows = [escalatedRow(), acceptedRow(), sourceRow(), nonTriageProcessed()]
  const base = projection(rows, {
    movements: [movement()],
    journal: [journalEvent()],
    operators: operatorDirectory(),
  })
  return {
    ...base,
    operators: operatorDirectory(),
    jiraBaseUrl: JIRA_BASE,
    ...overrides,
  }
}

export const trackingReader = (payload = snapshot()) => {
  const calls = []
  const readProjection = async () => {
    calls.push('readProjection')
    return payload
  }
  return { readProjection, calls, payload }
}

export const forbiddenClients = () => ({
  jira: { getIssue: async () => { throw new Error('jira must not be called') } },
  model: { complete: async () => { throw new Error('model must not be called') } },
  teams: { send: async () => { throw new Error('teams must not be called') } },
  feishu: { send: async () => { throw new Error('feishu must not be called') } },
})

export const stubAdapter = (overrides = {}) => ({
  assign: async ({ issueKey, body }) => ({
    status: 200,
    body: { issueKey, state: 'completed', selectedAccountId: body?.selectedAccountId ?? null },
  }),
  repairAssignmentComment: async ({ issueKey, body }) => ({
    status: 200,
    body: { issueKey, state: 'completed', commandId: body?.commandId ?? null },
  }),
  ...overrides,
})

export const enabledOperators = directory.operators
  .filter((row) => row.enabled)
  .map(({ accountId, displayName }) => ({ accountId, displayName }))
