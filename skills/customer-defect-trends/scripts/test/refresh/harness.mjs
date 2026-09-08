import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSourceConfig } from '../../lib/source/jql.mjs'
import { loadFixtureAdapter } from '../../lib/source/fixture.mjs'

export const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../source/fixtures/population.json',
)
export const CONFIG_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../config/jira-source.json',
)

export const fixtureIssueKeys = () => JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
  .issues.map((issue) => issue.key)

export const tempRoot = (dirs) => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-snapshot-'))
  dirs.push(dir)
  return dir
}

export const incrementingNow = (start = '2026-09-07T12:00:00.000Z') => {
  let seq = 0
  return () => {
    seq += 1
    const date = new Date(start)
    date.setUTCSeconds(date.getUTCSeconds() + seq)
    return date.toISOString()
  }
}

export const baseRefresh = (outputRoot, overrides = {}) => ({
  outputRoot,
  adapter: loadFixtureAdapter(FIXTURE_PATH),
  config: loadSourceConfig(CONFIG_PATH),
  now: incrementingNow(),
  ...overrides,
})

export const withoutKey = (adapter, dropped) => ({
  ...adapter,
  searchJqlPages: async (...args) => {
    const result = await adapter.searchJqlPages(...args)
    return {
      ...result,
      issues: result.issues.filter((issue) => issue.key !== dropped),
    }
  },
})
