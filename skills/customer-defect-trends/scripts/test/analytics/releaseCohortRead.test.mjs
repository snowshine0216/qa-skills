import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildReleaseCohortFromSources,
  fetchReleaseFeatures,
  fetchReleaseTestDefects,
  loadReleaseCohortConfig,
  releaseCohortSidecar,
} from '../../lib/analytics/releaseCohortRead.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-release-read-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const CONFIG = Object.freeze({
  projects: Object.freeze(['BI-Integrations CTC']),
  issueType: 'Feature',
  releaseField: 'Release[Version Picker (single version)]',
  qaOwnerField: 'QA Owner[User Picker (single user)]',
  qaOwnerExclude: Object.freeze([
    Object.freeze({ accountId: 'acct-1', displayName: 'X' }),
  ]),
})

const FEATURE_ISSUES = Object.freeze([
  Object.freeze({
    key: 'FEAT-1',
    fields: Object.freeze({
      summary: 'One',
      issuetype: Object.freeze({ name: 'Feature' }),
      status: Object.freeze({ name: 'Done' }),
    }),
  }),
  Object.freeze({
    key: 'FEAT-2',
    fields: Object.freeze({
      summary: 'Two',
      issuetype: Object.freeze({ name: 'Feature' }),
      status: Object.freeze({ name: 'Done' }),
    }),
  }),
])

const DEFECT_ISSUES = Object.freeze([
  Object.freeze({
    key: 'T-1',
    fields: Object.freeze({
      issuetype: Object.freeze({ name: 'Defect' }),
      parent: Object.freeze({ key: 'FEAT-1' }),
    }),
  }),
  Object.freeze({
    key: 'T-2',
    fields: Object.freeze({
      issuetype: Object.freeze({ name: 'Defect' }),
      parent: Object.freeze({ key: 'FEAT-1' }),
    }),
  }),
  Object.freeze({
    key: 'T-3',
    fields: Object.freeze({
      issuetype: Object.freeze({ name: 'Defect' }),
      parent: Object.freeze({ key: 'FEAT-2' }),
    }),
  }),
])

const createFakeAdapter = () => {
  const calls = []
  return {
    calls,
    searchJqlPages: async (_config, body) => {
      calls.push(body)
      const jql = body?.jql ?? ''
      if (jql.includes('type = Feature')) return { issues: FEATURE_ISSUES, pageCount: 1 }
      if (jql.includes('type = Defect')) return { issues: DEFECT_ISSUES, pageCount: 1 }
      return { issues: [], pageCount: 1 }
    },
  }
}

describe('fetchReleaseFeatures', () => {
  it('maps Feature JQL pages for 25.12 onto two census rows', async () => {
    const adapter = createFakeAdapter()
    const features = await fetchReleaseFeatures({
      adapter,
      config: CONFIG,
      release: '25.12',
      jiraConfig: { fixture: true },
    })
    expect(features).toHaveLength(2)
    expect(features).toEqual([
      { featureKey: 'FEAT-1', key: 'FEAT-1', summary: 'One' },
      { featureKey: 'FEAT-2', key: 'FEAT-2', summary: 'Two' },
    ])
    expect(adapter.calls).toHaveLength(1)
    expect(adapter.calls[0].jql).toContain('type = Feature')
    expect(adapter.calls[0].jql.includes('= 25.12') || adapter.calls[0].jql.includes('"25.12"')).toBe(true)
    expect(adapter.calls[0].fields).toEqual(['summary', 'issuetype', 'status'])
    expect(adapter.calls[0].maxResults).toBe(100)
  })

  it('fails closed when Jira does not return an issues array', async () => {
    await expect(fetchReleaseFeatures({
      adapter: { searchJqlPages: async () => ({ pageCount: 1 }) },
      config: CONFIG,
      release: '25.12',
      jiraConfig: { fixture: true },
    })).rejects.toThrow('release feature search did not return an issues array')
  })

  it('labels a feature acquisition failure with a failed receipt', async () => {
    await expect(fetchReleaseFeatures({
      adapter: { searchJqlPages: async () => { throw new Error('offline') } }, config: CONFIG, release: '25.12', jiraConfig: {},
    })).rejects.toMatchObject({ acquisitionReceipt: expect.objectContaining({ query: 'feature', status: 'failed' }) })
  })
})

describe('fetchReleaseTestDefects', () => {
  it('skips Jira when featureKeys is empty', async () => {
    const adapter = createFakeAdapter()
    const defects = await fetchReleaseTestDefects({
      adapter,
      featureKeys: [],
      jiraConfig: { fixture: true },
    })
    expect(defects).toEqual([])
    expect(adapter.calls).toHaveLength(0)
  })

  it('searches parent-in Feature keys and maps Defect issues to { key }', async () => {
    const adapter = createFakeAdapter()
    const defects = await fetchReleaseTestDefects({
      adapter,
      featureKeys: ['FEAT-1', 'FEAT-2'],
      jiraConfig: { fixture: true },
    })
    expect(defects.map((row) => row.key)).toEqual(['T-1', 'T-2', 'T-3'])
    expect(adapter.calls).toHaveLength(1)
    expect(adapter.calls[0].jql).toContain('parent in (FEAT-1, FEAT-2)')
    expect(adapter.calls[0].jql).toContain('type = Defect')
  })

  it('fails closed when Jira defect search does not return an issues array', async () => {
    await expect(fetchReleaseTestDefects({
      adapter: { searchJqlPages: async () => ({ pageCount: 1 }) },
      featureKeys: ['FEAT-1'],
      jiraConfig: { fixture: true },
    })).rejects.toThrow('release test-defect search did not return an issues array')
  })

  it('labels a test-defect acquisition failure with a failed receipt', async () => {
    await expect(fetchReleaseTestDefects({
      adapter: { searchJqlPages: async () => { throw new Error('offline') } }, featureKeys: ['FEAT-1'], jiraConfig: {},
    })).rejects.toMatchObject({ acquisitionReceipt: expect.objectContaining({ query: 'test-defect', status: 'failed' }) })
  })
})

describe('loadReleaseCohortConfig', () => {
  it('reads a committed JSON copy from an injected path', () => {
    const path = join(tempRoot(), 'release-cohort.json')
    writeFileSync(path, `${JSON.stringify(CONFIG, null, 2)}\n`)
    expect(loadReleaseCohortConfig(path)).toEqual(CONFIG)
  })
})

describe('buildReleaseCohortFromSources', () => {
  it('wires Feature fetch, Defect fetch, and calendar customer records', async () => {
    const recordsDir = join(tempRoot(), 'records')
    mkdirSync(recordsDir, { recursive: true })
    writeFileSync(join(recordsDir, 'C-1.json'), `${JSON.stringify({
      key: 'C-1',
      reportBuild: 'MicroStrategy ONE December 2025',
      created: '2026-01-02T00:00:00.000Z',
    }, null, 2)}\n`)
    writeFileSync(join(recordsDir, 'C-SKIP.json'), `${JSON.stringify({
      key: 'C-SKIP',
      reportBuild: 'MicroStrategy ONE June 2025',
      created: '2025-07-01T00:00:00.000Z',
    }, null, 2)}\n`)
    const adapter = createFakeAdapter()
    const sources = await buildReleaseCohortFromSources({
      adapter,
      config: CONFIG,
      release: '25.12',
      jiraConfig: { fixture: true },
      recordsDir,
      snapshotId: 'snap-1',
    })
    expect(sources.features).toHaveLength(2)
    expect(sources.testDefects).toHaveLength(3)
    expect(sources.acquisition.receipts).toEqual([
      expect.objectContaining({ source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 2, status: 'complete' }),
      expect.objectContaining({ source: 'jira-release-search', query: 'test-defect', pageCount: 1, itemCount: 3, status: 'complete' }),
    ])
    expect(sources.customerDefects).toEqual([
      { key: 'C-1', firstDetectedAt: '2026-01-02T00:00:00.000Z', reportBuild: '25.12' },
    ])
    expect(sources.input.census.cohortId).toBe('jira-release-25.12')
    expect(sources.input.census.snapshotId).toBe('snap-1')
    expect(sources.input.census.changes).toHaveLength(2)
    expect(sources.input.findings).toHaveLength(4)
  })

  it('uses an earlier report-build customer only for selected-release lineage attribution', async () => {
    const recordsDir = join(tempRoot(), 'records')
    mkdirSync(recordsDir, { recursive: true })
    writeFileSync(join(recordsDir, 'CUSTOMER-12.json'), `${JSON.stringify({
      key: 'CUSTOMER-12',
      reportBuild: 'MicroStrategy ONE December 2025',
      created: '2026-01-02T00:00:00.000Z',
    }, null, 2)}\n`)
    const adapter = createFakeAdapter()
    const sources = await buildReleaseCohortFromSources({
      adapter,
      config: CONFIG,
      release: '25.11',
      jiraConfig: { fixture: true },
      recordsDir,
      snapshotId: 'snap-1',
      lineage: [{
        key: 'CUSTOMER-12',
        source: { kind: 'feature', id: 'FEAT-1', release: '25.11' },
      }],
    })
    expect(sources.customerDefects).toEqual([])
    expect(sources.attributionCustomerDefects).toEqual([
      { key: 'CUSTOMER-12', firstDetectedAt: '2026-01-02T00:00:00.000Z', reportBuild: '25.12' },
    ])
    expect(sources.input.census.changes.find((row) => row.changeId === 'FEAT-1').outcome)
      .toBe('escape')
    expect(sources.input.census.changes.find((row) => row.changeId === 'FEAT-2').outcome)
      .toBe('unresolved')
    expect(sources.input.findings.filter((row) => row.channel === 'customer')).toEqual([])
    expect(releaseCohortSidecar({ release: '25.11', ...sources }).customerSources).toEqual([
      expect.objectContaining({
        key: 'CUSTOMER-12', reportBuild: '25.12', state: 'earlier-release',
        source: { kind: 'feature', id: 'FEAT-1', release: '25.11' },
      }),
    ])
  })
})

describe('releaseCohortSidecar', () => {
  it('keeps customer-to-source lineage typed and separates later labels from unknown sources', () => {
    const sidecar = releaseCohortSidecar({
      release: '25.11',
      features: [{ key: 'FEAT-1', summary: 'Feature' }],
      testDefects: [],
      customerDefects: [
        { key: 'CUSTOMER-FEATURE', reportBuild: '25.12' },
        { key: 'CUSTOMER-DEFECT', reportBuild: '25.12' },
        { key: 'CUSTOMER-OTHER', reportBuild: '25.12' },
        { key: 'CUSTOMER-UNKNOWN', reportBuild: '25.12' },
        { key: 'CUSTOMER-LATER', reportBuild: '25.12' },
      ],
      lineage: [
        { key: 'CUSTOMER-FEATURE', source: { kind: 'feature', id: 'FEAT-1', release: '25.11' } },
        { key: 'CUSTOMER-DEFECT', source: { kind: 'defect', id: 'DE123', release: '25.08' } },
        { key: 'CUSTOMER-OTHER', source: { kind: 'other', id: 'config-rollout', release: null } },
        { key: 'CUSTOMER-LATER', source: { kind: 'feature', id: 'FEAT-LATER', release: '25.13' } },
      ],
    })
    expect(sidecar.customerSources).toEqual([
      expect.objectContaining({ key: 'CUSTOMER-FEATURE', reportBuild: '25.12', state: 'earlier-release', source: { kind: 'feature', id: 'FEAT-1', release: '25.11' } }),
      expect.objectContaining({ key: 'CUSTOMER-DEFECT', state: 'earlier-release', source: { kind: 'defect', id: 'DE123', release: '25.08' } }),
      expect.objectContaining({ key: 'CUSTOMER-OTHER', state: 'source-release-unknown', source: { kind: 'other', id: 'config-rollout', release: null } }),
      expect.objectContaining({ key: 'CUSTOMER-UNKNOWN', state: 'unknown', source: null }),
      expect.objectContaining({ key: 'CUSTOMER-LATER', state: 'later-label', source: { kind: 'feature', id: 'FEAT-LATER', release: '25.13' } }),
    ])
  })

  it('does not fill missing report-build from the selected Feature release', () => {
    const sidecar = releaseCohortSidecar({
      release: '25.11',
      features: [{ key: 'FEAT-1', summary: 'Feature' }],
      testDefects: [],
      customerDefects: [
        { key: 'C-MISSING' },
        { key: 'C-ACTUAL', reportBuild: '25.12' },
        { key: 'C-FALLBACK-RELEASE', release: '25.11' },
      ],
      lineage: [
        { key: 'C-MISSING', source: { kind: 'defect', id: 'DE1', release: '25.08' } },
        { key: 'C-ACTUAL', source: { kind: 'other', id: 'config-rollout', release: null } },
        { key: 'C-FALLBACK-RELEASE', source: { kind: 'feature', id: 'FEAT-1', release: '25.11' } },
      ],
    })
    expect(sidecar.customerSources.find((row) => row.key === 'C-MISSING')).toMatchObject({
      reportBuild: null, reportBuildState: 'unknown', state: 'unknown',
      source: { kind: 'defect', id: 'DE1', release: '25.08' },
    })
    expect(sidecar.customerSources.find((row) => row.key === 'C-ACTUAL')).toMatchObject({
      reportBuild: '25.12', source: { kind: 'other', id: 'config-rollout', release: null },
    })
    expect(sidecar.customerSources.find((row) => row.key === 'C-FALLBACK-RELEASE')).toMatchObject({
      reportBuild: null, reportBuildState: 'unknown',
    })
    expect(sidecar.customerSources.find((row) => row.key === 'C-FALLBACK-RELEASE').reportBuild).not.toBe('25.11')
  })

  it('defaults Feature outcomes to unresolved when introductions are omitted', () => {
    const sidecar = releaseCohortSidecar({
      release: '25.12',
      features: [{ key: 'FEAT-1', summary: 'One' }, { key: 'FEAT-2', summary: 'Two' }],
      testDefects: [{ key: 'T-1', parentKey: 'FEAT-1' }],
    })
    expect(sidecar.features.every((row) => row.outcome === 'unresolved')).toBe(true)
    expect(sidecar.features[0].defectKeys).toEqual(['T-1'])
  })

  it('copies buildReleaseCohort outcomes when introductions are passed', () => {
    const sidecar = releaseCohortSidecar({
      release: '25.12',
      features: [{ key: 'FEAT-1', summary: 'One' }, { key: 'FEAT-2', summary: 'Two' }],
      testDefects: [],
      customerDefects: [{ key: 'C-1' }, { key: 'C-2' }],
      introductions: [{ key: 'C-1', decision: 'in-cohort', introducedByFeature: 'FEAT-1' }],
    })
    expect(sidecar.features.find((row) => row.key === 'FEAT-1').outcome).toBe('escape')
    expect(sidecar.features.find((row) => row.key === 'FEAT-2').outcome).toBe('unresolved')
  })
})

describe('releaseCohortRead paths', () => {
  it('does not embed production snapshot or jira roots', () => {
    const path = join(dirname(fileURLToPath(import.meta.url)), '../../lib/analytics/releaseCohortRead.mjs')
    const text = readFileSync(path, 'utf8')
    expect(text).not.toContain('/Users/xuyin/Documents/Repository')
    expect(text).not.toContain('output/customer-defect-trends')
    expect(text).not.toContain('knowledge/sources/cqt-feature-qa')
  })
})
