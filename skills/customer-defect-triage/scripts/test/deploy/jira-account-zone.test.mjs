import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { resolveJiraAccountZone, runHourRefresh } from '../../lib/deploy/refresh.mjs'

const config = { baseUrl: 'https://jira.example', email: 'bot@example', token: 'x' }

describe('resolveJiraAccountZone', () => {
  it('keeps a configured timezone and does not call myself', async () => {
    const request = vi.fn()
    const jiraConfig = { ...config, timeZone: 'America/New_York' }
    await expect(resolveJiraAccountZone({ jiraConfig, request })).resolves.toEqual(jiraConfig)
    expect(request).not.toHaveBeenCalled()
  })

  it('reads the account timezone from the injected myself request', async () => {
    const request = vi.fn(async () => ({ timeZone: 'America/New_York' }))
    await expect(resolveJiraAccountZone({ jiraConfig: config, request })).resolves.toEqual({
      ...config, timeZone: 'America/New_York',
    })
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith(config, 'GET', '/rest/api/3/myself')
  })

  it('throws when the myself payload has no timezone', async () => {
    const request = vi.fn(async () => ({ accountId: 'abc' }))
    await expect(resolveJiraAccountZone({ jiraConfig: config, request }))
      .rejects.toThrow('Jira account timezone is missing')
    expect(request).toHaveBeenCalledWith(config, 'GET', '/rest/api/3/myself')
  })
})

const seedPreviousHour = async (outputDir) => {
  const hourDir = join(outputDir, 'runtime/hours/run-2026-10-10T01')
  await mkdir(hourDir, { recursive: true })
  await writeFile(join(hourDir, 'projection.json'), `${JSON.stringify({ rows: [], roster: [] })}\n`)
}

describe('runHourRefresh', () => {
  it('publishes a degraded hour when myself has no timezone', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'jira-account-zone-'))
    const request = vi.fn(async () => ({}))
    const jiraConfig = { ...config, timeout: 1 }
    try {
      await seedPreviousHour(outputDir)
      const refreshed = await runHourRefresh({
        outputDir, runId: 'run-2026-10-12T04', now: '2026-10-12T04:00:00.000Z',
        jiraConfig, jiraReads: { request },
      })
      expect(refreshed).toMatchObject({ result: { status: 'degraded' } })
      expect(request).toHaveBeenCalledWith(jiraConfig, 'GET', '/rest/api/3/myself')
      expect(outputDir.startsWith(tmpdir())).toBe(true)
    } finally {
      await rm(outputDir, { recursive: true, force: true })
    }
  })
})
