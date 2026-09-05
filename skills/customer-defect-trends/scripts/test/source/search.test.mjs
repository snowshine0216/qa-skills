import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHANGELOG_CONCURRENCY, fetchChangelogs, searchPopulation } from '../../lib/source/search.mjs'

const config = JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../config/jira-source.json'),
  'utf8',
))

describe('searchPopulation', () => {
  it('searches with population JQL and population fields including index-only customer columns', async () => {
    const calls = []
    const issues = [{ key: 'BCFR-S001', fields: {} }]
    const adapter = {
      searchJqlPages: async (jiraConfig, body) => {
        calls.push({ jiraConfig, body })
        return { issues }
      },
    }
    const result = await searchPopulation({ adapter, config, jiraConfig: { fixture: true } })
    expect(result).toEqual(issues)
    expect(calls).toHaveLength(1)
    expect(calls[0].jiraConfig).toEqual({ fixture: true })
    expect(calls[0].body.jql).toContain('cf[10355] IS NOT EMPTY')
    expect(calls[0].body.fields).toContain('customfield_10355')
    expect(calls[0].body.fields).toContain('customfield_10454')
    expect(calls[0].body.fields).toContain('customfield_10040')
    expect(calls[0].body.fields).not.toContain('summary')
    expect(calls[0].body.fields).not.toContain('description')
    expect(calls[0].body.fields).not.toContain('comment')
  })
})

describe('fetchChangelogs', () => {
  it('caps concurrent changelog walks at 4', async () => {
    expect(CHANGELOG_CONCURRENCY).toBe(4)
    const keys = ['BCFR-S001', 'BCFR-S002', 'BCFR-S003', 'BCED-S002', 'BCDA-S001', 'BCVE-S001']
    let inflight = 0
    let maxInflight = 0
    const adapter = {
      getAllIssueChangelog: async (_config, key) => {
        inflight += 1
        maxInflight = Math.max(maxInflight, inflight)
        await new Promise((resolve) => setTimeout(resolve, 20))
        inflight -= 1
        return [{ created: '2026-01-12T00:00:00.000Z', items: [{ field: 'status', toString: 'Done' }], key }]
      },
    }
    const changelogs = await fetchChangelogs({ adapter, keys, jiraConfig: {} })
    expect(Object.keys(changelogs).sort()).toEqual([...keys].sort())
    expect(maxInflight).toBeLessThanOrEqual(4)
    expect(maxInflight).toBe(4)
  })
})
