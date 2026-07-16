import { describe, it, expect } from 'vitest'
import { inspectXMindArchive, DEFAULT_XMIND_LIMITS } from '../../lib/sibling/xmindArchive.mjs'
import {
  buildXmindBuffer,
  buildManyEntriesBuffer,
  markEntriesEncrypted,
  declareUncompressedSize,
} from './fixtures/xmindTestHelpers.mjs'

describe('inspectXMindArchive', () => {
  it('accepts a valid xmind archive (content.json present)', async () => {
    const bytes = await buildXmindBuffer({ 'metadata.json': '{}' })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.entries.some((e) => e.name === 'content.json')).toBe(true)
    expect(result.uncompressedBytes).toBeGreaterThan(0)
  })

  it('accepts a legacy archive with content.xml instead of content.json', async () => {
    const bytes = await buildXmindBuffer({ 'content.xml': '<xml/>' }, { includeContentJson: false })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(true)
  })

  it('rejects a non-zip blob as malformed', async () => {
    const bytes = Buffer.from('this is definitely not a zip file')
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual([{ code: 'malformed', message: expect.any(String) }])
  })

  it('rejects a compressed payload larger than the configured limit without parsing it', async () => {
    const bytes = await buildXmindBuffer()
    const result = await inspectXMindArchive({ bytes, limits: { ...DEFAULT_XMIND_LIMITS, maxCompressedBytes: 4 } })
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual([{ code: 'too-large', message: expect.any(String) }])
  })

  it('rejects an entry with a traversal path (leading ..)', async () => {
    const bytes = await buildXmindBuffer({ '../evil': 'payload' })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'traversal')).toBe(true)
  })

  it('rejects an entry with an absolute path', async () => {
    const bytes = await buildXmindBuffer({ '/etc/passwd': 'payload' })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'traversal')).toBe(true)
  })

  it('rejects a nested-archive payload entry (.zip inside)', async () => {
    const bytes = await buildXmindBuffer({ 'inner.zip': 'payload' })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'nested-archive')).toBe(true)
  })

  it('rejects a nested-archive payload entry (.xmind inside)', async () => {
    const bytes = await buildXmindBuffer({ 'inner.xmind': 'payload' })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'nested-archive')).toBe(true)
  })

  it('rejects an entry with more than 8 path segments', async () => {
    const deepName = Array.from({ length: 9 }, (_, i) => `seg${i}`).join('/') + '.txt'
    const bytes = await buildXmindBuffer({ [deepName]: 'payload' })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'too-many-segments')).toBe(true)
  })

  it('rejects more than 2000 entries', async () => {
    const bytes = await buildManyEntriesBuffer(2001)
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'too-many-entries')).toBe(true)
  })

  it('rejects a declared-uncompressed-bytes sum over the 100MB limit without decompressing', async () => {
    const bytes = await buildXmindBuffer({ 'big1.bin': 'x', 'big2.bin': 'y' })
    const patched = declareUncompressedSize(bytes, ['big1.bin', 'big2.bin'], 60 * 1024 * 1024)
    const result = await inspectXMindArchive({ bytes: patched })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'declared-too-large')).toBe(true)
    expect(result.uncompressedBytes).toBeGreaterThan(100 * 1024 * 1024)
  })

  it('rejects an archive missing both content.json and content.xml', async () => {
    const bytes = await buildXmindBuffer({ 'notes.txt': 'hi' }, { includeContentJson: false })
    const result = await inspectXMindArchive({ bytes })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'missing-content')).toBe(true)
  })

  it('rejects an archive with an encrypted entry', async () => {
    const bytes = await buildXmindBuffer({ 'secret.bin': 'payload' })
    const patched = markEntriesEncrypted(bytes, ['secret.bin'])
    const result = await inspectXMindArchive({ bytes: patched })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => e.code === 'encrypted')).toBe(true)
  })

  it('defaults limits to the spec §6 values', () => {
    expect(DEFAULT_XMIND_LIMITS).toEqual({
      maxCompressedBytes: 25 * 1024 * 1024,
      maxUncompressedBytes: 100 * 1024 * 1024,
      maxEntries: 2000,
      maxPathSegments: 8,
      maxConvertedBytes: 2 * 1024 * 1024,
    })
  })
})
