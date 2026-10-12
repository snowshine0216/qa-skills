import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { searchJqlPages } from '../../../../../lib/jira/client.mjs'
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import defaults from '../../../config/jira-source.json' with { type: 'json' }
import mentions from '../../../config/teams-mention-directory.json' with { type: 'json' }

export const NOW = '2026-10-10T03:00:00.000Z'
export const REVISION = '2026-10-09T02:00:00.000Z'
export const fields = defaults.requiredFields
const catalog = async () => [
  ...Object.values(fields).map((item) => ({ id: item.fieldId, name: item.catalogName })),
  { id: 'customfield_team', name: 'Owning Team' },
  { id: 'customfield_project', name: 'Owning Project' },
]
export const bundle = (key, overrides = {}, comments = []) => ({
  issue: { key, fields: {
    summary: 'Library folder navigation', description: 'password=private-value',
    project: { key: key.split('-')[0], name: key.split('-')[0] },
    issuetype: { name: 'Defect' }, status: { name: 'Open', statusCategory: { key: 'new' } },
    created: '2026-10-01T00:00:00.000Z', updated: REVISION, priority: { name: 'High' },
    assignee: { accountId: 'css-1', displayName: 'Xiaoning Cui' },
    components: [{ name: 'BCFR' }],
    [fields.affectedCustomers.fieldId]: 'Acme', [fields.latestStatus.fieldId]: null,
    [fields.release.fieldId]: { name: 'Unscheduled' },
    [fields.executiveEscalation.fieldId]: { value: 'No' },
    [fields.caseStatusCandidate.fieldId]: null,
    ...overrides,
  } }, comments, changelog: [],
})

export async function harness(bundles = [], { baseline = true, fail, candidateOnlyKeys = [] } = {}) {
  const outputDir = await mkdtemp(join(tmpdir(), 'bi915-hour-'))
  if (baseline) {
    const path = join(outputDir, 'runtime/hours/run-2026-10-10T01')
    await mkdir(path, { recursive: true })
    await writeFile(join(path, 'projection.json'), JSON.stringify({ rows: [], roster: [] }))
  }
  const requests = []
  const hydrated = []
  const posted = []
  const readKey = (key) => {
    if (fail?.(key)) throw new Error('fixture hydration failed')
    hydrated.push(key)
    const found = bundles.find((item) => item.issue.key === key)
    if (!found) throw new Error(`unexpected key ${key}`)
    return found
  }
  const request = async (_config, _method, _path, body) => {
    requests.push(body)
    const bi = body.jql.includes('project = BI')
    const narrowedLegacy = !bi && /cf\[10126\]|updated [<>]=/.test(body.jql)
    const keys = bundles.filter((item) => (item.issue.fields.project.key === 'BI') === bi)
      .filter((item) => !narrowedLegacy || !candidateOnlyKeys.includes(item.issue.key))
      .map((item) => ({ key: item.issue.key }))
    if (body.nextPageToken) return { issues: [...keys.slice(1), keys[0]] }
    return keys.length > 1
      ? { issues: keys.slice(0, 1), nextPageToken: 'page-two' }
      : { issues: keys }
  }
  const options = {
    outputDir, runId: 'run-2026-10-10T03', now: NOW, currentCommit: () => execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    jiraConfig: { baseUrl: 'https://strategyagile.atlassian.net', timeZone: 'UTC' },
    jiraReads: {
      getJiraFields: catalog,
      searchJqlPages: (config, body) => searchJqlPages(config, body, { request }),
      getIssue: async (_config, key) => readKey(key).issue,
      getAllIssueComments: async (_config, key) => bundles.find((b) => b.issue.key === key).comments,
      getAllIssueChangelog: async (_config, key) => bundles.find((b) => b.issue.key === key).changelog,
      sleep: async () => {},
    },
    mentionDirectory: mentions,
    mentionApproval: { decision: 'approved', version: mentions.version },
    env: { TEAMS_WEBHOOK_URL: 'https://example.invalid/fixture' },
    clients: { postAdaptiveCard: async (_url, body, actions, entities) => {
      posted.push(buildAdaptiveCardPayload(body, actions, entities))
    } },
  }
  return { options, outputDir, posted, requests, hydrated }
}
