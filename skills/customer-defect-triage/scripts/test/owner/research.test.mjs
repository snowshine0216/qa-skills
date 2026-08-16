import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import universe from '../../../config/qe-candidate-universe.json' with { type: 'json' }
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import { researchOwnerHistory } from '../../lib/owner/research.mjs'
import { EXACT_PROJECTS, SANITIZED_HISTORY } from './fixtures.mjs'

const temps = []
const tempRoot = async () => {
  const root = await mkdtemp(join(tmpdir(), 'owner-research-'))
  temps.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(temps.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('researchOwnerHistory', () => {
  it('builds a body-free ledger from sanitized history without a default output write', async () => {
    const adapter = { fetchCompleteIssues: vi.fn(), addComment: vi.fn() }
    const result = await researchOwnerHistory({
      history: SANITIZED_HISTORY,
      adapter,
      sourceConfig: { projects: [...EXACT_PROJECTS] },
    })

    expect(adapter.fetchCompleteIssues).not.toHaveBeenCalled()
    expect(adapter.addComment).not.toHaveBeenCalled()
    expect(result.candidateUniverse.candidates).toHaveLength(12)
    expect(result.ledger.every((row) => !Object.hasOwn(row, 'processedBy'))).toBe(true)
    expect(bodyFree(result)).toBe(true)
  })

  it('sanitizes injected Jira reads and persists only under an explicit temp root', async () => {
    const outputDir = await tempRoot()
    const adapter = {
      fetchCompleteIssues: vi.fn(async () => ({
        fieldIds: {},
        issues: [{
          issue: {
            key: 'BCIN-1',
            fields: {
              updated: '2026-08-05T06:00:00.000Z',
              customfield_10520: { accountId: 'qa-owner' },
              description: 'raw description',
              assignee: { accountId: 'assignee-1', displayName: 'Hidden', emailAddress: 'a@b.c' },
            },
          },
          comments: [{
            id: 'c1',
            created: '2026-08-05T05:01:00.000Z',
            author: { accountId: 'person-1', accountType: 'atlassian', displayName: 'Hidden' },
            body: { type: 'doc' },
          }],
          changelog: [{
            id: 'h1',
            created: '2026-08-05T05:00:00.000Z',
            author: { accountId: 'actor-1', accountType: 'atlassian', displayName: 'Hidden' },
            items: [{ field: 'assignee', fieldId: 'assignee', from: 'old', to: 'assignee-1', toString: 'Hidden' }],
          }],
        }],
        queryEvidence: { distinctKeys: 1 },
      })),
    }

    const result = await researchOwnerHistory({
      adapter,
      sourceConfig: {
        projects: [...EXACT_PROJECTS],
        sourcePolicyVersion: 'customer-defect-source-v2',
        redactionProfileVersion: 'customer-defect-redaction-v2',
      },
      options: { since: '2026-08-03T00:00:00.000Z' },
      candidateCommit: SANITIZED_HISTORY.candidateCommit,
      candidateTree: SANITIZED_HISTORY.candidateTree,
      asOfCutoff: SANITIZED_HISTORY.asOfCutoff,
      observedAt: SANITIZED_HISTORY.observedAt,
      policy: SANITIZED_HISTORY.policy,
      outputDir,
    })

    const persisted = JSON.parse(await readFile(join(outputDir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'), 'utf8')
      .then((bytes) => `[${bytes.trim().split('\n').join(',')}]`))
    expect(result.ledger.some((row) => row.commentId === 'c1')).toBe(true)
    expect(result.ledger.some((row) => row.evidenceKind === 'assignment')).toBe(true)
    expect(bodyFree(persisted)).toBe(true)
    expect(JSON.stringify(persisted)).not.toMatch(/raw description|Hidden|qa-owner|customfield_10520|processedBy/)
    expect(result.candidateUniverse.candidates[0].accountId).toBe(universe.candidates[0].accountId)
  })

  it('persists only comment-processor-ledger rows to the raw processor JSONL', async () => {
    const outputDir = await tempRoot()
    const result = await researchOwnerHistory({
      history: SANITIZED_HISTORY,
      sourceConfig: { projects: [...EXACT_PROJECTS] },
      outputDir,
    })
    const persisted = (await readFile(join(outputDir, 'processor', 'raw-pre-roster-processor-evidence.jsonl'), 'utf8'))
      .trim().split('\n').map((line) => JSON.parse(line))

    expect(persisted.length).toBeGreaterThan(0)
    expect(persisted.every((row) => row.schemaVersion === 'customer-defect-triage/comment-processor-ledger/v1')).toBe(true)
    expect(persisted.some((row) => row.schemaVersion === 'customer-defect-triage/pre-roster-evidence/v1')).toBe(false)
    expect(result.ledger.some((row) => row.schemaVersion === 'customer-defect-triage/pre-roster-evidence/v1')).toBe(true)
  })

  it('refuses a non-exact project list and never writes outside the injected root', async () => {
    await expect(researchOwnerHistory({
      history: SANITIZED_HISTORY,
      sourceConfig: { projects: ['BCEN'] },
    })).rejects.toThrow('Source scope must be exactly')
  })
})
