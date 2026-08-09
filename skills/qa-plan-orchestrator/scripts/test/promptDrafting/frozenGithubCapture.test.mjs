import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  buildFrozenGithubCaptureRequest,
  validateFrozenGithubCaptureResponse,
} from '../../lib/promptDrafting/frozenGithubCapture.mjs'

describe('buildFrozenGithubCaptureRequest', () => {
  it('builds a QPO-owned qa-evidence-github request with the complete machine-validated response contract', () => {
    const request = buildFrozenGithubCaptureRequest({
      featureId: 'FEAT-1',
      captureDir: '/captures/FEAT-1/github',
      jiraInventory: {
        rows: [
          { key: 'FEAT-1', type: 'Feature', excluded: false },
          { key: 'STORY-2', type: 'Story', excluded: false },
          { key: 'DEF-3', type: 'Defect', excluded: false },
        ],
      },
    })

    expect(request.agentName).toBe('qa-evidence-github')
    expect(request.source.searchable_keys).toEqual(['FEAT-1', 'STORY-2'])
    expect(request.source.retained_defect_keys).toEqual(['DEF-3'])
    expect(request.source.response_contract).toEqual({
      search_ledger: '/captures/FEAT-1/github/search-ledger.json',
      catalog: '/captures/FEAT-1/github/catalog.json',
      excluded_ledger: '/captures/FEAT-1/github/excluded-ledger.json',
    })
    expect(request.source.included_artifact_contract).toEqual({
      catalog_entries: 'included canonical metadata and complete raw diff bytes',
      metadata_digest: 'SHA-256 of canonical metadata JSON',
      diff_digest: 'SHA-256 of complete raw diff bytes',
    })
    expect(request.task).toContain('`query`, `sourceUrl`, `capturedAt`, `fetch`, and `resultCount`')
    expect(request.task).toContain('included canonical metadata and complete raw diff bytes')
    expect(request.task).toContain('Node validation is authoritative')
  })

  it('makes a Node validator, rather than returned prose, decide capture lock eligibility', () => {
    const content = 'diff --git a/a b/a\ncomplete\n'
    const digest = createHash('sha256').update(content).digest('hex')
    const metadata = {
      repository: 'example/product', number: 1, url: 'https://github.com/example/product/pull/1',
      title: 'Implement FEAT-1', body: '', headRefName: 'feature/FEAT-1', baseRefName: 'main',
      commits: [{ oid: '1'.repeat(40), message: 'Implement FEAT-1' }], linkedJiraComments: [],
    }
    const canonicalMetadata = '{"baseRefName":"main","body":"","commits":[{"message":"Implement FEAT-1","oid":"1111111111111111111111111111111111111111"}],"headRefName":"feature/FEAT-1","linkedJiraComments":[],"number":1,"repository":"example/product","title":"Implement FEAT-1","url":"https://github.com/example/product/pull/1"}'
    const metadataDigest = createHash('sha256').update(canonicalMetadata).digest('hex')
    expect(() => validateFrozenGithubCaptureResponse({
      jiraInventory: { rows: [{ key: 'FEAT-1', type: 'Feature', excluded: false }] },
      response: {
        searchLedger: [{
          key: 'FEAT-1', status: 'complete', candidateIds: ['PR-1'],
          query: { surface: 'pull_request_title_body_commit_branch', value: 'FEAT-1' },
          sourceUrl: 'https://github.com/search?q=FEAT-1',
          capturedAt: '2026-08-09T00:00:00.000Z',
          fetch: { status: 'complete', completedAt: '2026-08-09T00:00:00.000Z' },
          resultCount: 1,
        }],
        catalog: [{
          id: 'PR-1', matchedKeys: ['FEAT-1'], state: 'merged',
          fetchStatus: { status: 'complete', metadataDigest, diffDigest: digest },
          metadata, diff: { content, sha256: digest },
          disposition: 'included', generatorVisible: true,
        }],
        excludedLedger: [],
      },
    })).not.toThrow()
    expect(() => validateFrozenGithubCaptureResponse({
      jiraInventory: { rows: [{ key: 'FEAT-1', type: 'Feature', excluded: false }] },
      response: { searchLedger: [], catalog: [], excludedLedger: [] },
    })).toThrow(/FROZEN_GITHUB_CAPTURE_INVALID/)
  })
})
