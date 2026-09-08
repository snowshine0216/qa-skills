import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rewriteProposalBodyPath } from '../lib/rewriteProposalBodyPath.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-proposal-body-'))
  roots.push(root)
  return root
}

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const MIRROR_RELATIVE = '../../../mirror/source-a/26.08/pages/1/versions/1/page.md'
const MIRROR_BODY = 'FULL_MIRROR_BODY unique-helper-page-bytes\n'

const baseProposal = (article = {}) => ({
  semantic_digest: `sha256:${'e'.repeat(64)}`,
  article: { title: 'Helper proposal', body_path: MIRROR_RELATIVE, body_preview: 'short stub preview', ...article },
})

const syncTree = () => {
  const syncRoot = freshRoot()
  const knowledgeRoot = join(syncRoot, 'staging', 'source-a', '26.08')
  mkdirSync(join(syncRoot, 'mirror', 'source-a', '26.08', 'pages', '1', 'versions', '1'), { recursive: true })
  mkdirSync(knowledgeRoot, { recursive: true })
  writeFileSync(join(syncRoot, 'mirror', 'source-a', '26.08', 'pages', '1', 'versions', '1', 'page.md'), MIRROR_BODY)
  return { syncRoot, knowledgeRoot }
}

describe('rewriteProposalBodyPath', () => {
  it('inlines a sync-root mirror file for a parent-segment body_path', async () => {
    const { syncRoot, knowledgeRoot } = syncTree()
    const proposal = baseProposal()
    await expect(rewriteProposalBodyPath({ proposal, knowledgeRoot, syncRoot })).resolves.toEqual({
      ...proposal,
      article: { ...proposal.article, body_path: null, body_preview: MIRROR_BODY },
    })
  })

  it('does not mutate the proposal parsed from disk', async () => {
    const { syncRoot, knowledgeRoot } = syncTree()
    const proposal = Object.freeze(baseProposal())
    Object.freeze(proposal.article)
    const original = structuredClone(proposal)
    await rewriteProposalBodyPath({ proposal, knowledgeRoot, syncRoot })
    expect(proposal).toEqual(original)
  })

  it('returns the same proposal when body_path has no parent segment', async () => {
    const { syncRoot, knowledgeRoot } = syncTree()
    const proposal = baseProposal({ body_path: 'sources/page.md' })
    await expect(rewriteProposalBodyPath({ proposal, knowledgeRoot, syncRoot })).resolves.toBe(proposal)
  })

  it('clears body_path and keeps the stored preview when the mirror file is missing', async () => {
    const { syncRoot, knowledgeRoot } = syncTree()
    const proposal = baseProposal({
      body_path: '../../../mirror/source-a/26.08/pages/missing/versions/1/page.md',
    })
    await expect(rewriteProposalBodyPath({ proposal, knowledgeRoot, syncRoot })).resolves.toEqual({
      ...proposal,
      article: { ...proposal.article, body_path: null },
    })
  })

  it('clears body_path and keeps the stored preview when the resolved file escapes syncRoot', async () => {
    const root = freshRoot()
    const syncRoot = join(root, 'sync')
    const knowledgeRoot = join(syncRoot, 'staging', 'source-a', '26.08')
    mkdirSync(knowledgeRoot, { recursive: true })
    writeFileSync(join(root, 'escaped.md'), 'secret')
    const proposal = baseProposal({ body_path: '../../../../escaped.md' })
    await expect(rewriteProposalBodyPath({ proposal, knowledgeRoot, syncRoot })).resolves.toEqual({
      ...proposal,
      article: { ...proposal.article, body_path: null },
    })
  })

  it('returns the same proposal when syncRoot is omitted', async () => {
    const { knowledgeRoot } = syncTree()
    const proposal = baseProposal()
    await expect(rewriteProposalBodyPath({ proposal, knowledgeRoot })).resolves.toBe(proposal)
  })
})
