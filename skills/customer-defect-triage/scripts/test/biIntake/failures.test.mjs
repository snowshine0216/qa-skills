import { assertScopeNotice } from './others-fixtures.mjs'
import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { searchJqlPages } from '../../../../../lib/jira/client.mjs'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from './fixtures.mjs'

it.each(['snapshot.json', 'current.json'])('retains joined data and the BI cursor when %s publication fails', async (target) => {
  const h = await harness([bundle('BI-1'), bundle('BI-2', { components: [] })])
  const first = await refreshHour(h.options)
  const cursorPath = join(h.outputDir, 'bi-intake/current.json')
  const priorPointer = await readFile(cursorPath, 'utf8')
  const sent = h.posted.length
  const second = await refreshHour({ ...h.options, runId: 'run-2026-10-10T04',
    now: '2026-10-10T04:00:00.000Z', biIO: {
      rename: async (from, to) => {
        if (to.endsWith(target)) throw new Error('fixture disk full')
        return rename(from, to)
      },
    },
  })
  expect(second.reused).toBe(true)
  expect(second.projection.rows).toEqual(first.projection.rows)
  expect(second.projection.health.status).toBe('degraded')
  expect(await readFile(cursorPath, 'utf8')).toBe(priorPointer)
  expect(h.posted.length).toBe(sent)
  expect(JSON.parse(await readFile(second.projectionPath, 'utf8')).health.status).toBe('degraded')
})


it.each(['BI hydration', 'legacy search'])('preserves last good joined rows after incomplete %s', async (failure) => {
  const h = await harness([bundle('BCFR-1'), bundle('BI-1'), bundle('BI-2', { components: [] })])
  const first = await refreshHour(h.options)
  const cursorPath = join(h.outputDir, 'bi-intake/current.json')
  const priorPointer = await readFile(cursorPath, 'utf8')
  const sent = h.posted.length
  const reads = { ...h.options.jiraReads }
  if (failure === 'BI hydration') reads.getIssue = async (config, key) => {
    if (key === 'BI-2') throw new Error('fixture partial hydration')
    return h.options.jiraReads.getIssue(config, key)
  }
  else reads.searchJqlPages = async () => { throw new Error('fixture search unavailable') }
  const second = await refreshHour({ ...h.options, runId: 'run-2026-10-10T04',
    now: '2026-10-10T04:00:00.000Z', jiraReads: reads })
  expect(second.projection.rows).toEqual(first.projection.rows)
  expect(second.projection.health.status).toBe('degraded')
  expect(await readFile(cursorPath, 'utf8')).toBe(priorPointer)
  expect(h.posted.length).toBe(sent)
})


it('does not advance the legacy cursor when a presentation-only source is quarantined', async () => {
  const h = await harness([bundle('BCDA-9', {
    project: { key: 'BCDA', name: 'password=fixture-secret' },
    customfield_10422: { name: 'Scheduled Release' },
  }), bundle('BI-1')], { candidateOnlyKeys: ['BCDA-9'] })
  const result = await refreshHour(h.options)
  const state = JSON.parse(await readFile(join(h.outputDir, 'runs', h.options.runId, 'state.json'), 'utf8'))
  expect(state.sourceCursor.watermark).toBeNull()
  expect(result.projection.rows).toEqual([])
  expect(result.projection.health.status).toBe('degraded')
  expect(h.posted).toEqual([])
})


it('preserves the joined snapshot when BI page two fails after returning a partial keyset', async () => {
  const h = await harness([bundle('BI-1'), bundle('BI-2', { components: [] })])
  const first = await refreshHour(h.options)
  assertScopeNotice(h.posted, first.projection.rows.find((row) => row.issueKey === 'BI-2'), 'Needs scope review')
  const scopeQueue = await readFile(first.notification.scope.path, 'utf8')
  const pointer = await readFile(join(h.outputDir, 'bi-intake/current.json'), 'utf8')
  const reads = { ...h.options.jiraReads, searchJqlPages: (config, body) => {
    if (!body.jql.includes('project = BI')) return h.options.jiraReads.searchJqlPages(config, body)
    return searchJqlPages(config, body, { request: async (_config, _method, _path, requestBody) => {
      if (requestBody.nextPageToken) throw new Error('fixture page-two failure')
      return { issues: [{ key: 'BI-1' }], nextPageToken: 'next' }
    } })
  } }
  const repeat = await refreshHour({ ...h.options, jiraReads: reads, runId: 'run-2026-10-10T04',
    now: '2026-10-10T04:00:00.000Z' })
  expect(repeat.projection.rows).toEqual(first.projection.rows)
  expect(repeat.notification.skipped).toBe('incomplete_lanes')
  expect(await readFile(join(h.outputDir, 'bi-intake/current.json'), 'utf8')).toBe(pointer)
  expect(h.posted).toHaveLength(2)
  expect(await readFile(first.notification.scope.path, 'utf8')).toBe(scopeQueue)
})

it('does not commit a BI cursor when outside ownership source metadata requires quarantine', async () => {
  const h = await harness([
    bundle('BI-1'), bundle('BI-2', { components: [],
      project: { key: 'BI', name: 'password=fixture-secret' }, customfield_project: { value: 'EXTERNAL' },
    }),
  ])
  const result = await refreshHour(h.options)
  expect(result.projection.rows).toEqual([])
  expect(result.projection.health.status).toBe('degraded')
  await expect(readFile(join(h.outputDir, 'bi-intake/current.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(h.posted).toEqual([])
})
