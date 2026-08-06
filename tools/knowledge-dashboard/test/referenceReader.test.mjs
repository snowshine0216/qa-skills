import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createReferenceReader, referenceId } from '../lib/referenceReader.mjs'

const roots = []
const fixture = async () => {
  const root = await mkdtemp(join(tmpdir(), 'knowledge-reference-'))
  roots.push(root)
  await mkdir(join(root, 'knowledge', 'runs'), { recursive: true })
  await mkdir(join(root, 'knowledge', 'domain'), { recursive: true })
  await writeFile(join(root, 'knowledge', 'runs', 'manifest.json'), '{"scope":"all"}\n')
  await writeFile(join(root, 'knowledge', 'domain', 'article.md'), '# Exact knowledge\n')
  const entries = [
    { id: referenceId('knowledge', 'runs/manifest.json'), root: join(root, 'knowledge'), path: 'runs/manifest.json', label: 'knowledge/runs/manifest.json', content_type: 'application/json' },
    { id: referenceId('knowledge', 'domain/article.md'), root: join(root, 'knowledge'), path: 'domain/article.md', label: 'knowledge/domain/article.md', content_type: 'text/markdown' },
  ]
  return { root, entries, reader: createReferenceReader(entries) }
}

afterEach(async () => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('exact reference reader', () => {
  it('returns exact JSON and Markdown content with stable completion metadata', async () => {
    const { entries, reader } = await fixture()
    const json = await reader.read(entries[0].id)
    expect(json).toMatchObject({ content: '{"scope":"all"}\n', content_type: 'application/json', complete: true, offset: 0, next_offset: null, total_bytes: 16 })
    expect(json.digest).toMatch(/^sha256:[a-f0-9]{64}$/)
    expect((await reader.read(entries[1].id)).content).toBe('# Exact knowledge\n')
  })

  it('chunks content without changing the full-file digest', async () => {
    const { entries, reader } = await fixture()
    const first = await reader.read(entries[0].id, { offset: 0, limit: 8 })
    const second = await reader.read(entries[0].id, { offset: first.next_offset, limit: 8 })
    expect(first).toMatchObject({ content: '{"scope"', complete: false, next_offset: 8 })
    expect(second.complete).toBe(true)
    expect(second.digest).toBe(first.digest)
    expect(first.content + second.content).toBe('{"scope":"all"}\n')
  })

  it('does not let a bounded reference ID expose bytes beyond its preview limit', async () => {
    const { entries } = await fixture()
    const entry = { ...entries[0], max_bytes: 8 }
    const reader = createReferenceReader([entry])

    const preview = await reader.read(entry.id, { limit: 16 })
    expect(preview).toMatchObject({ content: '{"scope"', bytes: 8, total_bytes: 16, complete: true, next_offset: null, truncated: true })
    await expect(reader.read(entry.id, { offset: 8, limit: 8 })).rejects.toThrow('preview limit')
  })

  it('rejects unknown IDs before resolving any attacker-controlled path', async () => {
    const { reader } = await fixture()
    await expect(reader.read(referenceId('knowledge', '../escape'))).rejects.toThrow('Unknown reference')
    await expect(reader.read('%2e%2e%2fescape')).rejects.toThrow('Unknown reference')
    await expect(reader.read('/tmp/absolute')).rejects.toThrow('Unknown reference')
  })

  it('rejects a registered symlink and reports missing registered files safely', async () => {
    const { root, entries } = await fixture()
    await symlink('/etc/hosts', join(root, 'knowledge', 'runs', 'escape.json'))
    const symlinkEntry = { id: referenceId('knowledge', 'runs/escape.json'), root: join(root, 'knowledge'), path: 'runs/escape.json', label: 'escape', content_type: 'application/json' }
    const missingEntry = { id: referenceId('knowledge', 'runs/missing.json'), root: join(root, 'knowledge'), path: 'runs/missing.json', label: 'missing', content_type: 'application/json' }
    await expect(createReferenceReader([...entries, symlinkEntry]).read(symlinkEntry.id)).rejects.toThrow('Symlink')
    await expect(createReferenceReader([...entries, missingEntry]).read(missingEntry.id)).rejects.toThrow()
  })
})
