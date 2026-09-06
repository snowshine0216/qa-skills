import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPopulationJql, loadSourceConfig } from '../../lib/source/jql.mjs'
import {
  indexSearchFields,
  populationSearchFields,
  recordSearchFields,
} from '../../lib/source/fields.mjs'

const CONFIG_PATH = join(dirname(fileURLToPath(import.meta.url)), '../../../config/jira-source.json')

describe('buildPopulationJql', () => {
  it('builds the spec population JQL from source config', () => {
    const config = loadSourceConfig(CONFIG_PATH)
    const jql = buildPopulationJql(config)
    expect(jql).toBe(
      'issuetype = Defect AND cf[10355] IS NOT EMPTY AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)',
    )
    expect(jql).not.toMatch(/statusCategory/)
    expect(jql).not.toMatch(/Escalat|Unscheduled/)
    expect(jql).not.toMatch(/BCSA|QAC|BCEN|BHDE/)
    expect(config.projects).toEqual(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'])
  })
})

describe('recordSearchFields', () => {
  it('requests field-only Jira-as-is columns and omits customer text', () => {
    const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
    const fields = recordSearchFields(config)
    expect(fields).toEqual([
      'key',
      'project',
      'created',
      'resolutiondate',
      'status',
      'customfield_10422',
      'customfield_10126',
      'customfield_10040',
      'customfield_10043',
      'customfield_10044',
    ])
    expect(fields).not.toContain('summary')
    expect(fields).not.toContain('description')
    expect(fields).not.toContain('comment')
    expect(fields).not.toContain('customfield_10355')
    expect(fields).not.toContain('customfield_10454')
  })
})

describe('populationSearchFields', () => {
  it('adds index-only customer fields without putting them on the record field list', () => {
    const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
    const record = recordSearchFields(config)
    const index = indexSearchFields(config)
    const population = populationSearchFields(config)
    expect(record).not.toContain('customfield_10355')
    expect(record).not.toContain('customfield_10454')
    expect(index).toEqual(['customfield_10355', 'customfield_10454'])
    expect(population).toEqual([...record, 'customfield_10355', 'customfield_10454', 'summary'])
    expect(population).toContain('summary')
    expect(record).not.toContain('summary')
    expect(new Set(population).size).toBe(population.length)
  })
})
