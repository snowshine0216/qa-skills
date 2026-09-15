import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from '../../../../../lib/json-io.mjs'
import { getAllIssueComments } from '../../../../../lib/jira/client.mjs'
import { writeLineage } from '../../lib/introduction/lineage.mjs'
import { startSnapshotRefresh } from '../../lib/refresh/start.mjs'
import { lookupForRecord, unknownLookup } from '../../lib/refresh/evidenceWrite.mjs'
import { evidencePath, snapshotDir } from '../../lib/refresh/store.mjs'
import { loadSourceConfig } from '../../lib/source/jql.mjs'
import { createLiveAdapter } from '../../lib/source/search.mjs'

const dirs = []
const CONFIG_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../config/jira-source.json',
)

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const PLAN_HREF = 'https://qa.example/view?key=DE332316'
const V3_BODY = '<table><tbody><tr><th>ID</th><th>Assertion</th><th>Expected result</th></tr>'
  + '<tr><td>CHK-1</td><td>Open report</td><td>Grid renders</td></tr></tbody></table>'
const V3_CREATED = '2025-06-15T00:00:00.000Z'
const PAGE_CREATED = '2024-02-01T00:00:00.000Z'
const CUTOFF = '2025-12-15T00:00:00.000Z'

const monthId = (token) => `folder-${token}`

function monthFoldersFromNewest(newest, oldest) {
  const folders = []
  let year = Number(newest.slice(0, 2))
  let month = Number(newest.slice(3, 5))
  const endYear = Number(oldest.slice(0, 2))
  const endMonth = Number(oldest.slice(3, 5))
  while (year > endYear || (year === endYear && month >= endMonth)) {
    const token = `${String(year).padStart(2, '0')}.${String(month).padStart(2, '0')}`
    folders.push({ id: monthId(token), title: token })
    month -= 1
    if (month === 0) {
      month = 12
      year -= 1
    }
  }
  return folders
}

const issue = Object.freeze({
  key: 'BCDA-9507',
  fields: Object.freeze({
    project: Object.freeze({ key: 'BCDA' }),
    created: '2025-08-01T00:00:00.000Z',
    resolutiondate: null,
    status: Object.freeze({ name: 'Open', statusCategory: Object.freeze({ key: 'new' }) }),
    customfield_10422: Object.freeze({ name: '25.08' }),
    customfield_10126: null,
    customfield_10040: Object.freeze({ value: 'No' }),
    customfield_10043: Object.freeze({ value: 'Functionality' }),
    customfield_10044: 'MicroStrategy ONE December 2025',
    summary: 'customer visible failure',
    customfield_10355: 'Fixture Customer',
    description: 'observed: dossier blank',
  }),
})

const comment101 = Object.freeze({
  id: '101',
  body: `historical plan ${PLAN_HREF}`,
})

function paginatedRequest() {
  const page1 = Array.from({ length: 100 }, (_, index) => ({
    id: String(index + 1),
    body: `noise ${index + 1}`,
  }))
  return vi.fn(async (_config, method, path) => {
    if (method !== 'GET') throw new Error(`unexpected ${method}`)
    const href = String(path)
    if (href.includes('startAt=0')) {
      return { startAt: 0, maxResults: 100, total: 101, comments: page1 }
    }
    if (href.includes('startAt=100')) {
      return { startAt: 100, maxResults: 100, total: 101, comments: [comment101] }
    }
    throw new Error(`unexpected path ${path}`)
  })
}

function liveCommentAdapter(request) {
  const getIssueComments = vi.fn(async () => {
    throw new Error('one-page helper must not be used')
  })
  return {
    ...createLiveAdapter(),
    searchJqlPages: async () => ({ issues: [issue], pageCount: 1 }),
    getAllIssueChangelog: async () => [],
    getIssueComments,
    getAllIssueComments: (config, key) => getAllIssueComments(config, key, { request, pageSize: 100 }),
  }
}

function folders60() {
  const folders = monthFoldersFromNewest('30.07', '25.08')
  expect(folders).toHaveLength(60)
  expect(folders.slice(0, 12).map((row) => row.title)).not.toContain('25.08')
  expect(folders.at(-1).title).toBe('25.08')
  return folders
}

function confluenceDeps() {
  const folders = folders60()
  const contentReads = []
  const versionGets = []
  const listChildren = async ({ pageId }) => {
    if (pageId === 'index') return { rows: folders, nextStart: null }
    contentReads.push(pageId)
    if (pageId === monthId('25.08')) {
      return {
        rows: [{
          id: 'page-2508', title: 'QA Plan', version: 9,
          createdAt: PAGE_CREATED, updatedAt: '2026-08-01T00:00:00.000Z',
        }],
        nextStart: null,
      }
    }
    return { rows: [{ id: `unrelated-${pageId}`, title: 'other' }], nextStart: null }
  }
  const listPageVersions = async ({ pageId }) => ({
    versions: [
      { number: 9, createdAt: '2026-08-01T00:00:00.000Z' },
      { number: 3, createdAt: V3_CREATED },
    ],
    pageId, requestCount: 1,
  })
  const getPageVersionContent = async ({ pageId, version }) => {
    versionGets.push({ pageId, version })
    if (version === 9) {
      return {
        status: 'historical-version-unavailable', reason: 'postdates-cutoff',
        requestedVersion: 9, resolvedVersion: null, body: null,
      }
    }
    return {
      status: 'captured',
      requestedVersion: 3,
      resolvedVersion: 3,
      pageCreatedAt: PAGE_CREATED,
      versionAvailableAt: V3_CREATED,
      body: {
        format: 'confluence-storage',
        text: V3_BODY,
        digest: createHash('sha256').update(V3_BODY, 'utf8').digest('hex'),
        byteLength: Buffer.byteLength(V3_BODY, 'utf8'),
      },
    }
  }
  return { listChildren, listPageVersions, getPageVersionContent, contentReads, versionGets }
}

async function refreshWith({ request, evidenceDeps, lookupEvidence, lineage = true }) {
  const outputRoot = mkdtempSync(join(tmpdir(), 'cdt-s41-bind-'))
  dirs.push(outputRoot)
  if (lineage) {
    await writeLineage(outputRoot, {
      key: 'BCDA-9507',
      source: { kind: 'defect', id: 'DE332316', release: '25.08' },
    })
  }
  const adapter = liveCommentAdapter(request)
  const result = await startSnapshotRefresh({
    outputRoot,
    adapter,
    config: loadSourceConfig(CONFIG_PATH),
    jiraConfig: {},
    now: () => CUTOFF,
    writeProjection: async () => {},
    writeExport: async () => {},
    haltForAssessment: true,
    lookupEvidence,
    evidenceDeps,
    evidenceBudget: { maxFolders: 12 },
    evidenceSourceRefs: {
      'BCDA-9507': { confluence: { indexPageId: 'index', targetFolder: '25.08' } },
    },
  })
  return { outputRoot, result, adapter }
}

describe('refresh evidence binding', () => {
  it('comment 101 supplies the only historical plan link', async () => {
    const request = paginatedRequest()
    const portalGets = []
    const confluence = confluenceDeps()
    const { outputRoot, result, adapter } = await refreshWith({
      request,
      evidenceDeps: {
        config: { portal: { allowedOrigins: ['https://qa.example'] } },
        now: () => CUTOFF,
        fetch: async (url, init = {}) => {
          portalGets.push({ url: String(url), method: init.method ?? 'GET' })
          return { ok: true, status: 200, text: async () => '# Portal plan\n' }
        },
        listChildren: confluence.listChildren,
        listPageVersions: confluence.listPageVersions,
        getPageVersionContent: confluence.getPageVersionContent,
      },
    })
    expect(adapter.getIssueComments).not.toHaveBeenCalled()
    expect(request.mock.calls.map((call) => call[2])).toEqual([
      '/rest/api/3/issue/BCDA-9507/comment?startAt=0&maxResults=100',
      '/rest/api/3/issue/BCDA-9507/comment?startAt=100&maxResults=100',
    ])
    expect(portalGets).toEqual([
      { url: 'https://qa.example/api/plan?key=DE332316', method: 'GET' },
    ])
    expect(confluence.contentReads).toEqual([monthId('25.08')])
    expect(confluence.versionGets).toEqual([{ pageId: 'page-2508', version: 3 }])
    const lookup = await readJson(evidencePath(snapshotDir(outputRoot, result.snapshotId), 'BCDA-9507'))
    const v3Digest = createHash('sha256').update(V3_BODY, 'utf8').digest('hex')
    const historical = lookup.historicalSources ?? lookup.sources
    const confluenceSource = historical.find((row) => (row.identity?.id ?? row.id) === 'page-2508')
    expect(confluenceSource.sourceKind ?? lookup.complaint?.sourceKind).toBe('defect')
    expect(confluenceSource.identity.availableAt).toBe(V3_CREATED)
    expect(confluenceSource.identity.availableAt).not.toBe(PAGE_CREATED)
    expect(confluenceSource.content.digest).toBe(v3Digest)
    expect(confluenceSource.content.assertions).toEqual([expect.objectContaining({
      assertionId: 'CHK-1', expectedResult: 'Grid renders',
    })])
    expect(lookup.planned.scenarios.some((row) => row.assertionId === 'CHK-1' || row.id === 'CHK-1')).toBe(true)
    expect(JSON.stringify(lookup)).toMatch(/comment:101|"101"/)
    expect(JSON.stringify(lookup)).not.toMatch(/no-test/)

    const absent = await lookupForRecord({
      key: 'BCDA-9507',
      issue,
      cutoffAt: CUTOFF,
      comments: { items: [comment101], complete: true, truncated: false, pageCount: null },
      lineage: { key: 'BCDA-9507', source: { kind: 'defect', id: 'DE332316', release: '25.08' } },
      sourceRefs: { confluence: { indexPageId: 'index', targetFolder: '25.08' } },
      evidenceDeps: { config: { portal: { allowedOrigins: ['https://qa.example'] } }, now: () => CUTOFF },
    })
    expect(absent.search.complete).toBe(false)
    expect(absent.planned?.status).not.toBe('supported')
  })

  it('existing injected lookup receives complete complaint context', async () => {
    const request = paginatedRequest()
    const seen = []
    await refreshWith({
      request,
      lookupEvidence: async (args) => {
        seen.push(args)
        return unknownLookup({ key: args.key, cutoffAt: args.cutoffAt })
      },
    })
    expect(seen).toHaveLength(1)
    const args = seen[0]
    expect(args.key).toBe('BCDA-9507')
    expect(args.issue.key).toBe('BCDA-9507')
    const items = args.comments?.items ?? args.comments
    expect(Array.isArray(items) ? items : []).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: '101', body: expect.stringContaining(PLAN_HREF) }),
    ]))
    expect(args.lineage).toMatchObject({
      source: { kind: 'defect', id: 'DE332316', release: '25.08' },
    })
    expect(args.sourceRefs).toMatchObject({
      confluence: { indexPageId: 'index', targetFolder: '25.08' },
    })
    expect(args.comments?.pageCount ?? null).toBeNull()
  })
})
