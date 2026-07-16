import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { hydrateSiblingCandidate } from '../../lib/sibling/hydrate.mjs'
import { convertXMindToMarkdown } from '../../lib/sibling/xmindConvert.mjs'

const tempDirs = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'hydrate-test-'))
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

// Real read-client-shaped deps that actually write files to `generationDir`
// (real temp dir), so hydrate's own re-hash-from-disk step is exercised
// exactly as it would be in production.
function makeDeps({ attachmentBytesById = {} } = {}) {
  return {
    exportPageMarkdown: async ({ pageId, outputPath }) => {
      await writeFile(outputPath, `# Page ${pageId}\n\nBody content.\n`, 'utf8')
      return { pageId, title: `Page ${pageId}`, outputPath, sha256: 'unused' }
    },
    listAttachments: async ({ pageId }) => ({
      rows: Object.keys(attachmentBytesById).map((id) => ({
        id,
        title: `${id}.xmind`,
        mediaType: 'application/vnd.xmind.workbook',
        fileSize: attachmentBytesById[id].length,
        version: 1,
      })),
      nextStart: null,
    }),
    downloadAttachment: async ({ attachment, outputPath }) => {
      const bytes = attachmentBytesById[attachment.id]
      await writeFile(outputPath, bytes)
      return { outputPath, bytes: bytes.length, sha256: 'unused' }
    },
    convertXMindToMarkdown,
  }
}

describe('hydrateSiblingCandidate', () => {
  it('produces page-md and xmind-md artifacts (with hashes) for a page with one good XMind attachment', async () => {
    const dir = makeTempDir()
    const goodBytes = await validXmindBytes()
    const deps = makeDeps({ attachmentBytesById: { att1: goodBytes } })
    const candidate = { page_id: 'p1', title: 'Sibling Plan' }

    const result = await hydrateSiblingCandidate({
      candidate,
      source: 'search',
      generationDir: dir,
      limits: undefined,
      deps,
    })

    expect(result.degraded).toBe(false)
    expect(result.failures).toEqual([])
    expect(result.page).toMatchObject({ page_id: 'p1' })

    const kinds = result.artifacts.map((a) => a.kind).sort()
    expect(kinds).toEqual(['page-md', 'xmind-binary', 'xmind-md'])

    for (const artifact of result.artifacts) {
      expect(artifact.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(existsSync(artifact.path)).toBe(true)
      expect(artifact.byte_size).toBeGreaterThan(0)
      expect(artifact.page_id).toBe('p1')
    }

    const binary = result.artifacts.find((a) => a.kind === 'xmind-binary')
    expect(binary.status).toBe('retained-binary')
    expect(binary.attachment_id).toBe('att1')
    expect(binary.attachment_version).toBe(1)

    const md = result.artifacts.find((a) => a.kind === 'xmind-md')
    expect(md.status).toBe('usable')
    expect(md.attachment_id).toBe('att1')

    const page = result.artifacts.find((a) => a.kind === 'page-md')
    expect(page.status).toBe('usable')
  })

  it('keeps page-md usable and records a typed failure when one XMind attachment fails to convert', async () => {
    const dir = makeTempDir()
    const badBytes = Buffer.from('not a zip at all')
    const deps = makeDeps({ attachmentBytesById: { att1: badBytes } })
    const candidate = { page_id: 'p2', title: 'Sibling Plan 2' }

    const result = await hydrateSiblingCandidate({
      candidate,
      source: 'folder-catalog',
      generationDir: dir,
      limits: undefined,
      deps,
    })

    expect(result.degraded).toBe(true)
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toMatchObject({ stage: 'hydration', page_id: 'p2', attachment_id: 'att1' })
    expect(typeof result.failures[0].code).toBe('string')
    expect(typeof result.failures[0].message).toBe('string')

    const kinds = result.artifacts.map((a) => a.kind).sort()
    expect(kinds).toEqual(['page-md', 'xmind-binary'])
    const page = result.artifacts.find((a) => a.kind === 'page-md')
    expect(page.status).toBe('usable')
    const binary = result.artifacts.find((a) => a.kind === 'xmind-binary')
    expect(binary.status).toBe('retained-binary')
  })

  it('keeps every other usable artifact when only one of two attachments fails', async () => {
    const dir = makeTempDir()
    const goodBytes = await validXmindBytes()
    const badBytes = Buffer.from('garbage')
    const deps = makeDeps({ attachmentBytesById: { good: goodBytes, bad: badBytes } })
    const candidate = { page_id: 'p3', title: 'Sibling Plan 3' }

    const result = await hydrateSiblingCandidate({
      candidate,
      source: 'search',
      generationDir: dir,
      limits: undefined,
      deps,
    })

    expect(result.degraded).toBe(true)
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].attachment_id).toBe('bad')

    const usableKinds = result.artifacts.filter((a) => a.status === 'usable').map((a) => a.kind).sort()
    expect(usableKinds).toEqual(['page-md', 'xmind-md'])
    const goodMd = result.artifacts.find((a) => a.kind === 'xmind-md')
    expect(goodMd.attachment_id).toBe('good')
  })

  it('returns page-md only, with no failures, for a page with no XMind attachments', async () => {
    const dir = makeTempDir()
    const deps = makeDeps({})
    const candidate = { page_id: 'p4', title: 'No attachments' }

    const result = await hydrateSiblingCandidate({
      candidate,
      source: 'search',
      generationDir: dir,
      limits: undefined,
      deps,
    })

    expect(result.degraded).toBe(false)
    expect(result.failures).toEqual([])
    expect(result.artifacts.map((a) => a.kind)).toEqual(['page-md'])
  })
})
