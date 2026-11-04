import { definitionsFor, AI_VERIFY_SOURCE_IDS } from '../../../../lib/sources/definitions.mjs'
import { localFixture, catalog } from '../../sync/fixtures/local.mjs'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from '../../../../lib/dashboard/source.mjs'

export const site = 'strategyagile.atlassian.net'
export const observedAt = '2026-10-29T00:00:00Z'
export const comment = (id, day, outcome = 'pass', note = '') => ({ id,
  body: `ai-verify: ${outcome}${note ? ' ' + note : ''}`, created: `2026-10-${day}T10:00:00+0800` })
export const issue = (comments = [comment('e2', '27')], outcome = 'pass', id = '42', key = 'OLD-1') => ({ id, key,
  self: `https://${site}/rest/api/3/issue/${id}`, fields: { labels: [`ai-verify-${outcome}`],
    comment: { startAt: 0, total: comments.length, comments } } })

export function providerPackage(issues = [issue()]) {
  return { schema: 'qa-progress-source-package/v1',
    search: definitionsFor(AI_VERIFY_SOURCE_IDS.map(sourceId => ({ sourceId }))).map((definition, index) => ({
      jql: definition.query, pages: [{ token: null, response: { issues: index === 0 ? issues : [] } }] })),
    changelog: Object.fromEntries(issues.map(item => [item.key, { values: [] }])) }
}
export function fixture(sourcePackage = providerPackage()) {
  const value = localFixture()
  catalog(value, [])
  const bytes = JSON.stringify(sourcePackage)
  writeFileSync(join(value.root, 'provider.json'), bytes)
  return { ...value, rtt: { mode: 'replay', site, observedAt,
    package: { path: 'provider.json', sha256: sha256(bytes) } } }
}
export const eventId = commentId => `rtt:${site}:42:comment:${commentId}`

// A live-mode fixture whose synthetic Jira answers any Sync-bounded RTT query with the package's full-read pages.
export const unboundedJql = jql => typeof jql === 'string' ? jql.replace(/ AND updated >= "[^"]*"/, '') : jql
export const anyBoundReplay = request => (config, method, path, body) =>
  request(config, method, path, body?.jql ? { ...body, jql: unboundedJql(body.jql) } : body)
