import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { readBiSnapshot } from '../../lib/biIntake/store.mjs'
import { bundle, fields, harness } from './fixtures.mjs'

const failedDelivery = { postAdaptiveCard: async () => { throw new Error('503 fixture unavailable') } }
const without = (value, key) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))
const removeCapture = [
  ['issue key', (issue) => without(issue, 'key')],
  ['project.key', (issue) => ({ ...issue, fields: { ...issue.fields,
    project: without(issue.fields.project, 'key') } })],
  ['issuetype.name', (issue) => ({ ...issue, fields: { ...issue.fields,
    issuetype: without(issue.fields.issuetype, 'name') } })],
  ['status.statusCategory.key', (issue) => ({ ...issue, fields: { ...issue.fields,
    status: { ...issue.fields.status,
      statusCategory: without(issue.fields.status.statusCategory, 'key') } } })],
  ...Object.entries(fields).map(([name, field]) => [`catalog ${name}`,
    (issue) => ({ ...issue, fields: without(issue.fields, field.fieldId) })]),
]
const readsWithOmission = (reads, omit) => {
  const getIssue = reads.getIssue
  return { ...reads, getIssue: async (...args) => {
    const issue = await getIssue(...args)
    return omit({ ...issue, fields: { ...issue.fields, updated: '2026-10-10T04:00:00.000Z' } })
  } }
}

it.each(removeCapture)('retains the tracked BI snapshot and pending notice when %s is omitted', async (_name, omit) => {
  const h = await harness([bundle('BI-2', { components: [] })])
  try {
    const first = await refreshHour({ ...h.options, clients: failedDelivery })
    const root = join(h.outputDir, 'bi-intake')
    const currentBefore = await readFile(join(root, 'current.json'), 'utf8')
    const snapshotBefore = await readBiSnapshot(root)
    const snapshotBytes = await readFile(snapshotBefore.snapshotPath, 'utf8')
    const queuePath = first.notification.scope.path
    const queueBefore = await readFile(queuePath, 'utf8')
    const jiraReads = readsWithOmission(h.options.jiraReads, omit)
    const next = await refreshHour({ ...h.options, jiraReads, clients: failedDelivery,
      runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })

    expect(next.result.status).toBe('degraded')
    expect(next.projection.health.status).toBe('degraded')
    expect(next.projection.rows).toEqual(first.projection.rows)
    expect(await readFile(join(root, 'current.json'), 'utf8')).toBe(currentBefore)
    expect(await readFile(snapshotBefore.snapshotPath, 'utf8')).toBe(snapshotBytes)
    expect(await readFile(queuePath, 'utf8')).toBe(queueBefore)
    expect(snapshotBefore.cursor.watermark).toBe('2026-10-10T03:00:00.000Z')
    expect(snapshotBefore.trackedKeys).toEqual(['BI-2'])
    expect(JSON.parse(queueBefore).items.map((item) => item.status)).toEqual(['uncertain'])
  } finally {
    await rm(h.outputDir, { recursive: true, force: true })
  }
})

it.each(removeCapture)('rejects an initial BI result when %s is omitted', async (_name, omit) => {
  const h = await harness([bundle('BI-2', { components: [] })])
  try {
    const result = await refreshHour({ ...h.options,
      jiraReads: readsWithOmission(h.options.jiraReads, omit), clients: failedDelivery })

    expect(result.result.status).toBe('degraded')
    expect(result.projection.health.status).toBe('degraded')
    expect(result.projection.rows).toEqual([])
    expect(result.reused).toBe(true)
    expect(await readBiSnapshot(join(h.outputDir, 'bi-intake'))).toBeNull()
  } finally {
    await rm(h.outputDir, { recursive: true, force: true })
  }
})

it.each([null, []])('accepts explicit customer removal with %j and advances the BI cursor', async (customers) => {
  const h = await harness([bundle('BI-2', { components: [] })])
  try {
    const first = await refreshHour({ ...h.options, clients: failedDelivery })
    const getIssue = h.options.jiraReads.getIssue
    const jiraReads = { ...h.options.jiraReads, getIssue: async (...args) => {
      const issue = await getIssue(...args)
      return { ...issue, fields: { ...issue.fields, updated: '2026-10-10T04:00:00.000Z',
        [fields.affectedCustomers.fieldId]: customers } }
    } }
    const result = await refreshHour({ ...h.options, jiraReads, clients: failedDelivery,
      runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
    const snapshot = await readBiSnapshot(join(h.outputDir, 'bi-intake'))
    const queue = JSON.parse(await readFile(first.notification.scope.path, 'utf8'))

    expect(result.result.status).toBe('complete')
    expect(result.projection.rows).toEqual([])
    expect(snapshot.cursor.watermark).toBe('2026-10-10T04:00:00.000Z')
    expect(snapshot.records).toEqual([])
    expect(snapshot.trackedKeys).toEqual([])
    expect(queue.items).toEqual([])
  } finally {
    await rm(h.outputDir, { recursive: true, force: true })
  }
})

it.each([
  ['project', (issue) => ({ ...issue, fields: { ...issue.fields,
    project: { ...issue.fields.project, key: 'BCFR' } } })],
  ['issue type', (issue) => ({ ...issue, fields: { ...issue.fields,
    issuetype: { ...issue.fields.issuetype, name: 'Task' } } })],
])('accepts a fully captured unsupported %s as a membership removal', async (_name, change) => {
  const h = await harness([bundle('BI-2', { components: [] })])
  try {
    const first = await refreshHour({ ...h.options, clients: failedDelivery })
    const getIssue = h.options.jiraReads.getIssue
    const jiraReads = { ...h.options.jiraReads, getIssue: async (...args) => {
      const issue = await getIssue(...args)
      return change({ ...issue, fields: { ...issue.fields, updated: '2026-10-10T04:00:00.000Z' } })
    } }
    const result = await refreshHour({ ...h.options, jiraReads, clients: failedDelivery,
      runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
    const snapshot = await readBiSnapshot(join(h.outputDir, 'bi-intake'))
    const queue = JSON.parse(await readFile(first.notification.scope.path, 'utf8'))

    expect(result.result.status).toBe('complete')
    expect(result.projection.rows).toEqual([])
    expect(snapshot.cursor.watermark).toBe('2026-10-10T04:00:00.000Z')
    expect(snapshot.records).toEqual([])
    expect(snapshot.trackedKeys).toEqual([])
    expect(queue.items).toEqual([])
  } finally {
    await rm(h.outputDir, { recursive: true, force: true })
  }
})
