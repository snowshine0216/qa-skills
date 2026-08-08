import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const projectionRead = vi.hoisted(() => ({ count: 0 }))
vi.mock('../lib/reviewStateSnapshot.mjs', () => ({
  readReviewStateSnapshot: async () => {
    projectionRead.count += 1
    if (projectionRead.count > 1) throw new Error('projection snapshot was read twice')
    return Object.freeze({ schema_version: 1, records: Object.freeze([]) })
  },
}))

import { createGovernanceContext } from '../lib/governanceContext.mjs'

const temporaryRoots = []
afterEach(async () => {
  projectionRead.count = 0
  await Promise.all(temporaryRoots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('governance context reads', () => {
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
})
