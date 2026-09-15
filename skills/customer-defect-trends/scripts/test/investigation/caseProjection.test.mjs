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
})
