import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { renderCommentAuthorFacts } from '../../lib/realEvidence/renderer.mjs'
import policy from '../../../config/comment-author-policy.json' with { type: 'json' }

const root = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
const options = { sourceManifest: `${root}/gates/stage-1/eyeball/E1/reconciliation.json`,
  sourceRecords: `${root}/gates/stage-1/eyeball/E1/source-records`,
  acceptanceOutput: `${root}/gates/stage-2/attempts/v2/automated/A2/comment-author-facts.json`,
  inventoryOutput: `${root}/gates/stage-2/attempts/v2/automated/A2/full-comment-inventory.json` }
const capturePublisher = (writes, failure = null) => async (payload) => {
  if (failure) throw new Error(failure)
  writes.push(...payload.documents.map(([name, bytes]) => [name, JSON.parse(bytes)]))
  return { identities: payload.documents.map(() => [1, 1]) }
}

describe('A2 renderer', () => {
  it('renders exact sealed 33-issue/216-comment body-free evidence without writing in the test', async () => {
    const writes = []
    const result = await renderCommentAuthorFacts(options, { currentCommit: async () => 'a'.repeat(40), gitTree: async () => 'b'.repeat(40), policy,
      policyBytes: JSON.stringify(policy), authorPolicyGitBlob: 'c'.repeat(40), publisher: capturePublisher(writes) })
    expect(result.acceptance.acceptance).toMatchObject({ issueKey: 'BCDA-10700', acceptedFactCount: 16 })
    expect(result.inventory).toMatchObject({ issueCount: 33, commentCount: 216 })
    expect(result.inventory.sources).toHaveLength(33); expect(result.inventory.comments).toHaveLength(216)
    expect(result.acceptance.acceptance.acceptedCommentIds).toEqual(['951935','975740','975756','975852','975992','976127','976130','976150','976197','976251','976252','976264','976278','976295','977354','978122'])
    expect(new Set(result.inventory.comments.map(({ asOfCutoff }) => asOfCutoff))).toEqual(new Set(['2026-08-10T01:33:05.412Z']))
    expect(JSON.stringify(result)).not.toMatch(/body|displayName|email/i)
    expect(writes.map(([path]) => path)).toEqual(['comment-author-facts.json', 'full-comment-inventory.json', 'sanitized-observation-evidence.json'])
  })

  it('rejects traversal and cleans an owned first publication if the second fails', async () => {
    await expect(renderCommentAuthorFacts({ ...options, inventoryOutput: `${options.inventoryOutput}/../copy` })).rejects.toThrow('A2_CANONICAL_PATH_REQUIRED')
    const writes = []
    await expect(renderCommentAuthorFacts(options, { currentCommit: async () => 'a'.repeat(40), gitTree: async () => 'b'.repeat(40), policy,
      policyBytes: JSON.stringify(policy), authorPolicyGitBlob: 'c'.repeat(40), publisher: capturePublisher(writes, 'SECOND_WRITE_FAILED') })).rejects.toThrow('SECOND_WRITE_FAILED')
    expect(writes).toEqual([])
  })

  it('rejects duplicate/missing source sets and revision/hash/count drift', async () => {
    const read = async (path) => readFile(path, 'utf8')
    const original = JSON.parse(await read(options.sourceManifest))
    for (const mutate of [
      (value) => value.records.push(value.records[0]),
      (value) => { value.records[0].sourceRevision = '2026-01-01T00:00:00.000Z' },
      (value) => { value.records[0].commentCount += 1 },
    ]) {
      const changed = structuredClone(original); mutate(changed)
      await expect(renderCommentAuthorFacts(options, { currentCommit: async () => 'a'.repeat(40), gitTree: async () => 'b'.repeat(40), policy,
        policyBytes: JSON.stringify(policy), authorPolicyGitBlob: 'c'.repeat(40),
        safeRead: async (path) => path === options.sourceManifest ? `${JSON.stringify(changed)}\n` : read(path), publisher: capturePublisher([]) })).rejects.toThrow()
    }
  })
})
