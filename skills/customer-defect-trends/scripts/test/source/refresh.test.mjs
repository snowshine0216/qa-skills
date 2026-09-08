import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSourceConfig } from '../../lib/source/jql.mjs'
import { createFixtureAdapter, loadFixtureAdapter } from '../../lib/source/fixture.mjs'
import { refresh } from '../../lib/source/refresh.mjs'
import { readRecord, writeRecord } from '../../lib/record/persist.mjs'
import { readCustomerIndex } from '../../lib/customer/index.mjs'
import { readIssuePreview } from '../../lib/customer/preview.mjs'

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/population.json')
const CONFIG_PATH = join(dirname(fileURLToPath(import.meta.url)), '../../../config/jira-source.json')
const MODULE_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../lib')
const PLANTED = ['Acme Fixture Co', 'Beta Fixture', 'INC0099999', 'INC', 'SN8888888']

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-refresh-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const loadByKey = async (outputRoot) => {
  const files = readdirSync(join(outputRoot, 'records'))
  const records = await Promise.all(files.map((name) => readRecord(outputRoot, name.replace(/\.json$/, ''))))
  return Object.fromEntries(records.map((record) => [record.key, record]))
}

describe('refresh', () => {
  it('writes one overlay-empty record per fixture Customer Defect under the injected root', async () => {
    const outputRoot = tempRoot()
    const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
    const adapter = loadFixtureAdapter(FIXTURE_PATH)
    const changelogKeys = []
    const wrapped = {
      ...adapter,
      getAllIssueChangelog: async (config, key) => {
        changelogKeys.push(key)
        return adapter.getAllIssueChangelog(config, key)
      },
    }
    const result = await refresh({
      outputRoot,
      adapter: wrapped,
      config: loadSourceConfig(CONFIG_PATH),
    })
    const keys = fixture.issues.map((issue) => issue.key).sort()
    expect(result.written).toBe(keys.length)
    expect(result.indexWritten).toBe(keys.length)
    expect(readdirSync(join(outputRoot, 'records')).map((name) => name.replace(/\.json$/, '')).sort()).toEqual(keys)

    const byKey = await loadByKey(outputRoot)
    expect(byKey['BCFR-S001'].firstToDoneAt).toBe('2026-01-12T08:00:00.000Z')
    expect(byKey['BCFR-S001'].defectRelease).toBe('Unscheduled')
    expect(byKey['BCFR-S001'].reportBuild).toBe('MicroStrategy ONE June 2025')
    expect(byKey['BCFR-S001'].schemaVersion).toBe('customer-defect-trends-record/v2')
    expect(byKey['BCFR-S001'].escalated).toBe(false)
    expect(byKey['BCFR-S001'].regression).toBe(false)
    expect(byKey['BCFR-S002'].firstToDoneAt).toBe('2026-02-18T12:00:00.000Z')
    expect(byKey['BCFR-S002'].defectRelease).toBe('')
    expect(byKey['BCFR-S002'].reportBuild).toBe('11.4.1200.01506')
    expect(byKey['BCFR-S002'].escalated).toBe(true)
    expect(byKey['BCFR-S002'].regression).toBe(true)
    expect(byKey['BCED-S001'].firstToDoneAt).toBeNull()
    expect(byKey['BCED-S001'].statusCategory).toBe('new')
    expect(byKey['BCIN-S001'].firstToDoneAt).toBeNull()
    expect(byKey['BCIN-S001'].statusCategory).toBe('indeterminate')
    expect(byKey['BCDA-S001'].regression).toBe(false)
    expect(byKey['BCDA-S001'].defectRelease).toBe('Never')
    expect(changelogKeys.sort()).toEqual(keys)

    for (const record of Object.values(byKey)) {
      expect(record.deliverySurface).toEqual([])
      expect(record.rcaClass).toBeNull()
      expect(record).not.toHaveProperty('customers')
      expect(record).not.toHaveProperty('hasServiceNowCase')
      expect(record).not.toHaveProperty('summary')
      expect(record).not.toHaveProperty('status')
      const text = JSON.stringify(record)
      for (const planted of PLANTED) expect(text).not.toContain(planted)
    }

    const indexPath = join(outputRoot, 'live', 'customer-index.json')
    expect(existsSync(indexPath)).toBe(true)
    const previewPath = join(outputRoot, 'live', 'issue-preview.json')
    expect(existsSync(previewPath)).toBe(true)
    const index = await readCustomerIndex(outputRoot)
    expect(index.entries.map((entry) => entry.key).sort()).toEqual(keys)
    const indexByKey = Object.fromEntries(index.entries.map((entry) => [entry.key, entry]))
    expect(indexByKey['BCFR-S002'].customers).toEqual(['Acme Fixture Co', 'Beta Fixture'])
    expect(indexByKey['BCFR-S001'].hasServiceNowCase).toBe(true)
    expect(indexByKey['BCIN-S001'].hasServiceNowCase).toBe(true)
    expect(indexByKey['BCED-S001'].hasServiceNowCase).toBe(true)
    expect(indexByKey['BCFR-S003'].hasServiceNowCase).toBe(false)
    for (const entry of index.entries) {
      expect(entry.customers).toContain('Acme Fixture Co')
      const names = entry.customers.join('\n')
      expect(names).not.toContain('INC')
      expect(names).not.toContain('SN8888888')
      expect(names).not.toContain('INC0099999')
    }
    const preview = await readIssuePreview(outputRoot)
    expect(preview.entries.map((entry) => entry.key).sort()).toEqual(keys)
    const previewByKey = Object.fromEntries(preview.entries.map((entry) => [entry.key, entry]))
    expect(previewByKey['BCFR-S001'].summary).toBe('Acme Fixture Co cannot export INC0099999 SN8888888')
    expect(previewByKey['BCFR-S001'].status).toBe('Done')
    expect(previewByKey['BCED-S001'].status).toBe('Open')
    expect(previewByKey['BCIN-S001'].status).toBe('In Progress')
    expect(previewByKey['BCFR-S002'].customers).toEqual(['Acme Fixture Co', 'Beta Fixture'])
    for (const entry of preview.entries) {
      expect(entry).toEqual({
        key: entry.key,
        summary: entry.summary,
        status: entry.status,
        customers: entry.customers,
      })
      expect(entry).not.toHaveProperty('hasServiceNowCase')
      expect(entry.customers).toContain('Acme Fixture Co')
      const names = entry.customers.join('\n')
      expect(names).not.toContain('INC')
      expect(names).not.toContain('SN8888888')
      expect(names).not.toContain('INC0099999')
    }
    expect(readdirSync(outputRoot).sort()).toEqual(['live', 'records'])
    expect(readdirSync(join(outputRoot, 'live')).sort()).toEqual([
      'customer-index.json',
      'issue-preview.json',
    ])
    expect(readdirSync(MODULE_DIR).includes('records')).toBe(false)
  })

  it('REF-02 Previously timed issue gets corrected/earlier history', async () => {
    const outputRoot = tempRoot()
    const config = loadSourceConfig(CONFIG_PATH)
    const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
    const first = fixture.issues.find((issue) => issue.key === 'BCFR-S001')
    await writeRecord(outputRoot, {
      schemaVersion: 'customer-defect-trends-record/v2',
      key: 'BCFR-S001',
      project: 'BCFR',
      defectRelease: 'Unscheduled',
      reportBuild: '',
      escalated: false,
      regression: false,
      issueCategory: 'Functionality',
      deliverySurface: ['Library-Report'],
      capability: [],
      rcaClass: null,
      rcaGist: null,
      created: first.fields.created,
      firstToDoneAt: '2026-01-20T00:00:00.000Z',
      statusCategory: 'done',
      overlay: {
        deliverySurfaceAcceptedAt: '2026-03-01T00:00:00.000Z',
        capabilityAcceptedAt: null,
        rcaAcceptedAt: null,
      },
    })
    const changelogKeys = []
    const adapter = createFixtureAdapter(fixture)
    const wrapped = {
      ...adapter,
      getAllIssueChangelog: async (jiraConfig, key) => {
        changelogKeys.push(key)
        return adapter.getAllIssueChangelog(jiraConfig, key)
      },
    }
    await refresh({ outputRoot, adapter: wrapped, config })
    expect(changelogKeys).toContain('BCFR-S001')
    const record = await readRecord(outputRoot, 'BCFR-S001')
    expect(record.firstToDoneAt).toBe('2026-01-12T08:00:00.000Z')
    expect(record.deliverySurface).toEqual(['Library-Report'])
    expect(record.overlay.deliverySurfaceAcceptedAt).toBe('2026-03-01T00:00:00.000Z')
  })

  describe('REF-06 Population page or required history retrieval fails', () => {
    it('does not write records when searchJqlPages throws', async () => {
      const outputRoot = tempRoot()
      const adapter = {
        searchJqlPages: async () => {
          throw new Error('population page failed')
        },
      }
      await expect(refresh({
        outputRoot,
        adapter,
        config: loadSourceConfig(CONFIG_PATH),
      })).rejects.toThrow('population page failed')
      expect(existsSync(join(outputRoot, 'records'))).toBe(false)
    })

    it('leaves a pre-written record unchanged when getAllIssueChangelog throws', async () => {
      const outputRoot = tempRoot()
      const config = loadSourceConfig(CONFIG_PATH)
      const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'))
      const first = fixture.issues.find((issue) => issue.key === 'BCFR-S001')
      await writeRecord(outputRoot, {
        schemaVersion: 'customer-defect-trends-record/v2',
        key: 'BCFR-S001',
        project: 'BCFR',
        defectRelease: 'Unscheduled',
        reportBuild: 'stale-build',
        escalated: false,
        regression: false,
        issueCategory: 'Functionality',
        deliverySurface: [],
        capability: [],
        rcaClass: null,
        rcaGist: null,
        created: first.fields.created,
        firstToDoneAt: '2026-01-20T00:00:00.000Z',
        statusCategory: 'done',
        overlay: {
          deliverySurfaceAcceptedAt: null,
          capabilityAcceptedAt: null,
          rcaAcceptedAt: null,
        },
      })
      const adapter = createFixtureAdapter(fixture)
      const wrapped = {
        ...adapter,
        getAllIssueChangelog: async () => {
          throw new Error('required history retrieval failed')
        },
      }
      await expect(refresh({ outputRoot, adapter: wrapped, config }))
        .rejects.toThrow('required history retrieval failed')
      expect(await readRecord(outputRoot, 'BCFR-S001')).toMatchObject({
        firstToDoneAt: '2026-01-20T00:00:00.000Z',
        reportBuild: 'stale-build',
      })
      expect(existsSync(join(outputRoot, 'live'))).toBe(false)
    })
  })

  it('never writes under the CDT root or ~/.qa-skills when output-dir is injected', async () => {
    const outputRoot = tempRoot()
    await refresh({
      outputRoot,
      adapter: loadFixtureAdapter(FIXTURE_PATH),
      config: loadSourceConfig(CONFIG_PATH),
    })
    expect(outputRoot).not.toMatch(/customer-defect-triage/)
    expect(outputRoot).not.toMatch(/\.qa-skills/)
    expect(outputRoot.startsWith(join(homedir(), '.qa-skills'))).toBe(false)
  })
})
