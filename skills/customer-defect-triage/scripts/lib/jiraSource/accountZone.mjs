import { jiraRequest } from '../../../../../lib/jira/client.mjs'

const namedZone = (timeZone) =>
  typeof timeZone === 'string' && timeZone.trim() !== '' ? timeZone : ''

export async function resolveJiraAccountZone({ jiraConfig, request = jiraRequest }) {
  const configured = namedZone(jiraConfig?.timeZone)
  if (configured) return { ...jiraConfig, timeZone: configured }
  const myself = await request(jiraConfig, 'GET', '/rest/api/3/myself')
  const timeZone = namedZone(myself?.timeZone)
  if (!timeZone) throw new Error('Jira account timezone is missing')
  return { ...jiraConfig, timeZone }
}
