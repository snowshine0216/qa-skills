import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { hydrateAttachment, toArtifactRow, hydrationFailure } from '../../lib/sibling/attachmentHydration.mjs'
import { convertXMindToMarkdown } from '../../lib/sibling/xmindConvert.mjs'

const tempDirs = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'attachment-hydration-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true })
  }
})

async function validXmindBytes() {
  const xmindMark = 'Central Topic\n- Topic A\n- Topic B\n'
  const arrayBuffer = await parseXMindMarkToXMindFile(xmindMark)
  return Buffer.from(arrayBuffer)
}

describe('attachmentHydration module graph', () => {
  it('imports DEFAULT_XMIND_LIMITS from limits.mjs, not archive.mjs', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../../lib/sibling/attachmentHydration.mjs', import.meta.url)),
      'utf8',
    )
    expect(source).not.toMatch(/from ['"][^'"]*lib\/xmind\/archive\.mjs['"]/)
    expect(source).toMatch(/from ['"][^'"]*lib\/xmind\/limits\.mjs['"]/)
  })
})

describe('hydrationFailure', () => {
  it('shapes a typed hydration failure with stage fixed to "hydration"', () => {
    expect(hydrationFailure({ pageId: 'p1', attachmentId: 'a1', code: 'x', message: 'm', retryable: true }))
      .toEqual({ stage: 'hydration', code: 'x', message: 'm', page_id: 'p1', attachment_id: 'a1', retryable: true })
  })
})

describe('toArtifactRow', () => {
  it('re-hashes from disk and omits undefined optional fields', async () => {
    const dir = makeTempDir()
    const path = join(dir, 'f.md')
    await writeFile(path, 'hello', 'utf8')
    const row = await toArtifactRow({ kind: 'page-md', pageId: 'p1', path, status: 'usable' })
    expect(row.byte_size).toBe(5)
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(row).not.toHaveProperty('attachment_id')
  })
})

describe('hydrateAttachment', () => {
  it('rejects a declared-oversize attachment without downloading', async () => {
    const dir = makeTempDir()
    let downloadCalled = false
    const deps = { downloadAttachment: async () => { downloadCalled = true }, convertXMindToMarkdown }
    const attachment = { id: 'att1', title: 'big.xmind', fileSize: 10_000_000, version: 1 }

    const outcome = await hydrateAttachment({ pageId: 'p1', attachment, generationDir: dir, limits: { maxCompressedBytes: 100 }, deps })

    expect(downloadCalled).toBe(false)
    expect(outcome.artifacts).toEqual([])
    expect(outcome.failure).toMatchObject({ code: 'attachment-too-large', page_id: 'p1', attachment_id: 'att1' })
  })

  it('downloads and converts a valid XMind attachment into binary + md artifacts', async () => {
    const dir = makeTempDir()
    const bytes = await validXmindBytes()
    const deps = {
      downloadAttachment: async ({ outputPath }) => {
        await writeFile(outputPath, bytes)
        return { outputPath }
      },
      convertXMindToMarkdown,
    }
    const attachment = { id: 'att1', title: 'plan.xmind', fileSize: bytes.length, version: 2, mediaType: 'application/vnd.xmind.workbook' }

    const outcome = await hydrateAttachment({ pageId: 'p1', attachment, generationDir: dir, limits: undefined, deps })

    expect(outcome.failure).toBeNull()
    const kinds = outcome.artifacts.map((a) => a.kind).sort()
    expect(kinds).toEqual(['xmind-binary', 'xmind-md'])
    for (const artifact of outcome.artifacts) {
      expect(existsSync(artifact.path)).toBe(true)
      expect(artifact.attachment_id).toBe('att1')
      expect(artifact.attachment_version).toBe(2)
    }
  })

  it('keeps the retained binary artifact and reports a typed failure when conversion fails', async () => {
    const dir = makeTempDir()
    const badBytes = Buffer.from('not a zip at all')
    const deps = {
      downloadAttachment: async ({ outputPath }) => {
        await writeFile(outputPath, badBytes)
        return { outputPath }
      },
      convertXMindToMarkdown,
    }
    const attachment = { id: 'att1', title: 'broken.xmind', fileSize: badBytes.length, version: 1 }

    const outcome = await hydrateAttachment({ pageId: 'p2', attachment, generationDir: dir, limits: undefined, deps })

    expect(outcome.artifacts.map((a) => a.kind)).toEqual(['xmind-binary'])
    expect(outcome.failure).toMatchObject({ page_id: 'p2', attachment_id: 'att1' })
  })

  it('reports a typed download failure when deps.downloadAttachment throws', async () => {
    const dir = makeTempDir()
    const deps = { downloadAttachment: async () => { throw new Error('network down') }, convertXMindToMarkdown }
    const attachment = { id: 'att1', title: 'plan.xmind', fileSize: 10, version: 1 }

    const outcome = await hydrateAttachment({ pageId: 'p3', attachment, generationDir: dir, limits: undefined, deps })

    expect(outcome.artifacts).toEqual([])
    expect(outcome.failure).toMatchObject({ code: 'attachment-download-failed', message: 'network down' })
  })
})
