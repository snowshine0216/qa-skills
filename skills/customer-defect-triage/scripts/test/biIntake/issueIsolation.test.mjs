// One bad BI issue must not block the hour: it is reported by key and the
// other issues are still ingested and notified. Only an all-bad hour degrades,
// and then hour_refresh_incomplete names every failing key.
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { readBiSnapshot } from '../../lib/biIntake/store.mjs'
import { bundle, fields, harness } from './fixtures.mjs'

const dropCustomers = (issue) => ({ ...issue, fields: Object.fromEntries(Object.entries(issue.fields)
  .filter(([name]) => name !== fields.affectedCustomers.fieldId)) })
const breakKeys = (reads, bad) => ({ ...reads, getIssue: async (config, key) => {
  const issue = await reads.getIssue(config, key)
  return bad.includes(key) ? dropCustomers(issue) : issue
} })
const rowKeys = (projection) => projection.rows.map((row) => row.issueKey ?? row.key).filter((key) => /^BI-/.test(key)).sort()

it('ingests and notifies the good issues and reports the bad one by key', async () => {
  const good = await harness([bundle('BI-1'), bundle('BI-2', { components: [] })])
  const h = await harness([bundle('BI-1'), bundle('BI-2', { components: [] }), bundle('BI-3')])
  try {
    const baseline = await refreshHour(good.options)
    const result = await refreshHour({ ...h.options, jiraReads: breakKeys(h.options.jiraReads, ['BI-3']) })
    expect(result.projection.health.status).not.toBe('degraded')
    expect(rowKeys(result.projection)).toEqual(rowKeys(baseline.projection))
    expect(rowKeys(result.projection)).not.toContain('BI-3')
    expect(h.posted.length).toBe(good.posted.length)
    expect(h.posted.length).toBeGreaterThan(0)
    expect(result.failure).toMatchObject({ code: 'bi_issue_ingest_incomplete', issueKeys: ['BI-3'] })
    expect(result.failure.issues[0]).toMatchObject({ issueKey: 'BI-3', code: 'bi_issue_ingest_failed' })
    const snapshot = await readBiSnapshot(join(h.outputDir, 'bi-intake'))
    expect(snapshot.issueFailures.map((f) => f.issueKey)).toEqual(['BI-3'])
    expect(snapshot.trackedKeys).toContain('BI-3')
  } finally {
    await rm(good.outputDir, { recursive: true, force: true })
    await rm(h.outputDir, { recursive: true, force: true })
  }
})

it('degrades an all-bad hour with hour_refresh_incomplete naming every key', async () => {
  const h = await harness([bundle('BI-1'), bundle('BI-2', { components: [] })])
  try {
    const result = await refreshHour({ ...h.options, jiraReads: breakKeys(h.options.jiraReads, ['BI-1', 'BI-2']) })
    expect(result.projection.health).toMatchObject({ status: 'degraded', reason: 'hour_refresh_incomplete', issueKeys: ['BI-1', 'BI-2'] })
    expect(result.failure).toMatchObject({ code: 'hour_refresh_incomplete', issueKeys: ['BI-1', 'BI-2'] })
    expect(result.failure.issues.map((f) => f.issueKey).sort()).toEqual(['BI-1', 'BI-2'])
    expect(h.posted).toEqual([])
    expect(await readBiSnapshot(join(h.outputDir, 'bi-intake'))).toBeNull()
  } finally {
    await rm(h.outputDir, { recursive: true, force: true })
  }
})
