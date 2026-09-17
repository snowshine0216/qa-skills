import { describe, expect, it } from 'vitest'
import { projectCasePacket } from '../../lib/investigation/caseProjection.mjs'

const HOST = 'github.com'
const OWNER = 'acme-fixture'
const REPO = 'product'
const BASE = 'b'.repeat(40)
const HEAD = 'a'.repeat(40)
const JIRA = 'https://jira.example.invalid'
const PRIVATE = '/Users/xuyin/secret/evidence.json'
const FILE_URL = 'file:///Users/xuyin/secret/mstr.sqlite'
const LEAK = /\/Users\/xuyin|file:\/\/|secret\/evidence|mstr\.sqlite/

const evidence = (id, kind, locator, extra = {}) => ({
  id, kind, locator, digest: 'c'.repeat(64), availableAt: null,
  retrievedAt: '2026-09-14T00:00:00.000Z', role: 'unknown', productIdentity: null, ...extra,
})

describe('case packet projection', () => {
  it('case evidence links allow approved revision URLs and redact private paths', () => {
    const packet = {
      schemaVersion: 'customer-defect-trends-case/v1',
      caseKey: 'TEST-4871',
      context: {
        snapshotId: 'snap-s31-a', reviewRevision: 4, lineageRevision: 'd'.repeat(64),
        featureRelease: null, bundleVersion: null, caseRevision: null,
        definitionVersion: 'customer-origins/v1',
      },
      availability: 'captured',
      complaint: { summary: 'dashboard fails to render', reportBuild: '25.12', behaviorContract: null },
      source: null,
      nodes: [],
      edges: [],
      evidence: [
        evidence('issue:TEST-4871', 'issue', `${JIRA}/browse/TEST-4871`, { role: 'complaint' }),
        evidence('pr:20507', 'pull-request', `https://${HOST}/${OWNER}/${REPO}/pull/20507`, {
          role: 'unknown',
          productIdentity: { host: HOST, owner: OWNER, repo: REPO, number: 20507 },
        }),
        evidence('file:app', 'file', `https://${HOST}/${OWNER}/${REPO}/blob/${HEAD}/src/app.js`, {
          role: 'head',
          productIdentity: { host: HOST, owner: OWNER, repo: REPO, path: 'src/app.js', base: BASE, head: HEAD, merge: HEAD },
        }),
        evidence('file:removed', 'file', `https://${HOST}/${OWNER}/${REPO}/blob/${HEAD}/src/gone.js`, {
          role: 'removed',
          productIdentity: { host: HOST, owner: OWNER, repo: REPO, path: 'src/gone.js', base: BASE, head: HEAD, merge: HEAD },
        }),
        evidence('secret:path', 'file', PRIVATE),
        evidence('secret:file', 'file', FILE_URL),
      ],
      acquisitionReceiptIds: [],
      limitations: [],
    }
    const projected = projectCasePacket(packet, { jiraBrowseBase: JIRA })
    const byId = Object.fromEntries(projected.evidence.map((row) => [row.id, row]))
    expect(byId['issue:TEST-4871'].locator).toBe(`${JIRA}/browse/TEST-4871`)
    expect(byId['pr:20507'].locator).toBe(`https://${HOST}/${OWNER}/${REPO}/pull/20507`)
    expect(byId['file:app'].locator).toBe(`https://${HOST}/${OWNER}/${REPO}/blob/${HEAD}/src/app.js`)
    expect(byId['file:removed'].locator).toBe(`https://${HOST}/${OWNER}/${REPO}/blob/${BASE}/src/gone.js`)
    expect(byId['secret:path'].locator).toBeNull()
    expect(byId['secret:file'].locator).toBeNull()
    expect(JSON.stringify(projected)).not.toMatch(LEAK)
    expect(projected.limitations.some((row) => row.code === 'evidence-locator-withheld')).toBe(true)
    expect(projected.limitations.every((row) => !LEAK.test(`${row.code}:${row.message}`))).toBe(true)
  })

  it('case projection withholds private nested plan attempt and receipt locators', () => {
    const packet = {
      schemaVersion: 'customer-defect-trends-case/v1',
      caseKey: 'TEST-4871',
      context: {
        snapshotId: 'snap-s31-a', reviewRevision: 4, lineageRevision: 'd'.repeat(64),
        featureRelease: null, bundleVersion: null, caseRevision: null,
        definitionVersion: 'customer-origins/v1',
      },
      availability: 'captured',
      complaint: { summary: 'dashboard fails to render', reportBuild: '25.12', behaviorContract: null },
      source: null,
      nodes: [],
      edges: [],
      evidence: [evidence('secret:path', 'file', PRIVATE)],
      acquisitionReceiptIds: ['rcpt-secret'],
      limitations: [],
      testEvidence: {
        schemaVersion: 'customer-defect-trends-test-evidence/v1',
        plans: [{
          identity: { kind: 'planner', origin: 'local', id: 'plan-1', version: 'v1', digest: 'b'.repeat(64) },
          locator: PRIVATE, path: '/Users/xuyin/secret/plan.md', content: { text: 'sk-live-secret-value' },
        }],
        attempts: [{
          attemptRef: 'att-1', attemptId: 'a1', locator: FILE_URL, path: '/Users/xuyin/secret/run.json',
        }],
        receipts: [{ receiptId: 'rcpt-secret', locator: PRIVATE, path: '/Users/xuyin/secret/receipt.json' }],
        laterEvidence: [{ id: 'later-1', locator: FILE_URL }],
      },
    }
    const projected = projectCasePacket(packet, { jiraBrowseBase: JIRA })
    expect(JSON.stringify(projected)).not.toMatch(LEAK)
    expect(projected.testEvidence.plans[0].locator).toBeNull()
    expect(projected.testEvidence.plans[0].path).toBeUndefined()
    expect(projected.testEvidence.plans[0].content).toBeUndefined()
    expect(projected.testEvidence.attempts[0].locator).toBeNull()
    expect(projected.testEvidence.receipts[0].locator).toBeNull()
    expect(projected.testEvidence.laterEvidence[0].locator).toBeNull()
    expect(projected.testEvidence.plans[0].identity.id).toBe('plan-1')
    expect(projected.testEvidence.attempts[0].attemptRef).toBe('att-1')
    expect(projected.limitations.some((row) => row.code === 'evidence-locator-withheld')).toBe(true)
  })

  it('public execution search preserves unknown status without exposing private root or run locators', async () => {
    const { projectExecutionSearch } = await import('../../lib/evidence/sanitize.mjs')
    const privateRoot = '/Users/xuyin/secret/evidence.json'
    const projectedSearch = projectExecutionSearch({
      status: 'truncated',
      reason: 'file-ceiling',
      truncated: true,
      complete: false,
      inventoryComplete: false,
      scope: {
        featureKey: 'BCIN-9122',
        sourceRootIds: [privateRoot],
        inspectedRunIds: [FILE_URL],
        skippedRunIds: [],
        missingDimensions: [],
      },
      acquisitionProvenance: { sourceRoot: PRIVATE, runDirectory: FILE_URL },
      limits: { maxRuns: 1, maxFiles: 2 },
      requestCount: 2,
      pageCount: 0,
      itemCount: 1,
      contentDigests: [],
    })
    const packet = {
      schemaVersion: 'customer-defect-trends-case/v1',
      caseKey: 'TEST-4871',
      context: {
        snapshotId: 'snap-s31-a', reviewRevision: 4, lineageRevision: 'd'.repeat(64),
        featureRelease: null, bundleVersion: null, caseRevision: null,
        definitionVersion: 'customer-origins/v1',
      },
      availability: 'captured',
      complaint: { summary: 'dashboard fails to render', reportBuild: '25.12', behaviorContract: null },
      source: null,
      nodes: [],
      edges: [],
      evidence: [evidence('secret:path', 'file', PRIVATE)],
      acquisitionReceiptIds: [],
      limitations: [],
      testEvidence: {
        schemaVersion: 'customer-defect-trends-test-evidence/v1',
        plans: [],
        attempts: [],
        executionSearch: projectedSearch,
      },
    }
    const projected = projectCasePacket(packet, { jiraBrowseBase: JIRA })
    expect(projected.testEvidence.executionSearch.status).toBe('truncated')
    expect(projected.testEvidence.executionSearch.complete).toBe(false)
    expect(JSON.stringify(projected)).not.toMatch(LEAK)
    expect(JSON.stringify(projected.testEvidence.executionSearch)).not.toContain('acquisitionProvenance')
  })
})
