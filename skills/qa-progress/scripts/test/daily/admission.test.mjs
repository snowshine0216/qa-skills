import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
const JQL = 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC'
const issue = (key, created, outcome = 'pass') => ({ id: key.slice(4), key, fields: { labels: [`ai-verify-${outcome}`], comment: {
  startAt: 0, total: 1, comments: [{ created, body: `ai-verify: ${outcome} — synthetic outcome` }] } } })
const readReport = result => JSON.parse(readFileSync(result.paths.reportPath))
test('daily admits exact authoritative RTT comment times after pagination, never issue or fetch times', async () => {
  const s = space()
  try {
    const result = await s.cli(request({ sources: [{ sourceId: 'ai-verify-pass' }] }), { schema: 'qa-progress-source-package/v1',
      search: [{ jql: JQL, pages: [
        { token: null, response: { issues: [issue('SYN-1', '2026-10-24T09:56:19.999Z'), issue('SYN-2', '2026-10-24T17:56:20+08:00')], nextPageToken: 'page2' } },
        { token: 'page2', response: { issues: [issue('SYN-3', '2026-10-25T09:56:19.999Z'), issue('SYN-4', '2026-10-25T09:56:20Z'), issue('SYN-5', undefined)] } },
      ] }] })
    expect(result).toMatchObject({ exitCode: 0, status: 'partial' })
    const collection = JSON.parse(readFileSync(join(result.paths.runDir, 'source/collection.json')))
    expect(collection.observations.map(item => item.key)).toEqual(['SYN-2', 'SYN-3'])
    expect(readReport(result).gaps).toContainEqual(expect.objectContaining({ code: 'missing-event-time', sourceId: 'ai-verify-pass' }))
    expect(readReport(result).streams[0].details).toHaveLength(2)
    expect(readReport(result).streams[0].handled).toBeNull()
  } finally { s.cleanup() }
})
