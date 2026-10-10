import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { searchJqlPages } from '../../../../../lib/jira/client.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness, fields } from './fixtures.mjs'

it('uses one initial census then paged incremental discovery plus tracked closure and membership reconciliation', async () => {
  const sources = ['BI-1', 'BI-2', 'BI-3', 'BI-4'].map((key) => bundle(key))
  const h = await harness(sources)
  try {
    const first = await refreshHour(h.options)
    expect(first.bi.queryEvidence.openPages).toBe(2)
    const initialQueries = h.requests.filter((body) => body.jql.includes('project = BI'))
    expect(initialQueries.every((body) => body.jql.includes('statusCategory != Done'))).toBe(true)
    sources[1].issue.fields.status = { name: 'Closed', statusCategory: { key: 'done' } }
    sources[2].issue.fields[fields.affectedCustomers.fieldId] = ''
    sources.push(bundle('BI-5', { issuetype: { name: 'Story' }, components: [] }),
      bundle('BI-99', { issuetype: { name: 'Story' }, [fields.affectedCustomers.fieldId]: '' }))
    const queries = []
    const beforeHydrated = h.hydrated.length
    const reads = { ...h.options.jiraReads, searchJqlPages: (config, body) => {
      queries.push(body)
      if (!body.jql.includes('project = BI') || !body.jql.includes('updated >=')) {
        return h.options.jiraReads.searchJqlPages(config, body)
      }
      return searchJqlPages(config, body, { request: async (_config, _method, _path, request) =>
        request.nextPageToken ? { issues: [{ key: 'BI-3' }, { key: 'BI-5' }, { key: 'BI-99' }, { key: 'BI-5' }] }
          : { issues: [{ key: 'BI-2' }], nextPageToken: 'next' } })
    } }
    const next = await refreshHour({ ...h.options, jiraReads: reads,
      runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
    const biQueries = queries.filter((body) => body.jql.includes('project = BI'))
    expect(biQueries).toHaveLength(1)
    expect(biQueries[0].jql).toContain('updated >= "2026-10-10 03:00"')
    expect(biQueries[0].jql).not.toMatch(/statusCategory|issuetype|Affected Customers/)
    expect(next.bi.queryEvidence).toMatchObject({ openPages: 0, changedPages: 2 })
    expect(next.bi.trackedKeys.slice().sort()).toEqual(['BI-1', 'BI-4', 'BI-5'])
    expect(next.projection.rows.map((row) => row.issueKey).sort()).toEqual(['BI-1', 'BI-4', 'BI-5'])
    expect(h.hydrated.slice(beforeHydrated).sort()).toEqual(['BI-1', 'BI-2', 'BI-3', 'BI-4', 'BI-5', 'BI-99'])
    const snapshot = JSON.parse(await readFile(next.bi.snapshotPath, 'utf8'))
    expect(snapshot.cursor.watermark).toBe('2026-10-10T04:00:00.000Z')
    expect(snapshot.records.find((record) => record.issueKey === 'BI-5')).toMatchObject({
      project: 'BI', issueType: 'Story', customerIssueKind: 'enhancement',
      scopeAssessment: { verdict: 'needs-scope-review' },
    })
    expect(JSON.parse(await readFile(join(h.outputDir, 'bi-intake/current.json'), 'utf8')).runId).toBe(next.bi.runId)
    expect(h.posted).toHaveLength(5)
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})
