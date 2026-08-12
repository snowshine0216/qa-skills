import { spawnSync } from 'node:child_process'
import { chmod, cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderCommentAuthorFacts } from '../../lib/realEvidence/renderer.mjs'
import policy from '../../../config/comment-author-policy.json' with { type: 'json' }
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const root = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
const options = { sourceManifest: `${root}/gates/stage-1/eyeball/E1/reconciliation.json`,
  sourceRecords: `${root}/gates/stage-1/eyeball/E1/source-records`,
  acceptanceOutput: `${root}/gates/stage-2/attempts/v2/automated/A2/comment-author-facts.json`,
  inventoryOutput: `${root}/gates/stage-2/attempts/v2/automated/A2/full-comment-inventory.json` }
const v3Options = { ...options,
  acceptanceOutput: `${root}/gates/stage-2/attempts/v3/automated/A2/comment-author-facts.json`,
  inventoryOutput: `${root}/gates/stage-2/attempts/v3/automated/A2/full-comment-inventory.json`,
  attemptVersion: 'v3' }
const v4Options = { ...v3Options,
  acceptanceOutput: `${root}/gates/stage-2/attempts/v4/automated/A2/comment-author-facts.json`,
  inventoryOutput: `${root}/gates/stage-2/attempts/v4/automated/A2/full-comment-inventory.json`,
  attemptVersion: 'v4' }
const capturePublisher = (writes, failure = null) => async (payload) => {
  if (payload.action === 'prepare') return { identities: [] }
  if (failure) throw new Error(failure)
  writes.push(...payload.documents.map(([name, bytes]) => [name, JSON.parse(bytes)]))
  return { identities: payload.documents.map(() => [1, 1]) }
}
const rendererScript = resolve(process.cwd(), 'skills/customer-defect-triage/scripts/render-comment-author-facts.mjs')
const stage1 = `${root}/gates/stage-1/eyeball/E1`
const runRenderer = (args, environment = {}) => spawnSync(process.execPath, [rendererScript, ...args], {
  cwd: process.cwd(), encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  env: { ...process.env, ...environment },
})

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

  it('accepts the declared v3 version without treating it as a path-object field', async () => {
    const writes = []
    await expect(renderCommentAuthorFacts(v3Options, { currentCommit: async () => 'a'.repeat(40), gitTree: async () => 'b'.repeat(40), policy,
      policyBytes: JSON.stringify(policy), authorPolicyGitBlob: 'c'.repeat(40), publisher: capturePublisher(writes) })).resolves.toMatchObject({
      inventory: { commentCount: 216 },
    })
    expect(writes.map(([path]) => path)).toEqual(['comment-author-facts.json', 'full-comment-inventory.json', 'sanitized-observation-evidence.json'])
  })

  it('accepts the active v4 version only through explicit input', async () => {
    const writes = []
    await expect(renderCommentAuthorFacts(v4Options, { currentCommit: async () => 'a'.repeat(40), gitTree: async () => 'b'.repeat(40), policy,
      policyBytes: JSON.stringify(policy), authorPolicyGitBlob: 'c'.repeat(40), publisher: capturePublisher(writes) })).resolves.toMatchObject({
      inventory: { commentCount: 216 },
    })
  })
})

describe('A2 renderer subprocess', () => {
  it('requires explicit fixture injection and ignores environment root redirects', {
    timeout: 3 * NODE_TIMEOUT_MS + 5000,
  }, async () => {
    const fixture = await mkdtemp(resolve(process.cwd(), '.scratch-customer-defect-renderer-'))
    const fixtureRoot = `${fixture}/output/customer-defect-triage`
    await cp(stage1, `${fixtureRoot}/gates/stage-1/eyeball/E1`, { recursive: true })
    await chmod(fixtureRoot, 0o700)
    const manifest = `${fixtureRoot}/gates/stage-1/eyeball/E1/reconciliation.json`
    const records = `${fixtureRoot}/gates/stage-1/eyeball/E1/source-records`
    const a2 = `${fixtureRoot}/gates/stage-2/attempts/v3/automated/A2`
    const args = ['--attempt-version', 'v3', '--source-manifest', manifest, '--source-records', records,
      '--acceptance-output', `${a2}/comment-author-facts.json`, '--inventory-output', `${a2}/full-comment-inventory.json`]
    try {
      const input = { sourceManifest: manifest, sourceRecords: records, acceptanceOutput: `${a2}/comment-author-facts.json`,
        inventoryOutput: `${a2}/full-comment-inventory.json`, attemptVersion: 'v3' }
      const redirected = runRenderer(args, { NODE_ENV: 'test', CUSTOMER_DEFECT_TRIAGE_TEST_CANONICAL_ROOT: fixtureRoot })
      expect(redirected.status).toBe(3)
      await expect(readFile(`${a2}/full-comment-inventory.json`, 'utf8')).rejects.toThrow()
      await expect(renderCommentAuthorFacts(input, { canonicalRoot: fixtureRoot })).resolves.toMatchObject({ inventory: { commentCount: 216 } })
      expect(JSON.parse(await readFile(`${a2}/full-comment-inventory.json`, 'utf8')).commentCount).toBe(216)
      expect(runRenderer(args.slice(2)).status).toBe(1)
      expect(runRenderer([...args.slice(0, -1), `${fixtureRoot}/gates/stage-2/attempts/v2/automated/A2/full-comment-inventory.json`], {
        NODE_ENV: 'test', CUSTOMER_DEFECT_TRIAGE_TEST_CANONICAL_ROOT: fixtureRoot,
      }).status).toBe(3)
    } finally { await rm(fixture, { recursive: true, force: true }) }
  })
})
