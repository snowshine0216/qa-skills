import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { writeIssuePreview } from '../../lib/customer/preview.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import {
  DIRTY_SUMMARY, HASH_REF, JIRA_BASE, LEAK, PENDING, seedCampaign,
} from './fixtures/origins.mjs'

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-origin-cases-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const listen = async (outputRoot) => {
  const server = createTrendsServer(createTrendsHttpOptions({
    outputRoot, runtime: { jiraBrowseBase: JIRA_BASE },
  }))
  onTestFinished(() => new Promise((resolve) => server.close(resolve)))
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return `http://127.0.0.1:${server.address().port}`
}

const json = async (base, path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

const membersUrl = (context, extra = '') => (
  `/api/origins/members?reportBuild=25.12&bucket=earlier-release&context=${encodeURIComponent(JSON.stringify(context))}${extra}`
)

describe('GET /api/origins case reads', () => {
  it('pinned case preview rejects changed origin context', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot)
    const base = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    const contextA = list.body.context
    const preview = await json(base, `${membersUrl(contextA)}&key=BCDA-9507`)
    expect(preview.response.status).toBe(200)
    expect(preview.body.memberIds).toEqual(['BCDA-9507'])
    expect(preview.body.rows).toHaveLength(1)
    const missing = await json(base, `${membersUrl(contextA)}&key=BCFR-NOPE`)
    expect(missing.response.status).toBe(404)
    const widened = await json(base, `${membersUrl(contextA)}&key=${PENDING}`)
    expect(widened.response.status).toBe(404)
    await appendLineageEdge(outputRoot, { key: PENDING, source: null, decision: 'unknown' })
    const stale = await json(base, `${membersUrl(contextA)}&key=BCDA-9507`)
    expect(stale.response.status).toBe(409)
    expect(stale.body).toEqual(expect.objectContaining({ error: 'stale_context', expected: contextA }))
  })

  it('origin summary sanitizes customer names credentials and paths', async () => {
    const outputRoot = tempCampaign()
    const seeded = await seedCampaign(outputRoot)
    await writeIssuePreview(seeded.published, [
      { key: 'BCDA-9507', summary: DIRTY_SUMMARY, status: 'Done', customers: ['Acme Fixture Co'] },
      {
        key: 'BCED-4705',
        summary: 'Acme Fixture Co INC111 /Users/xuyin/secret/only.json https://evil.example/x',
        status: 'Done', customers: ['Acme Fixture Co'],
      },
      { key: PENDING, summary: DIRTY_SUMMARY, status: 'Done', customers: ['Acme Fixture Co'] },
    ])
    const base = await listen(outputRoot)
    const list = await json(base, '/api/origins?reportBuild=25.12')
    const members = await json(base, membersUrl(list.body.context))
    const row = members.body.rows.find((item) => item.key === 'BCDA-9507')
    const empty = members.body.rows.find((item) => item.key === 'BCED-4705')
    expect(members.response.status).toBe(200)
    expect(row.summary).not.toMatch(LEAK)
    expect(row.summary).toContain('dashboard')
    expect(row.summary).not.toContain('<b>')
    expect(row.summary).toContain('&lt;b&gt;ok&lt;/b&gt;')
    expect(row.jiraUrl).toBe(`${JIRA_BASE}/browse/BCDA-9507`)
    expect(row.evidenceRefs).toEqual([HASH_REF])
    expect(row.reasons).toContain('evidence-locator-withheld')
    expect(row).not.toHaveProperty('customers')
    expect(empty.summary).toBe('')
    expect(empty.reasons).toContain('summary-unavailable')
    expect(members.text).not.toMatch(LEAK)
  })
})
