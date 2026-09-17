import { describe, expect, it, onTestFinished } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { readOriginSources } from '../../lib/http/originSources.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { casePointerPath, publishCasePacket, readCasePacket } from '../../lib/refresh/caseEvidence.mjs'
import { buildCasePacket } from '../../lib/investigation/casePacket.mjs'
import { HASH_REF, customer, seedCampaign } from '../http/fixtures/origins.mjs'
import { runCaseEvidenceAcquisition } from '../../lib/runtime/acquireCaseEvidence.mjs'
import { PRODUCTION_CASE_ACQUISITION_BUDGET } from '../../lib/runtime/caseAcquisitionBudget.mjs'

const SOURCE = Object.freeze({ kind: 'defect', id: 'SRC-1000', release: '25.08' })
const MANIFEST = Object.freeze({
  host: 'github.example.com', owner: 'mstr-kiai', repo: 'web-dossier',
})

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-s32-acq-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const testBudget = (overrides = {}) => ({
  ...PRODUCTION_CASE_ACQUISITION_BUDGET,
  pilotKeys: ['TEST-0001', 'TEST-0002'],
  requestCeiling: 30,
  jiraCeiling: 20,
  githubCeiling: 10,
  ...overrides,
})

const issue = (key, observed, extra = {}) => ({
  key,
  password: 'supersecret',
  fields: {
    summary: `${key} ${observed}`,
    description: observed,
    featureKey: 'BCIN-9999',
    configuration: extra.configuration ?? null,
    surface: extra.surface ?? null,
  },
})

function countingJira(issues) {
  const journal = []
  return {
    journal,
    getIssue: async (_config, key) => {
      journal.push({ method: 'getIssue', key })
      if (issues[key] == null) throw new Error(`missing issue ${key}`)
      return issues[key]
    },
    getIssueComments: async () => {
      journal.push({ method: 'getIssueComments' })
      throw new Error('getIssueComments must not be called')
    },
    request: async (_config, method, path) => {
      journal.push({ method: 'request', http: method, path })
      const encoded = path.split('/issue/')[1].split('/comment')[0]
      const key = decodeURIComponent(encoded)
      return {
        startAt: 0, maxResults: 100, total: 1,
        comments: [{ id: '1', body: `${key} note https://github.com/mstr-kiai/web-dossier/pull/42` }],
      }
    },
  }
}

function countingGithub(search = { total_count: 1, incomplete_results: false }) {
  const journal = []
  return {
    journal,
    exec: async (_command, args) => {
      journal.push(args)
      const joined = args.join(' ')
      if (joined.includes('search/issues')) {
        return {
          stdout: JSON.stringify({
            ...search,
            items: search.total_count > 0 ? [{
              title: 'SRC-1000; bounded',
              number: 42,
              html_url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
            }] : [],
          }),
        }
      }
      if (joined.includes('/files')) return { stdout: '[]' }
      if (joined.includes('/pulls/')) {
        return {
          stdout: JSON.stringify({
            additions: 1, deletions: 0, changed_files: 0,
            base: { sha: 'base' }, head: { sha: 'head' },
            merge_commit_sha: 'merge', merged_at: '2026-09-01T00:00:00.000Z', state: 'closed',
          }),
        }
      }
      throw new Error(`unexpected gh ${joined}`)
    },
  }
}

async function plant(outputRoot, keys) {
  await seedCampaign(outputRoot, { records: keys.map((key) => customer(key)) })
  for (const key of keys) {
    await appendLineageEdge(outputRoot, {
      key, source: SOURCE, decision: 'accepted', evidenceRefs: [HASH_REF],
    })
  }
  return readOriginSources({ outputRoot })
}

describe('runCaseEvidenceAcquisition', () => {
  it('same source capture supports separate complaint judgments', async () => {
    const outputRoot = tempCampaign()
    const origin = await plant(outputRoot, ['TEST-0001', 'TEST-0002'])
    const jira = countingJira({
      'TEST-0001': issue('TEST-0001', 'observed: Library filter X drops rows', { configuration: 'Library/filter=X' }),
      'TEST-0002': issue('TEST-0002', 'observed: Web filter Y drops rows', { configuration: 'Web/filter=Y' }),
      'SRC-1000': issue('SRC-1000', 'shared source defect'),
    })
    const github = countingGithub()
    const result = await runCaseEvidenceAcquisition({
      keys: ['TEST-0001', 'TEST-0002'],
      outputRoot,
      budgets: testBudget(),
      adapters: { jira, jiraConfig: {}, githubExec: github.exec, sourceManifest: MANIFEST },
      expectedContext: origin.context,
      publish: true,
      runId: 'run-shared',
      now: () => Date.parse('2026-09-14T00:00:00.000Z'),
    })
    expect(result.error).toBeUndefined()
    expect(jira.journal.filter((row) => row.method === 'getIssueComments')).toEqual([])
    expect(jira.journal.filter((row) => row.method === 'getIssue' && row.key === 'SRC-1000')).toHaveLength(1)
    const sourceReceipts = result.receipts.filter((row) => row.sourceKind === 'jira-issue'
      && row.sourceLocator?.key === 'SRC-1000')
    expect(sourceReceipts).toHaveLength(1)
    expect(sourceReceipts[0].dependentCaseKeys).toEqual(['TEST-0001', 'TEST-0002'])
    expect(sourceReceipts[0].contentDigests[0].contentDigest).toMatch(/^[a-f0-9]{64}$/)
    const one = result.cases['TEST-0001']
    const two = result.cases['TEST-0002']
    expect(one.complaint.behaviorContract.observed).toMatch(/Library filter X/)
    expect(two.complaint.behaviorContract.observed).toMatch(/Web filter Y/)
    expect(one.complaint.configuration).toBe('Library/filter=X')
    expect(two.complaint.configuration).toBe('Web/filter=Y')
    expect(one.complaint.behaviorContract.observed).not.toBe(two.complaint.behaviorContract.observed)
    expect(one.packet.nodes.find((node) => node.id === 'tests')).toMatchObject({
      status: 'not-attempted', reason: 'not-attempted',
    })
    expect(one.packet.nodes.find((node) => node.id === 'action')).toMatchObject({
      status: 'not-attempted',
    })
    const manifestReceipt = result.receipts.find((row) => row.sourceKind === 'product-manifest')
    expect(manifestReceipt).toMatchObject({ status: 'not-attempted', reason: 'adapter-unavailable' })
    expect(manifestReceipt.query).toBeNull()
    expect(one.packet.complaint.summary).not.toContain('supersecret')
    const published = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-0001',
    })
    expect(published.error).toBeUndefined()
    expect(JSON.stringify(published.packet)).not.toContain('supersecret')
    const currentBefore = readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')
    expect(result.globalCurrentWritten).not.toBe(true)
    expect(readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')).toBe(currentBefore)
  })

  it('resume reuses verified source bytes without repeating successful requests', async () => {
    const outputRoot = tempCampaign()
    const origin = await plant(outputRoot, ['TEST-0001'])
    const prior = await publishCasePacket({
      outputRoot,
      packet: buildCasePacket({
        caseKey: 'TEST-0001',
        context: origin.context,
        complaint: { summary: 'keep previous packet', reportBuild: '25.12', behaviorContract: null },
        source: null,
      }),
      expectedContext: origin.context,
    })
    const pointerPath = casePointerPath(snapshotDir(outputRoot, origin.context.snapshotId), 'TEST-0001')
    const priorPointer = readFileSync(pointerPath, 'utf8')
    const jira = countingJira({
      'TEST-0001': issue('TEST-0001', 'observed: resume keeps capture'),
      'SRC-1000': issue('SRC-1000', 'shared source defect'),
    })
    const github = countingGithub()
    const adapters = { jira, jiraConfig: {}, githubExec: github.exec, sourceManifest: MANIFEST }
    const crashed = await runCaseEvidenceAcquisition({
      keys: ['TEST-0001'],
      outputRoot,
      budgets: testBudget({ pilotKeys: ['TEST-0001'] }),
      adapters,
      expectedContext: origin.context,
      publish: true,
      runId: 'run-resume',
      now: () => Date.parse('2026-09-14T00:00:00.000Z'),
      publishPacket: async () => { throw new Error('crash-before-publish') },
    }).catch((error) => error)
    expect(String(crashed.message ?? crashed.error ?? crashed)).toMatch(/crash-before-publish/)
    expect(existsSync(join(outputRoot, 'runs', 'run-resume', 'evidence-acquisition', 'source-index.json'))).toBe(true)
    expect(readFileSync(pointerPath, 'utf8')).toBe(priorPointer)
    const jiraAfterCapture = jira.journal.length
    const githubAfterCapture = github.journal.length
    const resumed = await runCaseEvidenceAcquisition({
      keys: ['TEST-0001'],
      outputRoot,
      budgets: testBudget({ pilotKeys: ['TEST-0001'] }),
      adapters,
      expectedContext: origin.context,
      publish: true,
      resume: true,
      runId: 'run-resume',
      now: () => Date.parse('2026-09-14T00:00:00.000Z'),
    })
    expect(resumed.error).toBeUndefined()
    expect(jira.journal.length).toBe(jiraAfterCapture)
    expect(github.journal.length).toBe(githubAfterCapture)
    expect(jira.journal.filter((row) => row.method === 'getIssue' && row.key === 'SRC-1000')).toHaveLength(1)
    const current = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-0001',
    })
    expect(current.packet.complaint.summary).toMatch(/resume keeps capture|TEST-0001/)
    await appendLineageEdge(outputRoot, {
      key: 'TEST-0001',
      source: { kind: 'feature', id: 'BCIN-9999', release: '25.12' },
      decision: 'proposed',
      evidenceRefs: [HASH_REF],
    })
    const failed = await runCaseEvidenceAcquisition({
      keys: ['TEST-0001'],
      outputRoot,
      budgets: testBudget({ pilotKeys: ['TEST-0001'] }),
      adapters,
      expectedContext: origin.context,
      publish: true,
      resume: true,
      runId: 'run-resume-invalid',
      now: () => Date.parse('2026-09-14T00:00:00.000Z'),
    })
    expect(failed.cases['TEST-0001'].error).toBeDefined()
    const kept = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-0001',
    })
    expect(kept.packet.context.caseRevision).toBe(resumed.cases['TEST-0001'].pointer.caseRevision)
  })

  it('unknown after bounded search differs from never searched', async () => {
    const outputRoot = tempCampaign()
    const origin = await plant(outputRoot, ['TEST-0001'])
    const jira = countingJira({
      'TEST-0001': issue('TEST-0001', 'observed: unknown after search'),
      'SRC-1000': issue('SRC-1000', 'shared source defect'),
    })
    const github = countingGithub({ total_count: 250, incomplete_results: true })
    const result = await runCaseEvidenceAcquisition({
      keys: ['TEST-0001'],
      outputRoot,
      budgets: testBudget({
        pilotKeys: ['TEST-0001'],
        searchPageCeiling: 1,
        githubCeiling: 6,
      }),
      adapters: { jira, jiraConfig: {}, githubExec: github.exec, sourceManifest: MANIFEST },
      expectedContext: origin.context,
      publish: true,
      runId: 'run-unknown-search',
      now: () => Date.parse('2026-09-14T00:00:00.000Z'),
    })
    const search = result.receipts.find((row) => row.sourceKind === 'github-search')
    expect(search.query).toMatchObject({ q: expect.stringContaining('SRC-1000') })
    expect(search.status).not.toBe('not-attempted')
    expect(search.truncated === true || search.serverHasMore === true || search.scope.complete === false).toBe(true)
    expect(search.limits.searchPageCeiling ?? search.limits.pageCeiling).toBe(1)
    const untouched = result.receipts.find((row) => row.sourceKind === 'product-manifest')
    expect(untouched).toMatchObject({ status: 'not-attempted', reason: 'adapter-unavailable', query: null })
    const testsNode = result.cases['TEST-0001'].packet.nodes.find((node) => node.id === 'tests')
    expect(testsNode.status).toBe('not-attempted')
    expect(testsNode.reason).not.toMatch(/exhaust|searched|not-found-in-scope/i)
    expect(github.journal.some((args) => args.includes('search/issues'))).toBe(true)
  })

  it('captured PR locator is published on the change node without inferring introducing', async () => {
    const outputRoot = tempCampaign()
    const origin = await plant(outputRoot, ['TEST-0001'])
    const currentBefore = readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')
    const jira = countingJira({
      'TEST-0001': issue('TEST-0001', 'observed: iframe never paints'),
      'SRC-1000': issue('SRC-1000', 'shared source defect'),
    })
    const result = await runCaseEvidenceAcquisition({
      keys: ['TEST-0001'],
      outputRoot,
      budgets: testBudget({ pilotKeys: ['TEST-0001'] }),
      adapters: { jira, jiraConfig: {}, githubExec: countingGithub().exec, sourceManifest: MANIFEST },
      expectedContext: origin.context,
      publish: true,
      runId: 'run-pr-locator',
      now: () => Date.parse('2026-09-14T00:00:00.000Z'),
    })
    const packet = result.cases['TEST-0001'].packet
    const change = packet.nodes.find((node) => node.id === 'change')
    const locators = change.evidenceIds.map((id) => packet.evidence.find((row) => row.id === id)?.locator)
    expect(locators).toContain('https://github.com/mstr-kiai/web-dossier/pull/42')
    expect(packet.nodes.find((node) => node.id === 'artifact')).toMatchObject({
      status: 'unknown',
      reason: expect.stringMatching(/pr-link-is-not-affected-artifact|artifact-inclusion-unresolved/),
    })
    expect(change.reason).toMatch(/fix-record-is-not-introducing-change|accepted-source-link/)
    expect(change.reason).not.toBe('introducing-change')
    expect(packet.edges.some((edge) => edge.relation === 'introducing-change')).toBe(false)
    expect(packet.evidence.some((row) => row.role === 'introducing')).toBe(false)
    expect(packet.evidence.some((row) => row.id === 'pr' && row.kind === 'file')).toBe(false)
    expect(packet.nodes.find((node) => node.id === 'tests').reason).not.toMatch(/untested|exhaust/i)
    expect(readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')).toBe(currentBefore)
    expect(result.globalCurrentWritten).not.toBe(true)
  })
})

