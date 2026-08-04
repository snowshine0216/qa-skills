import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { readConfinedPreview, readConfinedText } from '../lib/pathPolicy.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-path-'))
  roots.push(root)
  return root
}

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('readConfinedText', () => {
  it('reads a bounded regular file under the declared root', async () => {
    const root = freshRoot()
    writeFileSync(join(root, 'artifact.md'), '# artifact\n')
    await expect(readConfinedText(root, 'artifact.md')).resolves.toBe('# artifact\n')
  })

  it.each(['../secret', '/etc/passwd'])('rejects an escaping path: %s', async path => {
    await expect(readConfinedText(freshRoot(), path)).rejects.toThrow(/confined path/i)
  })

  it('rejects a symlink that escapes its root', async () => {
    const root = freshRoot()
    const outside = freshRoot()
    writeFileSync(join(outside, 'secret.md'), 'secret')
    symlinkSync(join(outside, 'secret.md'), join(root, 'link.md'))
    await expect(readConfinedText(root, 'link.md')).rejects.toThrow(/symlink|confined path/i)
  })

  it('rejects an oversized preview', async () => {
    const root = freshRoot()
    writeFileSync(join(root, 'large.md'), 'x'.repeat(33))
    await expect(readConfinedText(root, 'large.md', { maxBytes: 32 })).rejects.toThrow(/32 bytes/i)
  })

  it('bounds visible bytes while digesting the complete artifact', async () => {
    const root = freshRoot()
    const body = '0123456789'.repeat(20)
    writeFileSync(join(root, 'large.md'), body)
    const preview = await readConfinedPreview(root, 'large.md', { maxBytes: 32 })
    const expected = `sha256:${createHash('sha256').update(body).digest('hex')}`
    expect(preview).toMatchObject({ totalBytes: 200, truncated: true, digest: expected })
    expect(preview.bytes).toHaveLength(32)
  })
})
