import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { featureJql, isReleaseToken } from '../../lib/analytics/releaseJql.mjs'

const CONFIG_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../config/release-cohort.json',
)

const loadConfig = () => JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))

const PROJECTS = [
  'BI-Integrations CTC',
  'BI-Modeling Editors CTC',
  'BI-Dashboards CTC',
  'BI-Framework CTC',
  'BI-SecAuth CTC',
]

const ACCOUNT_IDS = [
  '557058:dc4024d3-c1b5-48d2-9500-d7b2c8094f0f',
  '5adf2f2f2d1bf924e1fbe451',
  '5b72cdd67cefaf05bcc3681a',
]

describe('isReleaseToken', () => {
  it('accepts YY.MM and rejects other shapes', () => {
    expect(isReleaseToken('25.12')).toBe(true)
    expect(isReleaseToken('26.09')).toBe(true)
    expect(isReleaseToken('foo')).toBe(false)
    expect(isReleaseToken('25.12.01')).toBe(false)
    expect(isReleaseToken('25.12.1')).toBe(false)
    expect(isReleaseToken('')).toBe(false)
    expect(isReleaseToken(null)).toBe(false)
  })
})

describe('featureJql', () => {
  it('interpolates 25.12 into the Feature release JQL from committed config', () => {
    const config = loadConfig()
    const jql = featureJql('25.12', config)
    expect(jql.includes('= 25.12') || jql.includes('"25.12"')).toBe(true)
    expect(jql).toContain('type = Feature')
    for (const name of PROJECTS) expect(jql).toContain(name)
    for (const accountId of ACCOUNT_IDS) expect(jql).toContain(accountId)
    expect(jql).not.toContain('26.09')
    expect(config.projects).toEqual(PROJECTS)
    expect(config.qaOwnerExclude.map((row) => row.accountId)).toEqual(ACCOUNT_IDS)
  })

  it('substitutes 26.09 when asked and leaves 25.12 out', () => {
    const jql = featureJql('26.09', loadConfig())
    expect(jql.includes('= 26.09') || jql.includes('"26.09"')).toBe(true)
    expect(jql).not.toContain('25.12')
    expect(jql).toContain('type = Feature')
  })

  it('throws on a non YY.MM token', () => {
    expect(() => featureJql('foo')).toThrow()
    expect(() => featureJql('25.12.01', loadConfig())).toThrow()
  })
})
