import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { journeyDigest } from '../lib/journeyJournal.mjs'

const projectionRead = vi.hoisted(() => ({ count: 0, error: null }))
vi.mock('../lib/reviewStateSnapshot.mjs', async importOriginal => ({
  ...(await importOriginal()),
  readReviewStateSnapshot: async () => {
    projectionRead.count += 1
    if (projectionRead.count > 1) throw new Error('projection snapshot was read twice')
    if (projectionRead.error) throw projectionRead.error
    return Object.freeze({ schema_version: 1, records: Object.freeze([]) })
  },
}))

import { createGovernanceContext } from '../lib/governanceContext.mjs'

const temporaryRoots = []
afterEach(async () => {
  projectionRead.count = 0
  projectionRead.error = null
  await Promise.all(temporaryRoots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('governance context reads', () => {
  it('attaches a canonical non-eligible promotion projection when Draft versions disagree', async () => {
    const root = await mkdtemp(join(tmpdir(), 'governance-context-promotion-'))
    temporaryRoots.push(root)
    const knowledgeRoot = join(root, 'knowledge')
    const content = '---\ntitle: One draft\nstatus: draft\n---\nBody\n'
    await mkdir(join(knowledgeRoot, 'glossary'), { recursive: true })
    await mkdir(join(knowledgeRoot, 'domain'), { recursive: true })
    await writeFile(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
    await writeFile(join(knowledgeRoot, 'domain', 'one.md'), content)
    const digest = `sha256:${createHash('sha256').update(content).digest('hex')}`
    const artifact = Object.freeze({
      artifact_id: 'draft:one', kind: 'live-article', category: 'domain', status: 'draft', version: 2,
      path: 'domain/one.md', title: 'One draft', source: 'Repository', governable: true,
    })
    const artifactReader = Object.freeze({
      inventory: async () => Object.freeze([artifact]),
      inventoryPreview: async () => Object.freeze({ ...artifact, digest, version: 3 }),
    })
    const roots = Object.freeze({
      mainRoot: resolve(import.meta.dirname, '..', '..', '..'), knowledgeRoot,
      stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'),
    })

    const context = await createGovernanceContext({ roots, artifactReader })
    const [projected] = await context.projectedInventory()

    expect(projected.review).toMatchObject({
      projected_status: 'draft', expected_version: 2, current: true,
      promotion_eligibility: {
        eligible: false, artifact_id: 'draft:one', digest, version: 3, status: 'draft',
      },
    })
    expect(await context.journal.read()).toEqual([])
    await expect(context.reservations.read('draft:one', 'projection-read')).resolves.toBeNull()
  })

  it('builds Review Center from one validated projection snapshot', async () => {
    const root = await mkdtemp(join(tmpdir(), 'governance-context-'))
    temporaryRoots.push(root)
    const knowledgeRoot = join(root, 'knowledge')
    await mkdir(join(knowledgeRoot, 'glossary'), { recursive: true })
    await writeFile(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
    const artifact = Object.freeze({
      artifact_id: 'proposal:one', kind: 'staging-proposal', category: 'domain', status: 'needs-review',
      path: 'staging/one.json', title: 'One proposal', source: 'Repository',
    })
    const artifactReader = Object.freeze({
      inventory: async () => Object.freeze([artifact]),
      inventoryPreview: async () => Object.freeze({ ...artifact, digest: 'sha256:one' }),
    })
    const roots = Object.freeze({
      mainRoot: resolve(import.meta.dirname, '..', '..', '..'), knowledgeRoot,
      stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'),
    })

    const context = await createGovernanceContext({ roots, artifactReader })
    const reader = await context.reviewCenter()

    expect(reader.readQueue()).toEqual([expect.objectContaining({ artifact_id: 'proposal:one', visible_status: 'Needs review' })])
  })

  it('rebuilds an absent derived snapshot from the validated journal before projecting inventory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'governance-context-rebuild-'))
    temporaryRoots.push(root)
    const knowledgeRoot = join(root, 'knowledge')
    await mkdir(join(knowledgeRoot, 'glossary'), { recursive: true })
    await writeFile(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
    const digest = `sha256:${'a'.repeat(64)}`
    const artifact = Object.freeze({
      artifact_id: 'draft:one', kind: 'knowledge', category: 'domain', status: 'draft',
      path: 'domain/one.md', title: 'One draft', source: 'Repository',
    })
    const artifactReader = Object.freeze({
      inventory: async () => Object.freeze([artifact]),
      inventoryPreview: async () => Object.freeze({ ...artifact, digest }),
    })
    const roots = Object.freeze({
      mainRoot: resolve(import.meta.dirname, '..', '..', '..'), knowledgeRoot,
      stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'),
    })
    const missing = new Error('missing projection')
    missing.code = 'REVIEW_STATE_PROJECTION_MISSING'
    projectionRead.error = missing

    const context = await createGovernanceContext({ roots, artifactReader })
    await context.journal.append({
      type: 'review.change-requested', actor: 'qa-owner', summary: 'request changes',
      artifact_id: artifact.artifact_id, artifact_digest: digest, evidence_refs: ['review:receipt'],
      reason: 'Add evidence.', previous_status: 'draft', resulting_status: 'changes-requested',
      source_path: artifact.path,
    })

    const [projected] = await context.projectedInventory()
    const persisted = JSON.parse(await readFile(context.processing.reviewStatePath, 'utf8'))

    expect(projected).toMatchObject({ status: 'changes-requested', searchable: false })
    expect(persisted.records).toEqual([expect.objectContaining({
      artifact_id: artifact.artifact_id, artifact_digest: digest, projected_status: 'changes-requested',
    })])
  })

  it('fails with artifact context when governance cannot derive an inventory digest', async () => {
    const root = await mkdtemp(join(tmpdir(), 'governance-context-preview-'))
    temporaryRoots.push(root)
    const knowledgeRoot = join(root, 'knowledge')
    await mkdir(join(knowledgeRoot, 'glossary'), { recursive: true })
    await writeFile(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
    const artifact = Object.freeze({
      artifact_id: 'draft:corrupt', kind: 'knowledge', category: 'domain', status: 'draft',
      path: 'domain/corrupt.md', title: 'Corrupt draft', source: 'Repository',
    })
    const failure = new SyntaxError('Unexpected token in source metadata')
    const artifactReader = Object.freeze({
      inventory: async () => Object.freeze([artifact]),
      inventoryPreview: async () => { throw failure },
    })
    const roots = Object.freeze({
      mainRoot: resolve(import.meta.dirname, '..', '..', '..'), knowledgeRoot,
      stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'),
    })

    const context = await createGovernanceContext({ roots, artifactReader })

    await expect(context.projectedInventory()).rejects.toMatchObject({
      code: 'ARTIFACT_PREVIEW_FAILED', artifact_id: artifact.artifact_id, cause: failure,
      message: expect.stringMatching(/governance.*draft:corrupt.*Unexpected token/i),
    })
  })

  it('serializes journal read and projection write so an older rebuild cannot win', { timeout: 2_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'governance-context-race-'))
    temporaryRoots.push(root)
    const knowledgeRoot = join(root, 'knowledge')
    await mkdir(join(knowledgeRoot, 'glossary'), { recursive: true })
    await writeFile(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
    const digest = `sha256:${'b'.repeat(64)}`
    const artifact = Object.freeze({
      artifact_id: 'draft:race', kind: 'knowledge', category: 'domain', status: 'draft',
      path: 'domain/race.md', title: 'Race draft', source: 'Repository',
    })
    const artifactReader = Object.freeze({
      inventory: async () => Object.freeze([artifact]),
      inventoryPreview: async () => Object.freeze({ ...artifact, digest }),
    })
    const roots = Object.freeze({
      mainRoot: resolve(import.meta.dirname, '..', '..', '..'), knowledgeRoot,
      stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'),
    })
    const readStarted = Promise.withResolvers()
    const releaseOlder = Promise.withResolvers()
    let pauseOlder = true
    const context = await createGovernanceContext({
      roots, artifactReader,
      hooks: { afterRebuildJournalRead: async () => {
        if (!pauseOlder) return
        pauseOlder = false
        readStarted.resolve()
        await releaseOlder.promise
      } },
    })
    const event = (event_id, type, resulting_status) => ({
      event_id, type, actor: 'qa-owner', summary: event_id,
      artifact_id: artifact.artifact_id, artifact_digest: digest,
      evidence_refs: [], reason: `${resulting_status} evidence.`, previous_status: 'draft',
      resulting_status, source_path: artifact.path,
    })
    await context.journal.append(event('review:older', 'review.change-requested', 'changes-requested'))

    const older = context.rebuildReviewState()
    await readStarted.promise
    const newer = (async () => {
      await context.journal.append(event('review:newer', 'review.rejected', 'rejected'))
      return context.rebuildReviewState()
    })()
    await new Promise(resolveImmediate => setImmediate(resolveImmediate))
    releaseOlder.resolve()
    await Promise.all([older, newer])

    const persisted = JSON.parse(await readFile(context.processing.reviewStatePath, 'utf8'))
    const events = await context.journal.read()
    expect(persisted.journal_digest).toBe(journeyDigest(events))
    expect(persisted.records).toEqual([expect.objectContaining({ projected_status: 'rejected' })])
  })
})
