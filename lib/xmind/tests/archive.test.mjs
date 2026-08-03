import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { inspectXMindArchive } from '../archive.mjs'
import { DEFAULT_XMIND_LIMITS } from '../limits.mjs'

const archive = async entries => {
  const zip = new JSZip()
  for (const [name, value] of Object.entries(entries)) zip.file(name, value)
  return zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' })
}

describe('shared XMind archive inspection', () => {
  it('preserves the established security limits', () => {
    expect(DEFAULT_XMIND_LIMITS).toEqual({
      maxCompressedBytes: 25 * 1024 * 1024,
      maxUncompressedBytes: 100 * 1024 * 1024,
      maxEntries: 2000,
      maxPathSegments: 8,
      maxConvertedBytes: 2 * 1024 * 1024,
    })
  })

  it('accepts Zen JSON and legacy XML representations', async () => {
    const zen = await inspectXMindArchive({ bytes: await archive({ 'content.json': '[]' }) })
    const legacy = await inspectXMindArchive({ bytes: await archive({ 'content.xml': '<xmap-content/>' }) })

    expect(zen).toMatchObject({ ok: true, representation: 'zen-json' })
    expect(legacy).toMatchObject({ ok: true, representation: 'legacy-xml' })
  })

  it('rejects traversal, nested archives, and symbolic links', async () => {
    const zip = new JSZip()
    zip.file('content.json', '[]')
    zip.file('../escape.txt', 'bad')
    zip.file('nested.zip', 'bad')
    zip.file('link', 'target', { unixPermissions: 0o120777 })
    const result = await inspectXMindArchive({
      bytes: await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' }),
    })

    expect(result.errors.map(error => error.code)).toEqual(expect.arrayContaining([
      'traversal', 'nested-archive', 'symlink',
    ]))
  })

  it('rejects malformed bytes and a declared oversized archive', async () => {
    const malformed = await inspectXMindArchive({ bytes: Buffer.from('not zip') })
    const tooLarge = await inspectXMindArchive({
      bytes: await archive({ 'content.json': '[]' }), limits: { maxCompressedBytes: 4 },
    })

    expect(malformed.errors[0].code).toBe('malformed')
    expect(tooLarge.errors[0].code).toBe('too-large')
  })
})
