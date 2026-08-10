import { describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTrustedKnowledgeSnapshot } from '../../lib/frozenEvidence/capture/trustedKnowledgeSnapshot.mjs'

const commit = 'a'.repeat(40)
const outputs = Object.freeze({ wiki_knowledge: { sha256: 'b'.repeat(64) }, capability: { sha256: 'c'.repeat(64) }, knowledge_pack: { sha256: 'd'.repeat(64) }, deep_research: { sha256: 'e'.repeat(64) }, supplemental_research: { sha256: 'f'.repeat(64) }, xf_knowledge: { sha256: '1'.repeat(64) } })

describe('trusted frozen knowledge snapshot', () => {
  it('derives provenance from the pinned repository knowledge root and attested knowledge families', async () => {
    const root = await mkdtemp(join(tmpdir(), 'trusted-knowledge-'))
    try {
      await mkdir(join(root, 'knowledge')); await writeFile(join(root, 'knowledge', 'article.md'), 'mutated worktree knowledge')
      const readPinnedGitTree = async () => [{ path: 'knowledge/article.md', mode: '100644', bytes: Buffer.from('frozen Git knowledge') }]
      const snapshot = await createTrustedKnowledgeSnapshot({ repositoryRoot: root, qpoCommit: commit, outputs, targetRoot: join(root, 'frozen'), readPinnedGitTree })
      await writeFile(join(root, 'knowledge', 'article.md'), 'post-read mutation')
      await expect(readFile(join(snapshot.sourceRoot, 'article.md'), 'utf8')).resolves.toBe('frozen Git knowledge')
      expect(snapshot.provenanceId).toMatch(/^[0-9a-f]{64}$/)
      await expect(createTrustedKnowledgeSnapshot({ repositoryRoot: root, qpoCommit: commit, outputs, targetRoot: join(root, 'other') })).rejects.toThrow(/Git-tree reader/i)
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('fails closed on answer-set paths and symlinks before copying a generator-visible snapshot', async () => {
    const root = await mkdtemp(join(tmpdir(), 'trusted-knowledge-firewall-'))
    try {
      await mkdir(join(root, 'knowledge'), { recursive: true })
      await expect(createTrustedKnowledgeSnapshot({ repositoryRoot: root, qpoCommit: commit, outputs, targetRoot: join(root, 'frozen'), readPinnedGitTree: async () => [{ path: 'knowledge/candidates/golden.md', mode: '100644', bytes: Buffer.from('answer') }] })).rejects.toThrow(/answer-set/i)
      await expect(createTrustedKnowledgeSnapshot({ repositoryRoot: root, qpoCommit: commit, outputs, targetRoot: join(root, 'other'), readPinnedGitTree: async () => [{ path: 'knowledge/link.md', mode: '120000', bytes: Buffer.from('target') }] })).rejects.toThrow(/Git tree entry/i)
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('validates every Git entry before publishing and leaves no partial destination on failure', async () => {
    const root = await mkdtemp(join(tmpdir(), 'trusted-knowledge-transaction-'))
    try {
      const targetRoot = join(root, 'frozen')
      const reader = async () => [{ path: 'knowledge/first.md', mode: '100644', bytes: Buffer.from('first') }, { path: 'knowledge/second.md', mode: '120000', bytes: Buffer.from('link') }]
      await expect(createTrustedKnowledgeSnapshot({ repositoryRoot: root, qpoCommit: commit, outputs, targetRoot, readPinnedGitTree: reader })).rejects.toThrow(/Git tree entry/i)
      await expect(readFile(join(targetRoot, 'first.md'))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await rm(root, { recursive: true, force: true }) }
  })
})
