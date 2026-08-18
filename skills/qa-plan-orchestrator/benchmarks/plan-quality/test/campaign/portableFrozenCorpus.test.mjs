import { createHash } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import { createPortableFrozenCorpus, portableCorpusRoot, resolvePortableCorpusPath } from '../../lib/campaign/portableFrozenCorpus.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const roots = []
const campaignId = 'golden-backtest-v1'
const coordinate = `${portableCorpusRoot(campaignId)}/BCVE-6124/unified/native/jira.json`
const makeFixture = async () => {
  const repositoryRoot = await fs.mkdtemp(join(tmpdir(), 'portable-corpus-')); roots.push(repositoryRoot)
  const absolute = join(repositoryRoot, coordinate); const bytes = Buffer.from('{"issues":[]}\n')
  await fs.mkdir(join(absolute, '..'), { recursive: true }); await fs.writeFile(absolute, bytes)
  const lock = { schema_version: 2, kind: 'qpo-portable-frozen-input-lock', campaign_id: campaignId, frozen_root: portableCorpusRoot(campaignId), corpus_tree_digest: '', files: [{ path: coordinate, sha256: sha(bytes), byte_size: bytes.length }] }
  const corpus = createPortableFrozenCorpus({ fs, hashBytes: sha })
  lock.corpus_tree_digest = sha(Buffer.concat([Buffer.from('BCVE-6124/unified/native/jira.json'), Buffer.from('\0'), bytes, Buffer.from('\0')]))
  return { repositoryRoot, absolute, bytes, lock, corpus }
}
afterEach(() => Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))))

describe('portable frozen corpus', () => {
  it('binds a schema-v2 lock to repository-relative tracked bytes and a deterministic tree digest', async () => {
    const fixture = await makeFixture()
    await expect(fixture.corpus.inspect({ repositoryRoot: fixture.repositoryRoot, lock: fixture.lock })).resolves.toMatchObject({ ok: true, root: portableCorpusRoot(campaignId), files: [{ path: coordinate, byte_size: fixture.bytes.length }] })
    expect(resolvePortableCorpusPath({ repositoryRoot: fixture.repositoryRoot, lock: fixture.lock, path: fixture.lock.frozen_root })).toBe(join(fixture.repositoryRoot, fixture.lock.frozen_root))
  })

  it.each(['absolute', 'traversal', 'missing', 'extra', 'size', 'digest', 'symlink'])('fails closed for %s corpus drift', async kind => {
    const fixture = await makeFixture()
    if (kind === 'absolute') fixture.lock.files[0].path = fixture.absolute
    if (kind === 'traversal') fixture.lock.files[0].path = `${portableCorpusRoot(campaignId)}/../outside.json`
    if (kind === 'missing') await fs.unlink(fixture.absolute)
    if (kind === 'extra') await fs.writeFile(join(fixture.repositoryRoot, portableCorpusRoot(campaignId), 'extra.txt'), 'extra')
    if (kind === 'size') fixture.lock.files[0].byte_size += 1
    if (kind === 'digest') fixture.lock.files[0].sha256 = 'f'.repeat(64)
    if (kind === 'symlink') { const outside = join(fixture.repositoryRoot, 'outside.json'); await fs.writeFile(outside, 'outside'); await fs.unlink(fixture.absolute); await fs.symlink(outside, fixture.absolute) }
    await expect(fixture.corpus.inspect({ repositoryRoot: fixture.repositoryRoot, lock: fixture.lock })).rejects.toThrow(/PORTABLE_FROZEN_CORPUS/i)
  })

  it('publishes only allowlisted case/lane artifacts with no replacement', async () => {
    const fixture = await makeFixture()
    const destination = join(fixture.repositoryRoot, portableCorpusRoot(campaignId))
    await fs.rm(destination, { recursive: true })
    const source = { 'BCFR-4963/unified/native/jira.json': Buffer.from('{"issues":[],"source_code":"PromptAnswer = 59"}\n'), 'BCFR-4963/unified/audit/ledger.json': Buffer.from('{"ok":true}\n'), 'BCFR-4963/unified/lane-lock.json': Buffer.from('{"schema_version":2}\n'), 'BCFR-4963/unified/trial-1.manifest.json': Buffer.from('{"schema_version":2}\n'), 'BCFR-4963/unified/receipt.json': Buffer.from('{"issuer":"worker"}\n') }
    const published = await fixture.corpus.publish({ repositoryRoot: fixture.repositoryRoot, campaignId, destination, files: source })
    expect(published.files.map(row => row.path)).toEqual(expect.arrayContaining([`${portableCorpusRoot(campaignId)}/BCFR-4963/unified/native/jira.json`, `${portableCorpusRoot(campaignId)}/BCFR-4963/unified/audit/ledger.json`]))
    const jira = JSON.parse(await fs.readFile(join(destination, 'BCFR-4963/unified/native/jira.json'), 'utf8'))
    expect(jira).toEqual({ issues: [], source_code: 'PromptAnswer = 59' })
    await expect(fixture.corpus.publish({ repositoryRoot: fixture.repositoryRoot, campaignId, destination, files: source })).resolves.toEqual(published)
    await expect(fixture.corpus.publish({ repositoryRoot: fixture.repositoryRoot, campaignId, destination, files: { 'BCFR-4963/unified/native/jira.json': Buffer.from('{"issues":[1]}') } })).rejects.toThrow(/replacement|drift/i)
  })

  it('publishes a segment-safe unified lane for a future campaign', async () => {
    const fixture = await makeFixture()
    const futureCampaign = 'future-cohort'
    const destination = join(fixture.repositoryRoot, portableCorpusRoot(futureCampaign))
    const published = await fixture.corpus.publish({
      repositoryRoot: fixture.repositoryRoot,
      campaignId: futureCampaign,
      destination,
      files: { 'BCVE-6124/unified/source/evidence.json': Buffer.from('{"ok":true}\n') },
    })

    expect(published.files).toEqual([
      expect.objectContaining({ path: `${portableCorpusRoot(futureCampaign)}/BCVE-6124/unified/source/evidence.json` }),
    ])
  })

  it.each(['answer_sets', 'credentials', 'raw_provider'])('rejects forbidden %s fields before writing any artifact', async field => {
    const fixture = await makeFixture()
    const destination = join(fixture.repositoryRoot, portableCorpusRoot(campaignId))
    const files = {
      'BCVE-6124/unified/native/first.json': Buffer.from('{"ok":true}'),
      'BCVE-6124/unified/native/second.json': Buffer.from(JSON.stringify({ [field]: 'blocked' }))
    }
    await expect(fixture.corpus.publish({ repositoryRoot: fixture.repositoryRoot, campaignId, destination, files })).rejects.toThrow(/forbidden field/i)
    await expect(fs.stat(join(destination, 'BCVE-6124/unified/native/first.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it.each(['Bearer abcdefghijklmnopqrstuvwxyz', 'with credentials `admin` / `shared-pass`', 'answer_key: scenario-1'])('rejects credential or answer-like string values before writing', async leak => {
    const fixture = await makeFixture(); const destination = join(fixture.repositoryRoot, portableCorpusRoot(campaignId))
    await expect(fixture.corpus.publish({ repositoryRoot: fixture.repositoryRoot, campaignId, destination, files: { 'BCVE-6124/unified/native/first.json': Buffer.from(JSON.stringify({ notes: leak })) } })).rejects.toThrow(/credential|answer/i)
    await expect(fs.stat(join(destination, 'BCVE-6124/unified/native/first.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects credential-like text and answer-set path names before publication', async () => {
    const fixture = await makeFixture(); const destination = join(fixture.repositoryRoot, portableCorpusRoot(campaignId))
    await expect(fixture.corpus.publish({ repositoryRoot: fixture.repositoryRoot, campaignId, destination, files: { 'BCVE-6124/unified/source/token.md': Buffer.from('Authorization: Bearer abcdefghijklmnopqrstuvwxyz') } })).rejects.toThrow(/credential/i)
    await expect(fixture.corpus.publish({ repositoryRoot: fixture.repositoryRoot, campaignId, destination, files: { 'BCVE-6124/unified/audit/answer-sets.json': Buffer.from('{}') } })).rejects.toThrow(/unallowlisted/i)
  })

  it('accepts a replay pointer lock whose frozen_root is the source campaign corpus', async () => {
    const fixture = await makeFixture()
    const replayId = 'dynamic-template-v5-replay'
    const replayLock = {
      ...fixture.lock,
      campaign_id: replayId,
      source_campaign: campaignId,
      frozen_root: portableCorpusRoot(campaignId),
    }
    await expect(fixture.corpus.inspect({ repositoryRoot: fixture.repositoryRoot, lock: replayLock })).resolves.toMatchObject({
      ok: true, root: portableCorpusRoot(campaignId),
    })
    expect(resolvePortableCorpusPath({ repositoryRoot: fixture.repositoryRoot, lock: replayLock, path: replayLock.frozen_root }))
      .toBe(join(fixture.repositoryRoot, portableCorpusRoot(campaignId)))
    await expect(fixture.corpus.inspect({
      repositoryRoot: fixture.repositoryRoot,
      lock: { ...replayLock, frozen_root: portableCorpusRoot(replayId) },
    })).rejects.toThrow(/PORTABLE_FROZEN_CORPUS/i)
    await expect(fixture.corpus.inspect({
      repositoryRoot: fixture.repositoryRoot,
      lock: { ...fixture.lock, campaign_id: replayId, frozen_root: portableCorpusRoot(campaignId) },
    })).rejects.toThrow(/PORTABLE_FROZEN_CORPUS/i)
    const selfRoot = join(fixture.repositoryRoot, portableCorpusRoot(replayId), 'BCVE-6124/unified/native')
    await fs.mkdir(selfRoot, { recursive: true })
    await fs.writeFile(join(selfRoot, 'jira.json'), fixture.bytes)
    const selfCoordinate = `${portableCorpusRoot(replayId)}/BCVE-6124/unified/native/jira.json`
    const selfLock = {
      ...fixture.lock,
      campaign_id: replayId,
      frozen_root: portableCorpusRoot(replayId),
      files: [{ path: selfCoordinate, sha256: sha(fixture.bytes), byte_size: fixture.bytes.length }],
      corpus_tree_digest: fixture.lock.corpus_tree_digest,
    }
    await expect(fixture.corpus.inspect({ repositoryRoot: fixture.repositoryRoot, lock: selfLock })).resolves.toMatchObject({
      ok: true, root: portableCorpusRoot(replayId),
    })
  })
})
