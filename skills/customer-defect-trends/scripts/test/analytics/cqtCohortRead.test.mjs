import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCqtCohort } from '../../lib/analytics/cqtCohort.mjs'
import { loadAnalyticsInput, loadCqtCohortSources } from '../../lib/analytics/cqtCohortRead.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-cqt-read-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

const plantSources = (root) => {
  const indexPath = join(root, 'index-25.12.json')
  const issuesDir = join(root, 'jira')
  const recordsDir = join(root, 'records')
  writeJson(indexPath, {
    schemaVersion: 'cqt-feature-qa-logged-issues-index/v1',
    features: [
      { featureKey: 'FEAT-1', count: 2 },
      { featureKey: 'FEAT-2', count: 1 },
    ],
  })
  writeJson(join(issuesDir, 'FEAT-1', 'logged-issues.json'), {
    featureKey: 'FEAT-1',
    issues: [
      { key: 'T-1', type: 'Defect' },
      { key: 'T-2', type: 'Defect' },
      { key: 'T-SKIP', type: 'Story' },
    ],
  })
  writeJson(join(issuesDir, 'FEAT-2', 'logged-issues.json'), {
    featureKey: 'FEAT-2',
    issues: [{ key: 'T-3', type: 'Defect' }],
  })
  writeJson(join(recordsDir, 'C-KEEP.json'), {
    key: 'C-KEEP',
    reportBuild: 'MicroStrategy ONE December 2025',
    created: '2026-01-02T00:00:00.000Z',
  })
  writeJson(join(recordsDir, 'C-SKIP.json'), {
    key: 'C-SKIP',
    reportBuild: 'MicroStrategy ONE June 2025',
    created: '2025-07-01T00:00:00.000Z',
  })
  return { indexPath, issuesDir, recordsDir }
}

describe('loadCqtCohortSources', () => {
  it('loads 25.12 features, Defect children, and calendar customer records from injected paths', async () => {
    const planted = plantSources(tempRoot())
    const sources = await loadCqtCohortSources({ ...planted, calendar: '25.12' })
    expect(sources.features.map((row) => row.featureKey)).toEqual(['FEAT-1', 'FEAT-2'])
    expect(sources.testDefects.map((row) => row.key)).toEqual(['T-1', 'T-2', 'T-3'])
    expect(sources.customerDefects).toEqual([
      { key: 'C-KEEP', firstDetectedAt: '2026-01-02T00:00:00.000Z', reportBuild: '25.12' },
    ])
    const input = buildCqtCohort(sources)
    expect(input.census.changes).toHaveLength(2)
    expect(input.findings).toHaveLength(4)
  })

  it('does not embed production snapshot or jira roots', () => {
    const path = join(dirname(fileURLToPath(import.meta.url)), '../../lib/analytics/cqtCohortRead.mjs')
    const text = readFileSync(path, 'utf8')
    expect(text).not.toContain('/Users/xuyin/Documents/Repository')
    expect(text).not.toContain('output/customer-defect-trends')
    expect(text).not.toContain('knowledge/sources/cqt-feature-qa')
  })
})

const CQT_SOURCE = Object.freeze({
  features: Object.freeze([{ featureKey: 'FEAT-1' }, { featureKey: 'FEAT-2' }]),
  testDefects: Object.freeze([{ key: 'T-1' }, { key: 'T-2' }, { key: 'T-3' }]),
  customerDefects: Object.freeze([{ key: 'C-1' }, { key: 'C-2' }]),
  asOf: '2026-09-10T00:00:00.000Z',
  windowDays: 90,
  cutoffAt: '2025-12-31T00:00:00.000Z',
})

describe('loadAnalyticsInput', () => {
  it('returns computeAnalytics JSON and cqtCohort output as-is', async () => {
    const path = join(tempRoot(), 'analytics-input.json')
    const input = buildCqtCohort({
      features: [{ featureKey: 'FEAT-1' }],
      testDefects: [{ key: 'T-1' }],
      customerDefects: [{ key: 'C-1' }],
    })
    writeJson(path, input)
    const loaded = await loadAnalyticsInput(path)
    expect(loaded.findings).toHaveLength(2)
    expect(loaded.census.changes).toHaveLength(1)
    expect(loaded.asOf).toBe(input.asOf)
    expect(loaded.windowDays).toBe(90)
  })

  it('converts CQT source JSON through buildCqtCohort', async () => {
    const path = join(tempRoot(), 'cqt-source.json')
    writeJson(path, CQT_SOURCE)
    const loaded = await loadAnalyticsInput(path)
    expect(loaded.census.changes).toHaveLength(2)
    expect(loaded.findings).toHaveLength(5)
    expect(loaded.census.changes.every((row) => row.outcome === 'unresolved')).toBe(true)
    expect(loaded.asOf).toBe(CQT_SOURCE.asOf)
    expect(loaded.windowDays).toBe(90)
    expect(loaded.cutoffAt).toBe(CQT_SOURCE.cutoffAt)
  })
})
