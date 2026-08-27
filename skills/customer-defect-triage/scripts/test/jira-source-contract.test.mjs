import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { buildOpenScopeJql } from '../lib/jira-source.mjs'
import { LIVE_SOURCE_PROJECTS } from '../lib/source-scope.mjs'

const configPath = new URL('../../config/jira-source.json', import.meta.url)

describe('revised source JQL contract', () => {
  it('contains each of the exact five projects once and excludes BCEN and BHDE', async () => {
    const config = JSON.parse(await readFile(configPath, 'utf8'))
    const jql = buildOpenScopeJql(config)

    expect(jql).toBe(
      'issuetype = "Defect" AND statusCategory != Done AND "cf[10355]" IS NOT EMPTY ' +
      'AND project IN (BCFR, BCED, BCDA, BCVE, BCIN) ' +
      'AND ("cf[10126]" = "Yes" OR "cf[10422]" = "Unscheduled" OR "cf[10422]" IS EMPTY) ' +
      'ORDER BY updated ASC, key ASC'
    )
    for (const project of ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN']) {
      expect(jql.split(project)).toHaveLength(2)
    }
    expect(jql).not.toContain('BCEN')
    expect(jql).not.toContain('BHDE')
  })

  it('builds live-seven JQL from a committed-config override and excludes BCEN and BHDE', async () => {
    const config = JSON.parse(await readFile(configPath, 'utf8'))
    const jql = buildOpenScopeJql({ ...config, projects: [...LIVE_SOURCE_PROJECTS] })

    expect(jql).toContain('project IN (BCFR, BCED, BCDA, BCVE, BCIN, BCSA, QAC)')
    expect(jql).toContain('"Urgent Research"')
    for (const project of LIVE_SOURCE_PROJECTS) {
      expect(jql.split(project)).toHaveLength(2)
    }
    expect(jql).not.toContain('BCEN')
    expect(jql).not.toContain('BHDE')
  })

  it.each([
    ['partial scope', ['BCFR']],
    ['sixth project', ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCXX']],
  ])('rejects a %s configuration instead of generating a weakened query', async (_label, projects) => {
    const config = JSON.parse(await readFile(configPath, 'utf8'))
    expect(() => buildOpenScopeJql({ ...config, projects })).toThrow('Source scope must be exactly')
  })
})
